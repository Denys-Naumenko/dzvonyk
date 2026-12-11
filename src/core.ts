// Everything that reads or changes the schedule. The chat and the Mini App both call these.
import { bdayText, Busy, freeSlots, Hours, hoursOf, isBday, overlaps, plural, toCsv } from './logic';
import { atDay, DAY_SHORT, dateKey, dayStart, hm, label, minutesOf, parts } from './time';
import { b, Btn, Cat, Env, esc, kb, send, sendCat } from './tg';
import { cap, Form, FORM_ASK, formKb, formOf, g as pick, T } from './form';
import { claimNews, newsMessage, NEWS_V } from './news';

export type Tutor = { id: number; name: string; work_start: number; work_end: number; dur: number; deadline_h: number; remind_day: number; last_digest: string | null; hours: string | null; form?: string | null };
/** `dur` is the student's own lesson length; null means the tutor's default. `pair` is the partner's id, `pair_mode` 'each' or 'shared'. */
export type Student = { id: number; tutor_id: number; name: string; price: number; code: string; balance: number; note: string | null; dur: number | null; icon: string | null; pair: number | null; pair_mode: string | null; bday: string | null };
/** `dur` is the real length of this lesson in minutes, `icon` the student's icon. `pair` is the pair key when this row is one half of a pair lesson. */
export type Lesson = { id: number; tutor_id: number; student_id: number; origin_ts: number; start_ts: number; status: string; sname: string; price: number; r24: number; r1: number; confirmed: number; absent: number; extra: number; dur: number; icon: string; pair: number | null; cant: number };
export type Result = { ok: boolean; msg: string; moveId?: number; markup?: unknown; ts?: number };
const H = 3600000;

const all = async <T>(env: Env, sql: string, ...a: unknown[]) => (await env.DB.prepare(sql).bind(...a).all<T>()).results;
const one = <T>(env: Env, sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a).first<T>();
const run = (env: Env, sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a).run();
// Old rows may have no length yet: they fall back to the student's, then the tutor's.
const LDUR = 'COALESCE(l.dur, s.dur, t.dur)';
const LESSON = `SELECT l.id, l.tutor_id, l.student_id, l.origin_ts, l.start_ts, l.status, l.r24, l.r1, l.confirmed, l.absent, l.extra,
  ${LDUR} dur, s.name sname, s.price, COALESCE(s.icon, '') icon, l.pair, COALESCE(l.cant, 0) cant
  FROM lessons l JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id`;
const MAX_DUR = 120 * 60000;

/** The lesson length of a student: their own or the tutor's default. */
export const durOf = (s: { dur: number | null }, t: { dur: number }) => s.dur ?? t.dur;
export const hoursOfTutor = (t: Tutor): Hours => hoursOf(t.hours, t.work_start, t.work_end);
/** "🐱 Марк" or just "Марк". */
export const withIcon = (name: string, icon?: string | null) => (icon ? `${icon} ${name}` : name);
/** Lessons that have not ended yet. */
export const notOver = <T extends { start_ts: number; dur: number }>(ls: T[], now: number) => ls.filter((l) => l.start_ts + l.dur * 60000 > now);
export const firstName = (name: string) => name.split(' ')[0];

// ---------- Pairs ----------
// A pair is two students pointing at each other. Each pair lesson is two rows in `lessons` (one per student) with the same
// start and the same `pair` key, so every per-student rule (reminders, balance, history, levels) keeps working row by row.
// What the tutor sees and what moves or gets cancelled is the pair lesson as a whole.

/** The key both rows of a pair lesson carry: the smaller student id. */
export const pairKey = (s: { id: number; pair: number | null }) => (s.pair ? Math.min(s.id, s.pair) : null);
/** Whose balance and price a student pays from: in a pair with one account it is the member with the smaller id. */
export const accountId = (s: { id: number; pair: number | null; pair_mode: string | null }) => (s.pair && s.pair_mode === 'shared' ? Math.min(s.id, s.pair) : s.id);
export const MODE_TEXT: Record<string, string> = { each: 'кожен платить за себе', shared: 'один рахунок на пару' };

export type Group = Lesson & { members: Lesson[] };
/** Rows of one pair lesson become one item; every other lesson stays as it is. Order is kept. */
export function collapse<T extends Lesson>(ls: T[]): (T & { members: T[] })[] {
  const out: (T & { members: T[] })[] = [], by = new Map<string, T & { members: T[] }>();
  for (const l of ls) {
    const k = l.pair ? `${l.pair}:${l.start_ts}` : '';
    const g = k ? by.get(k) : undefined;
    if (g) {
      g.members.push(l);
      g.members.sort((x, y) => x.student_id - y.student_id);
      g.sname = g.members.map((m) => m.sname).join(' і ');
      g.confirmed = g.members.every((m) => m.confirmed) ? 1 : 0;
      continue;
    }
    const n = { ...l, members: [l] };
    out.push(n);
    if (k) by.set(k, n);
  }
  return out;
}
/** "🚀 Марк і 🦊 Оля" for a pair lesson, "🚀 Марк" for any other. */
export const groupName = (g: { members: { sname: string; icon: string }[] }, icons = true) => g.members.map((m) => (icons ? withIcon(m.sname, m.icon) : m.sname)).join(' і ');
/** " (Оля не зможе)" when a member of a pair lesson said so. */
export const cantMark = (g: { members: { sname: string; cant: number }[] }) => {
  const c = g.members.filter((m) => m.cant);
  return c.length && g.members.length > 1 ? ` (${c.map((m) => firstName(m.sname)).join(', ')} не зможе)` : '';
};

/** The planned rows of the same pair lesson, the given one first. A lesson outside a pair is alone. */
export async function siblings(env: Env, l: Lesson): Promise<Lesson[]> {
  if (!l.pair) return [l];
  const rows = await all<Lesson>(env, `${LESSON} WHERE l.pair = ? AND l.start_ts = ? AND l.status = 'planned' AND l.id != ? ORDER BY l.student_id`, l.pair, l.start_ts, l.id);
  return [l, ...rows];
}
/** Ids of the rows of one pair lesson in any status, or just this id. */
const sameLesson = async (env: Env, id: number) =>
  (await all<{ id: number }>(env, `SELECT o.id FROM lessons o JOIN lessons x ON x.id = ? WHERE o.id = x.id OR (x.pair IS NOT NULL AND o.pair = x.pair AND o.start_ts = x.start_ts)`, id)).map((r) => r.id);

export const getTutor = (env: Env, id: number) => one<Tutor>(env, 'SELECT * FROM tutors WHERE id = ?', id);
export const studentsOf = (env: Env, tutorId: number) => all<Student>(env, 'SELECT * FROM students WHERE tutor_id = ? AND active = 1 ORDER BY name', tutorId);
export const getStudent = (env: Env, id: number) => one<Student>(env, 'SELECT * FROM students WHERE id = ? AND active = 1', id);
export const studentsOfContact = (env: Env, tgId: number) =>
  all<Student>(env, 'SELECT s.* FROM students s JOIN contacts c ON c.student_id = s.id WHERE c.tg_id = ? AND s.active = 1', tgId);
export const getLesson = (env: Env, id: number) => one<Lesson>(env, `${LESSON} WHERE l.id = ?`, id);
export const regularOf = (env: Env, studentId: number) =>
  all<{ weekday: number; time_min: number }>(env, 'SELECT weekday, time_min FROM regular WHERE student_id = ? ORDER BY weekday', studentId);
export const lessonsOfTutor = (env: Env, tutorId: number, from: number, to: number) =>
  all<Lesson>(env, `${LESSON} WHERE l.tutor_id = ? AND l.status = 'planned' AND l.start_ts >= ? AND l.start_ts < ? ORDER BY l.start_ts, l.student_id`, tutorId, from, to);
export const lessonsOfStudent = (env: Env, studentId: number, now: number) =>
  all<Lesson & { mates: string | null }>(env, `SELECT x.*, (SELECT GROUP_CONCAT(n, ', ') FROM (SELECT s2.name n FROM lessons o JOIN students s2 ON s2.id = o.student_id
      WHERE x.pair IS NOT NULL AND o.pair = x.pair AND o.start_ts = x.start_ts AND o.status = 'planned' AND o.id != x.id ORDER BY o.student_id)) mates
    FROM (${LESSON} WHERE l.student_id = ? AND l.status = 'planned' AND l.start_ts > ? ORDER BY l.start_ts LIMIT 8) x`, studentId, now);
/** Pending moves; `sname` is "Марк і Оля" for a pair lesson. */
export type Move = { id: number; tid: number; lesson_id: number; new_ts: number; by: string; sname: string; icon: string; start_ts: number; student_id: number; dur: number; pair: number | null };
/** Pending moves of several tutors in one query. */
export const pendingMovesOf = (env: Env, tutorIds: number[]) => (tutorIds.length ? all<Move>(env,
    `SELECT m.id, l.tutor_id tid, m.lesson_id, m.new_ts, m.by, COALESCE((SELECT GROUP_CONCAT(n, ' і ') FROM (SELECT s2.name n FROM lessons o JOIN students s2 ON s2.id = o.student_id
        WHERE l.pair IS NOT NULL AND o.pair = l.pair AND o.start_ts = l.start_ts AND o.status = 'planned' ORDER BY o.student_id)), s.name) sname,
       COALESCE(s.icon, '') icon, l.start_ts, l.student_id, ${LDUR} dur, l.pair
     FROM moves m JOIN lessons l ON l.id = m.lesson_id JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id
     WHERE l.tutor_id IN (${tutorIds.map(Number).join(',')}) AND m.status = 'pending' AND l.status = 'planned'`) : Promise.resolve([] as Move[]));
export const pendingMoves = (env: Env, tutorId: number) => pendingMovesOf(env, [tutorId]);
export const isContact = async (env: Env, tgId: number, studentId: number) =>
  !!(await one(env, 'SELECT 1 x FROM contacts WHERE tg_id = ? AND student_id = ?', tgId, studentId));

export async function notifyStudent(env: Env, studentId: number, text: string, markup?: unknown, cat?: Cat) {
  const ids = await all<{ tg_id: number }>(env, 'SELECT tg_id FROM contacts WHERE student_id = ?', studentId);
  for (const c of ids) await (cat ? sendCat(env, c.tg_id, cat, text, markup) : send(env, c.tg_id, text, markup));
  return ids.length;
}
/** Telegram ids of the families of many students in one query: student id -> chat ids. */
export async function contactsOf(env: Env, studentIds: number[]): Promise<Map<number, number[]>> {
  const out = new Map<number, number[]>();
  const ids = [...new Set(studentIds.filter((x) => Number.isInteger(x)))];
  if (!ids.length) return out;
  for (const r of await all<{ tg_id: number; student_id: number }>(env, `SELECT tg_id, student_id FROM contacts WHERE student_id IN (${ids.join(',')})`))
    out.set(r.student_id, [...(out.get(r.student_id) ?? []), r.tg_id]);
  return out;
}
/** Like notifyStudent, with the contacts already loaded by contactsOf. */
export async function notifyFrom(env: Env, contacts: Map<number, number[]>, studentId: number, text: string, markup?: unknown, cat?: Cat) {
  const ids = contacts.get(studentId) ?? [];
  for (const id of ids) await (cat ? sendCat(env, id, cat, text, markup) : send(env, id, text, markup));
  return ids.length;
}
/** " Урок у парі, з тобою буде Оля." for a member of a pair lesson, nothing otherwise. Only first names of the others. */
const withMates = (l: { student_id: number }, rows: { student_id: number; sname: string }[]) => {
  const o = rows.filter((x) => x.student_id !== l.student_id);
  return o.length ? ` Урок у парі, з тобою буде ${esc(o.map((x) => firstName(x.sname)).join(', '))}.` : '';
};

/** "і репетиторка вирішить" after «натисни «Не зможу»»; without a chosen form only "я передам". */
export const decide = (f: Form) => (f ? `і ${T(f).nom} вирішить` : 'я передам');
/** What a family reads after «Не зможу» on a pair lesson. */
export const cantText = (f: Form) => (f
  ? `Передав ${T(f).dat}. ${pick(f, 'Він', 'Вона', '')} вирішить: провести урок без тебе чи перенести обох. Поки що урок у силі.`
  : 'Передав. Далі буде одне з двох: урок без тебе або перенос для обох. Поки що урок у силі.');

/** "вт 16:00, чт 17:30" from weekly rows already ordered by weekday. '' for a student without a weekly time. */
export const schedOf = (r: { weekday: number; time_min: number }[]) => r.map((x) => `${DAY_SHORT[x.weekday]} ${hm(x.time_min)}`).join(', ');
export async function schedText(env: Env, studentId: number) {
  return schedOf(await regularOf(env, studentId));
}
/** What people read for a student with no weekly rows. Such a student picks a lesson every week (see «Записатись на урок»). */
export const FLEX = 'без постійного часу';
/** The weekly hours in words, or «без постійного часу». */
export const schedOr = (r: { weekday: number; time_min: number }[]) => schedOf(r) || FLEX;
export async function schedLine(env: Env, studentId: number) { return schedOr(await regularOf(env, studentId)); }

/** Creates the concrete lessons of the next 14 days from the weekly schedule. Safe to repeat. Members of a pair get the pair key.
 *  `fromDay` > 0 only fills the last days of the horizon (the cron does that on most runs). */
export async function materialize(env: Env, now: number, tutorId?: number, fromDay = 0) {
  const rows = await all<{ student_id: number; tutor_id: number; weekday: number; time_min: number; dur: number; pk: number | null }>(env,
    `SELECT r.student_id, s.tutor_id, r.weekday, r.time_min, COALESCE(s.dur, t.dur) dur, CASE WHEN s.pair IS NOT NULL THEN MIN(s.id, s.pair) END pk
     FROM regular r JOIN students s ON s.id = r.student_id JOIN tutors t ON t.id = s.tutor_id
     WHERE s.active = 1 ${tutorId ? 'AND s.tutor_id = ?' : ''}`, ...(tutorId ? [tutorId] : []));
  const stmts: D1PreparedStatement[] = [];
  for (let n = fromDay; n < 14; n++) {
    const ds = dayStart(now, n), wd = parts(ds).wd;
    for (const r of rows) {
      if (r.weekday !== wd) continue;
      const ts = atDay(ds, r.time_min);
      if (ts > now) stmts.push(env.DB.prepare('INSERT OR IGNORE INTO lessons(tutor_id, student_id, origin_ts, start_ts, dur, pair) VALUES(?,?,?,?,?,?)').bind(r.tutor_id, r.student_id, ts, ts, r.dur, r.pk));
    }
  }
  if (stmts.length) await env.DB.batch(stmts);
}

/** A taken stretch with where it comes from: `lid` a planned lesson, `mlid` the lesson a pending move belongs to, `pk`/`lst` its pair key and start. */
export type BusyRow = Busy & { lid: number | null; mlid: number | null; pk: number | null; lst: number | null };
/** The lesson to leave out of a busy check: itself and the other half of it when it is a pair lesson. */
export type Except = { id: number; pair: number | null; start_ts: number } | null;
const isOf = (x: BusyRow, e: Except) => {
  if (!e) return false;
  const id = x.lid ?? x.mlid;
  return id === e.id || (!!e.pair && x.pk === e.pair && x.lst === e.start_ts);
};
/** Busy rows minus everything that belongs to the lesson `e`. */
export const busyExcept = (busy: BusyRow[], e: Except) => (e ? busy.filter((x) => !isOf(x, e)) : busy);

/** Planned lessons, hours already offered to someone, windows a family took and hours a student asked to book, each with its real length.
 *  Nobody else can take these.
 *  One query. `except` leaves out that lesson, and the other half of it when it is a pair lesson. */
export async function busyOf(env: Env, tutorId: number, from: number, to: number, except: Except = null): Promise<BusyRow[]> {
  const rows = await all<BusyRow>(env, `SELECT l.start_ts ts, ${LDUR} dur, l.id lid, NULL mlid, l.pair pk, l.start_ts lst FROM lessons l JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id
      WHERE l.tutor_id = ? AND l.status = 'planned' AND l.start_ts >= ? AND l.start_ts < ?
    UNION ALL
    SELECT m.new_ts ts, ${LDUR} dur, NULL lid, m.lesson_id mlid, l.pair pk, l.start_ts lst FROM moves m JOIN lessons l ON l.id = m.lesson_id JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id
      WHERE l.tutor_id = ? AND m.status = 'pending' AND l.status = 'planned'
    UNION ALL
    SELECT ts, dur, NULL lid, NULL mlid, NULL pk, NULL lst FROM offers WHERE tutor_id = ? AND status = 'claimed' AND kind IN ('extra', 'book') AND ts >= ? AND ts < ?`,
  tutorId, from - MAX_DUR, to, tutorId, tutorId, from - MAX_DUR, to);
  return busyExcept(rows, except);
}

/** Free start times from already loaded busy rows (see freeFor). No I/O. */
export function freeFrom(t: Tutor, now: number, busy: BusyRow[], days = 7, except: Except = null, skipDay = 0, dur = t.dur): number[] {
  const hours = hoursOfTutor(t), b = busyExcept(busy, except);
  const out: number[] = [];
  for (let n = 0; n < days; n++) {
    const ds = dayStart(now, n), h = hours[parts(ds).wd];
    if (ds === skipDay || !h) continue;
    out.push(...freeSlots({ dayStart: ds, workStart: h[0], workEnd: h[1], dur, busy: b, now, step: dur >= 60 ? 60 : 30 }));
  }
  return out;
}

/** Can a lesson of `dur` minutes start exactly at `ts`: in the future, inside that weekday's hours, overlapping nothing? One query. */
export async function fitsAt(env: Env, t: Tutor, ts: number, dur: number, now: number): Promise<boolean> {
  if (!Number.isInteger(ts) || ts <= now || ts >= dayStart(now, 14)) return false;
  const h = hoursOfTutor(t)[parts(ts).wd], min = minutesOf(ts);
  if (!h || min < h[0] || min + dur > h[1]) return false;
  return !(await busyOf(env, t.id, ts - 4 * H, ts + 4 * H)).some((x) => overlaps(x.ts, x.dur, ts, dur));
}
/** Start times inside [from, to) every `step` minutes where a lesson of `dur` fits. For «Записати учня разово» on a free range. */
export async function startsIn(env: Env, t: Tutor, from: number, to: number, dur: number, step: number, now: number): Promise<number[]> {
  if (!(to > from) || to - from > 16 * H) return [];
  const h = hoursOfTutor(t)[parts(from).wd], ds = dayStart(from);
  if (!h) return [];
  const busy = await busyOf(env, t.id, from - 4 * H, to + 4 * H), out: number[] = [];
  // The week view draws ranges on the tutor's lesson grid; the real free time may run on until the next lesson or the end of the day.
  to = Math.max(to, Math.min(atDay(ds, h[1]), ...busy.filter((x) => x.ts >= to).map((x) => x.ts)));
  for (let ts = from; ts + dur * 60000 <= to; ts += step * 60000) {
    const min = minutesOf(ts);
    if (ts > now && dayStart(ts) === ds && min >= h[0] && min + dur <= h[1] && !busy.some((x) => overlaps(x.ts, x.dur, ts, dur))) out.push(ts);
  }
  return out;
}

/** Free start times for a lesson of `dur` minutes (the tutor's default if not given), inside each weekday's working hours. */
export async function freeFor(env: Env, t: Tutor, now: number, days = 7, except: Except = null, skipDay = 0, dur = t.dur): Promise<number[]> {
  return freeFrom(t, now, await busyOf(env, t.id, dayStart(now, 0), dayStart(now, days)), days, except, skipDay, dur);
}

/** Planned lessons of a tutor with their lengths, except one lesson (both halves of a pair). Used to re-check a move when it is accepted. */
async function takenBy(env: Env, tutorId: number, exceptLesson: number) {
  const ex = (await sameLesson(env, exceptLesson)).join(',') || '0';
  return all<Busy>(env, `SELECT l.start_ts ts, ${LDUR} dur FROM lessons l JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id
    WHERE l.tutor_id = ? AND l.status = 'planned' AND l.id NOT IN (${ex})`, tutorId);
}

/** Step one of picking a new time: the days that still have free hours. `pre` is the callback of a day ('dd' for a move, 'bd' for a booking). */
export function dayButtons(lessonId: number, slots: number[], pre = 'dd') {
  const days: number[] = [];
  for (const ts of slots) { const d = dayStart(ts); if (!days.includes(d)) days.push(d); }
  const rows: ReturnType<typeof b>[][] = [];
  days.slice(0, 10).forEach((d, i) => {
    if (i % 2 === 0) rows.push([]);
    rows[rows.length - 1].push(b(label(d).slice(0, 8), `${pre}:${lessonId}:${d / 60000}`));
  });
  return kb(rows);
}

/** Step two: the free hours of one day. `pre`: 'ms' for a move, 'bs' for a booking. */
export function slotButtons(lessonId: number, slots: number[], pre = 'ms') {
  const rows: ReturnType<typeof b>[][] = [];
  slots.slice(0, 24).forEach((ts, i) => {
    if (i % 3 === 0) rows.push([]);
    rows[rows.length - 1].push(b(hm(minutesOf(ts)), `${pre}:${lessonId}:${ts / 60000}`));
  });
  return kb(rows);
}

/** The tutor will be away on the day that starts at `ds`: nobody is charged, everyone gets to pick another time.
 *  A pair lesson is moved by the tutor, never by one family alone. */
export async function markAbsent(env: Env, t: Tutor, ds: number, now: number): Promise<string> {
  // The day is remembered too, so students without a weekly time cannot book it; their open requests for that day are closed.
  const closed = await markAway(env, t, ds, now);
  const ls = await lessonsOfTutor(env, t.id, Math.max(ds, now), dayStart(ds, 1));
  if (!ls.length) return `На цей день уроків уже нема. Записав, що тебе не буде: учні без постійного часу не зможуть обрати цей день.${closed ? ` Запити на урок цього дня (${closed}) закрив, учням написав.` : ''}`;
  await run(env, `UPDATE lessons SET absent = 1 WHERE tutor_id = ? AND id IN (${ls.map((l) => l.id).join(',')})`, t.id);
  // Everything is loaded once: the busy hours of the next 10 days and every family of that day.
  const busy = await busyOf(env, t.id, dayStart(now, 0), dayStart(now, 10));
  const contacts = await contactsOf(env, ls.map((l) => l.student_id));
  const reached: string[] = [], missed: string[] = [], pairs: string[] = [];
  const f = formOf(t), away = (ts: number) => (f ? `${T(f).gen} не буде ${label(ts)}` : `${label(ts)} уроку не буде`);
  for (const g of collapse(ls)) {
    if (g.members.length > 1) {
      for (const l of g.members)
        await notifyFrom(env, contacts, l.student_id, `<b>${esc(l.sname)}</b>: ${away(l.start_ts)}. Цей урок у парі не відбудеться і в оплату не рахується. ${f ? `Новий час запропонує ${T(f).nom}.` : 'Про новий час напишу окремо.'}`);
      pairs.push(esc(g.sname));
      continue;
    }
    const l = g;
    const free = freeFrom(t, now, busy, 10, l, ds, l.dur);
    const n = await notifyFrom(env, contacts, l.student_id, free.length
      ? `<b>${esc(l.sname)}</b>: ${away(l.start_ts)}. Цей урок не відбудеться і в оплату не рахується. Обери інший день:`
      : `<b>${esc(l.sname)}</b>: ${away(l.start_ts)}. Цей урок не відбудеться і в оплату не рахується. Вільних годин найближчим часом нема, ${f ? `новий час запропонує ${T(f).nom}` : 'про новий час напишу окремо'}.`,
    free.length ? dayButtons(l.id, free) : undefined);
    (n ? reached : missed).push(esc(l.sname));
  }
  return [
    'Ці уроки не відбудуться і в оплату не підуть.',
    reached.length ? `Написав: ${reached.join(', ')}. Кожен обере новий час, а ти підтвердиш.` : '',
    missed.length ? `Не підключені до бота, попередь особисто: ${missed.join(', ')}.` : '',
    pairs.length ? `Уроки в парі (${pairs.join('; ')}) переносиш ти: тисни на урок у «Тиждень» або напиши «перенеси Марка на ...». Сім'ї я попередив.` : '',
    closed ? `Запити на урок цього дня від учнів без постійного часу (${closed}) закрив, їм написав.` : '',
  ].filter(Boolean).join('\n');
}

/** Takes one lesson off a balance (n = -1) or gives it back (n = 1) for this lesson row. Call it after the row's status changed.
 *  In a pair with one account the pair lesson is paid once: a half counts only when the other half is not counted already. */
export async function bill(env: Env, lessonId: number, n: 1 | -1) {
  const r = await one<{ student_id: number; pair: number | null; start_ts: number; sp: number | null; mode: string | null }>(env,
    'SELECT l.student_id, l.pair, l.start_ts, s.pair sp, s.pair_mode mode FROM lessons l JOIN students s ON s.id = l.student_id WHERE l.id = ?', lessonId);
  if (!r) return;
  const payer = accountId({ id: r.student_id, pair: r.sp, pair_mode: r.mode });
  if (payer !== r.student_id && r.pair)
    return run(env, `UPDATE students SET balance = balance + ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM lessons o WHERE o.pair = ? AND o.start_ts = ? AND o.id != ? AND o.status IN ('done', 'noshow'))`,
      n, payer, r.pair, r.start_ts, lessonId);
  return run(env, 'UPDATE students SET balance = balance + ? WHERE id = ?', n, payer);
}

/** Charged lessons of the last three days: held ones and those the student skipped. One row per student, also in a pair. */
export const recentDone = (env: Env, tutorId: number, now: number) =>
  all<Lesson>(env, `${LESSON} WHERE l.tutor_id = ? AND l.status IN ('done', 'noshow') AND l.start_ts > ? ORDER BY l.start_ts DESC, l.student_id LIMIT 12`, tutorId, now - 72 * H);

/** Lessons that already started but are not counted yet (the cron counts them after they end). */
export const startedPlanned = async (env: Env, tutorId: number, now: number) =>
  (await all<Lesson>(env, `${LESSON} WHERE l.tutor_id = ? AND l.status = 'planned' AND l.absent = 0 AND l.start_ts <= ? AND l.start_ts > ? ORDER BY l.start_ts DESC, l.student_id`, tutorId, now, now - 3 * H));

/** A lesson did not happen: give it back. Works for a counted lesson and for one that started but is not counted yet. One member at a time. */
export async function undoLesson(env: Env, lessonId: number, tutorId: number, now = Date.now()): Promise<Result> {
  const l = await getLesson(env, lessonId);
  if (!l || l.tutor_id !== tutorId) return { ok: false, msg: 'Цей урок уже виправлено.' };
  if (l.status === 'planned' && l.start_ts <= now && !l.absent) {
    const upd = await run(env, "UPDATE lessons SET status = 'cancelled' WHERE id = ? AND status = 'planned'", l.id);
    if (!upd.meta.changes) return { ok: false, msg: 'Цей урок уже виправлено.' };
    await notifyStudent(env, l.student_id, `<b>${esc(l.sname)}</b>: урок ${label(l.start_ts)} не відбувся, в оплату він не рахується.`);
    return { ok: true, msg: `Урок ${esc(l.sname)} ${label(l.start_ts)} позначив як такий, що не відбувся. В оплату він не піде.` };
  }
  if (l.status !== 'done' && l.status !== 'noshow') return { ok: false, msg: 'Цей урок уже виправлено.' };
  const upd = await run(env, "UPDATE lessons SET status = 'cancelled' WHERE id = ? AND status IN ('done', 'noshow')", l.id);
  if (!upd.meta.changes) return { ok: false, msg: 'Цей урок уже виправлено.' };
  await bill(env, l.id, 1);
  await notifyStudent(env, l.student_id, `<b>${esc(l.sname)}</b>: урок ${label(l.start_ts)} не відбувся, в оплату він не рахується.`);
  return { ok: true, msg: `Урок ${esc(l.sname)} ${label(l.start_ts)} позначив як такий, що не відбувся. Повернув 1 урок на рахунок.` };
}

/** The student did not come and nobody warned in time: the lesson stays charged and the family is told why. One member at a time. */
export async function noShow(env: Env, lessonId: number, tutorId: number, now: number): Promise<Result> {
  const l = await getLesson(env, lessonId);
  if (!l || l.tutor_id !== tutorId) return { ok: false, msg: 'Нема такого уроку.' };
  if (l.status === 'noshow') return { ok: false, msg: 'Цей урок уже позначено: учня не було.' };
  if (l.status === 'done') {
    const upd = await run(env, "UPDATE lessons SET status = 'noshow' WHERE id = ? AND status = 'done'", l.id);
    if (!upd.meta.changes) return { ok: false, msg: 'Цей урок уже виправлено.' };
  } else if (l.status === 'planned' && l.start_ts <= now && !l.absent) {
    // Not counted by the cron yet: count it now, once.
    const upd = await run(env, "UPDATE lessons SET status = 'noshow' WHERE id = ? AND status = 'planned'", l.id);
    if (!upd.meta.changes) return { ok: false, msg: 'Цей урок уже виправлено.' };
    await bill(env, l.id, -1);
  } else return { ok: false, msg: l.status === 'planned' ? 'Цей урок ще не почався.' : 'Цей урок уже виправлено.' };
  const t = (await getTutor(env, tutorId))!;
  await notifyStudent(env, l.student_id, `<b>${esc(l.sname)}</b>: на уроці ${label(l.start_ts)} учня не було. Урок зараховано в оплату, бо ніхто не попередив щонайменше за ${t.deadline_h} год.`);
  return { ok: true, msg: `Урок ${esc(l.sname)} ${label(l.start_ts)}: учня не було, урок зараховано. Сім'ю попередив.` };
}

export async function requestMove(env: Env, lessonId: number, newTs: number, by: 'student' | 'tutor', now: number): Promise<Result> {
  const l = await getLesson(env, lessonId);
  if (!l || l.status !== 'planned' || l.start_ts <= now) return { ok: false, msg: 'Цього уроку вже нема в розкладі.' };
  const t = (await getTutor(env, l.tutor_id))!;
  const sib = await siblings(env, l), name = esc(sib.map((x) => x.sname).join(' і ')), f = formOf(t);
  if (by === 'student' && sib.length > 1) return { ok: false, msg: `Це урок у парі, самостійно його не перенесеш. Якщо не зможеш, натисни «Не зможу», ${decide(f)}.` };
  if (newTs <= now) return { ok: false, msg: 'Цей час уже минув.' };
  if (by === 'student' && !l.absent && l.start_ts - now < t.deadline_h * H)
    return { ok: false, msg: `До уроку менше ніж ${t.deadline_h} год, переносити самостійно вже запізно. Напиши ${f ? `${T(f).dat} ` : ''}напряму.` };
  const busy = await busyOf(env, t.id, newTs - 4 * H, newTs + 4 * H, l);
  if (busy.some((x) => overlaps(x.ts, x.dur, newTs, l.dur))) return { ok: false, msg: `На ${label(newTs)} уже зайнято. Обери інший час.` };
  if (by === 'student' && !(await freeFor(env, t, now, 14, l, 0, l.dur)).includes(newTs)) return { ok: false, msg: 'Цей час недоступний. Обери один із запропонованих.' };
  const ids = sib.map((x) => x.id).join(',');
  await run(env, `UPDATE moves SET status = 'declined' WHERE lesson_id IN (${ids}) AND status = 'pending'`);
  const mv = await run(env, 'INSERT INTO moves(lesson_id, new_ts, by, created) VALUES(?,?,?,?)', l.id, newTs, by, now);
  const id = mv.meta.last_row_id;
  const yesNo = kb([[b('Так', `ma:${id}`), b('Ні', `md:${id}`)]]);
  if (by === 'student') {
    await sendCat(env, t.id, 'kytsia', `<b>${name}</b> хоче перенести урок із ${label(l.start_ts)} на <b>${label(newTs)}</b>. Киця чекає на твою відповідь.`, yesNo);
    return { ok: true, msg: `Запит надіслано. ${f ? `Поки ${T(f).nom} не підтвердить` : 'Поки перенос не підтверджено'}, урок лишається ${label(l.start_ts)}.` };
  }
  let n = 0;
  for (const x of sib)
    n += await notifyStudent(env, x.student_id, `<b>${esc(x.sname)}</b>: ${f ? `${T(f).nom} пропонує перенести урок` : 'урок пропонують перенести'} із ${label(l.start_ts)} на <b>${label(newTs)}</b>.${withMates(x, sib)} Підходить?`, yesNo);
  if (!n) {
    await forceMove(env, id);
    return { ok: true, msg: `${name} ще не ${sib.length > 1 ? 'підключені' : 'підключився'} до бота, тому переніс одразу на <b>${label(newTs)}</b>.` };
  }
  return { ok: true, moveId: id, msg: `Написав: ${name}. Чекаю на «так»${sib.length > 1 ? ' від обох сімей' : ''}. До того урок лишається ${label(l.start_ts)}.` };
}

/** The tutor already agreed by phone: move now and just tell the family (both families of a pair). */
export async function forceMoveNotify(env: Env, moveId: number, tutorId: number, now: number): Promise<Result> {
  const m = await one<{ id: number; lesson_id: number; new_ts: number; status: string }>(env, 'SELECT * FROM moves WHERE id = ?', moveId);
  if (!m || m.status !== 'pending') return { ok: false, msg: 'Цей запит уже закрито.' };
  const l = await getLesson(env, m.lesson_id);
  if (!l || l.tutor_id !== tutorId || l.status !== 'planned') return { ok: false, msg: 'Цього уроку вже нема в розкладі.' };
  const taken = await takenBy(env, tutorId, l.id);
  if (m.new_ts <= now || taken.some((x) => overlaps(x.ts, x.dur, m.new_ts, l.dur))) return { ok: false, msg: 'Цей час уже недоступний.' };
  const sib = await siblings(env, l);
  await forceMove(env, m.id);
  for (const x of sib) await notifyStudent(env, x.student_id, `<b>${esc(x.sname)}</b>: урок перенесено на <b>${label(m.new_ts)}</b>.${withMates(x, sib)}`);
  return { ok: true, msg: `Переніс: ${esc(sib.map((x) => x.sname).join(' і '))}, <b>${label(m.new_ts)}</b>. ${sib.length > 1 ? 'Обидві сім\'ї попередив.' : 'Учня попередив.'}` };
}

/** Moves the lesson of this request, both rows of a pair lesson together. */
export async function forceMove(env: Env, moveId: number) {
  const m = await one<{ lesson_id: number; new_ts: number }>(env, 'SELECT * FROM moves WHERE id = ?', moveId);
  if (!m) return {};
  const l = await getLesson(env, m.lesson_id);
  const ids = l && l.status === 'planned' ? (await siblings(env, l)).map((x) => x.id) : [m.lesson_id];
  await env.DB.batch([
    env.DB.prepare(`UPDATE lessons SET start_ts = ?, r24 = 0, r1 = 0, confirmed = 0, absent = 0, cant = 0 WHERE id IN (${ids.join(',')})`).bind(m.new_ts),
    env.DB.prepare("UPDATE moves SET status = 'accepted' WHERE id = ?").bind(moveId),
    env.DB.prepare("UPDATE offers SET status = 'taken' WHERE move_id = ? AND status = 'claimed'").bind(moveId),
  ]);
  return {};
}

export async function resolveMove(env: Env, moveId: number, accept: boolean, actor: number, now: number): Promise<Result> {
  const m = await one<{ id: number; lesson_id: number; new_ts: number; by: string; status: string; agreed: string | null }>(env, 'SELECT * FROM moves WHERE id = ?', moveId);
  if (!m || m.status !== 'pending') return { ok: false, msg: 'Цей запит уже закрито.' };
  const l = await getLesson(env, m.lesson_id);
  if (!l || l.status !== 'planned' || l.start_ts <= now) return { ok: false, msg: 'Цього уроку вже нема в розкладі.' };
  const sib = await siblings(env, l), name = esc(sib.map((x) => x.sname).join(' і '));
  const isTutor = actor === l.tutor_id;
  const mineOf: number[] = [];
  for (const x of sib) if (await isContact(env, actor, x.student_id)) mineOf.push(x.student_id);
  if ((m.by === 'student' && !isTutor) || (m.by === 'tutor' && !mineOf.length)) return { ok: false, msg: 'Підтвердити має інша сторона.' };
  // A window this request came from opens again for the others, or closes when the time is gone.
  const reopen = (open: boolean) => run(env, "UPDATE offers SET status = CASE WHEN ? AND ts > ? THEN 'open' ELSE 'closed' END, sid = NULL, kind = NULL, dur = NULL, move_id = NULL WHERE move_id = ? AND status = 'claimed'", open ? 1 : 0, now, m.id);
  if (!accept) {
    await run(env, "UPDATE moves SET status = 'declined' WHERE id = ?", m.id);
    await reopen(true);
    const text = `Перенос на ${label(m.new_ts)} не підійшов. Урок <b>${name}</b> лишається ${label(l.start_ts)}.`;
    if (m.by === 'student') await notifyStudent(env, l.student_id, text);
    else {
      await send(env, l.tutor_id, text);
      for (const x of sib) if (!mineOf.includes(x.student_id)) await notifyStudent(env, x.student_id, text);
    }
    return { ok: true, msg: `Відхилено. Урок лишається ${label(l.start_ts)}.` };
  }
  const taken = await takenBy(env, l.tutor_id, l.id);
  if (m.new_ts <= now || taken.some((x) => overlaps(x.ts, x.dur, m.new_ts, l.dur))) {
    await run(env, "UPDATE moves SET status = 'declined' WHERE id = ?", m.id);
    await reopen(false);
    return { ok: false, msg: 'Цей час уже недоступний. Урок лишився на старому місці.' };
  }
  if (m.by === 'tutor' && sib.length > 1) {
    // A pair lesson moves when every connected family said yes. A family that is not in the bot does not block it.
    const agreed = new Set([...(m.agreed ?? '').split(',').filter(Boolean).map(Number), ...mineOf]);
    const waiting: Lesson[] = [];
    for (const x of sib) if (!agreed.has(x.student_id) && (await one(env, 'SELECT 1 x FROM contacts WHERE student_id = ?', x.student_id))) waiting.push(x);
    if (waiting.length) {
      await run(env, 'UPDATE moves SET agreed = ? WHERE id = ? AND status = ?', [...agreed].join(','), m.id, 'pending');
      return { ok: true, msg: `Записав твоє «так». Урок переїде, коли погодиться й ${esc(waiting.map((x) => firstName(x.sname)).join(', '))}. Поки що він ${label(l.start_ts)}.` };
    }
  }
  await forceMove(env, m.id);
  const done = `Готово: урок <b>${name}</b> перенесено на <b>${label(m.new_ts)}</b>.`;
  if (m.by === 'student') await notifyStudent(env, l.student_id, done);
  else {
    await send(env, l.tutor_id, done);
    for (const x of sib) if (!mineOf.includes(x.student_id)) await notifyStudent(env, x.student_id, done);
  }
  return { ok: true, msg: `Перенесено на ${label(m.new_ts)}.` };
}

export async function cancelLesson(env: Env, lessonId: number, actor: number, now: number): Promise<Result> {
  const l = await getLesson(env, lessonId);
  if (!l || l.status !== 'planned' || l.start_ts <= now) return { ok: false, msg: 'Цього уроку вже нема в розкладі.' };
  const t = (await getTutor(env, l.tutor_id))!;
  const byTutor = actor === t.id;
  if (!byTutor && !(await one(env, 'SELECT 1 x FROM contacts WHERE tg_id = ? AND student_id = ?', actor, l.student_id))) return { ok: false, msg: 'Це не твій урок.' };
  const sib = await siblings(env, l);
  const f = formOf(t);
  if (!byTutor && sib.length > 1) return { ok: false, msg: `Це урок у парі, самостійно його не скасуєш. Якщо не зможеш, натисни «Не зможу», ${decide(f)}.` };
  const ids = sib.map((x) => x.id).join(',');
  await env.DB.batch([
    env.DB.prepare(`UPDATE lessons SET status = 'cancelled' WHERE id IN (${ids}) AND status = 'planned'`),
    env.DB.prepare(`UPDATE moves SET status = 'declined' WHERE lesson_id IN (${ids}) AND status = 'pending'`),
  ]);
  if (byTutor) {
    for (const x of sib) await notifyStudent(env, x.student_id, `<b>${esc(x.sname)}</b>: урок ${label(l.start_ts)} скасовано${f ? ` ${T(f).ins}` : ''}. В оплату він не рахується.`);
    return { ok: true, ts: l.start_ts, msg: `Скасував урок ${esc(sib.map((x) => x.sname).join(' і '))} ${label(l.start_ts)}.` };
  }
  // On a day the tutor is away nothing is charged, so a late cancel there asks nothing.
  const late = !l.absent && l.start_ts - now < t.deadline_h * H;
  const keys: Btn[][] = late ? [[b('Рахувати', `late:${l.id}:1`), b('Не рахувати', `late:${l.id}:0`)]] : [];
  keys.push([b('Запропонувати вікно', `wo:${l.start_ts / 60000}`)]);
  await send(env, t.id, `<b>${esc(l.sname)}</b> скасував урок ${label(l.start_ts)}.${late ? ` Це менше ніж за ${t.deadline_h} год. Рахувати його в оплату?` : ' Час звільнився, можна запропонувати його іншим.'}`, kb(keys));
  return { ok: true, msg: `Урок ${label(l.start_ts)} скасовано.${late ? ` Це пізнє скасування, ${f ? `${T(f).nom} вирішить` : 'окремо вирішать'}, чи рахувати його.` : ''}` };
}

/** A member of a pair lesson cannot come. Nothing changes yet: the tutor decides to hold it with one or to move both. */
export async function cantCome(env: Env, lessonId: number, actor: number, now: number): Promise<Result> {
  const l = await getLesson(env, lessonId);
  if (!l || l.status !== 'planned' || l.start_ts <= now) return { ok: false, msg: 'Цього уроку вже нема в розкладі.' };
  if (!(await isContact(env, actor, l.student_id))) return { ok: false, msg: 'Це не твій урок.' };
  const others = (await siblings(env, l)).slice(1);
  if (!others.length) return { ok: false, msg: 'Цей урок уже не в парі. Перенести чи скасувати його можна звичайними кнопками.' };
  // The minute of the report is kept, so the tutor's later choice knows whether it came in time.
  const upd = await run(env, 'UPDATE lessons SET cant = ? WHERE id = ? AND COALESCE(cant, 0) = 0', Math.floor(now / 60000), l.id);
  const t = (await getTutor(env, l.tutor_id))!, f = formOf(t);
  if (!upd.meta.changes) return { ok: true, msg: f ? `«Не зможу» вже передано. ${cap(T(f).nom)} вирішить, а я напишу.` : '«Не зможу» вже передано. Щойно буде рішення, я напишу.' };
  const late = l.start_ts - now < t.deadline_h * H;
  await sendCat(env, t.id, 'kytsia', `<b>${esc(l.sname)}</b> не зможе на урок у парі ${label(l.start_ts)} (пара: ${esc([l, ...others].map((x) => x.sname).join(' і '))}).${late ? ` Повідомили пізніше ніж за ${t.deadline_h} год.` : ''} Що робимо?`,
    kb([[b(`Провести з одним (${firstName(others[0].sname)})`.slice(0, 40), `p1:${l.id}`)], [b('Перенести обох', `p2:${l.id}`)]]));
  return { ok: true, msg: cantText(f) };
}

/** «Провести з одним»: this member's half is called off, the other half stays. Charged only if the existing late rule says so. */
export async function holdWithOne(env: Env, lessonId: number, tutorId: number, now: number): Promise<Result> {
  const l = await getLesson(env, lessonId);
  if (!l || l.tutor_id !== tutorId || l.status !== 'planned') return { ok: false, msg: 'Цього уроку вже нема в розкладі.' };
  if (l.start_ts <= now) return { ok: false, msg: 'Урок уже почався. Познач його через «Не відбувся».' };
  const others = (await siblings(env, l)).slice(1);
  if (!others.length) return { ok: false, msg: 'Цей урок уже не в парі.' };
  const upd = await run(env, "UPDATE lessons SET status = 'cancelled' WHERE id = ? AND status = 'planned'", l.id);
  if (!upd.meta.changes) return { ok: false, msg: 'Цей урок уже виправлено.' };
  await run(env, `UPDATE moves SET status = 'declined' WHERE lesson_id IN (${[l.id, ...others.map((x) => x.id)].join(',')}) AND status = 'pending'`);
  const t = (await getTutor(env, tutorId))!, f = formOf(t);
  const s = await getStudent(env, l.student_id);
  // Late only when the family said «не зможу» inside the deadline; the tutor's own choice is never charged.
  const late = !!l.cant && l.start_ts - l.cant * 60000 < t.deadline_h * H && accountId(s ?? { id: l.student_id, pair: null, pair_mode: null }) === l.student_id;
  await notifyStudent(env, l.student_id, `<b>${esc(l.sname)}</b>: урок ${label(l.start_ts)} відбудеться без тебе. ${late ? `Чи рахувати його в оплату, ${f ? `вирішить ${T(f).nom}` : 'вирішать окремо'}, бо попередили пізно.` : 'В оплату він для тебе не рахується.'}`);
  for (const o of others) await notifyStudent(env, o.student_id, `<b>${esc(o.sname)}</b>: урок ${label(l.start_ts)} у силі. ${esc(firstName(l.sname))} цього разу не зможе.`);
  const msg = `Урок ${label(l.start_ts)} проведеш з: ${esc(others.map((x) => x.sname).join(', '))}. ${esc(l.sname)} не буде, ${late ? `попередили пізніше ніж за ${t.deadline_h} год. Рахувати цей урок для ${esc(firstName(l.sname))}?` : 'в оплату не рахую. Обом сім\'ям написав.'}`;
  return { ok: true, msg, markup: late ? kb([[b('Рахувати', `late:${l.id}:1`), b('Не рахувати', `late:${l.id}:0`)]]) : undefined };
}

/** A balance change and its row in the payment history, in one transaction. A correction is marked kind = 'fix'; on a database
 *  that has no payments.kind column yet (before the migration) the row is written without the mark. */
async function payBatch(env: Env, studentId: number, kind: 'fix' | null, rowSql: (withKind: boolean) => D1PreparedStatement, after: D1PreparedStatement[] = [], before: D1PreparedStatement[] = []) {
  if (!kind) return env.DB.batch([...before, rowSql(false), ...after]);
  try { return await env.DB.batch([...before, rowSql(true), ...after]); } catch (e) {
    if (!/kind/i.test(String(e))) throw e;
    return env.DB.batch([...before, rowSql(false), ...after]);
  }
}

export async function pay(env: Env, studentId: number, n: number, kind: 'fix' | null = null) {
  const ts = Date.now();
  await payBatch(env, studentId, kind,
    (k) => (k ? env.DB.prepare('INSERT INTO payments(student_id, n, ts, kind) VALUES(?,?,?,?)').bind(studentId, n, ts, kind) : env.DB.prepare('INSERT INTO payments(student_id, n, ts) VALUES(?,?,?)').bind(studentId, n, ts)),
    [], [env.DB.prepare('UPDATE students SET balance = balance + ? WHERE id = ?').bind(n, studentId)]);
  return (await getStudent(env, studentId))!;
}

/** «Марк баланс 5»: sets the balance and writes the difference into the history as a correction. */
export async function setBalance(env: Env, studentId: number, to: number) {
  const ts = Date.now();
  // The row is computed from the old balance inside the same transaction, before the balance changes.
  await payBatch(env, studentId, 'fix',
    (k) => env.DB.prepare(`INSERT INTO payments(student_id, n, ts${k ? ', kind' : ''}) SELECT id, ? - balance, ?${k ? ", 'fix'" : ''} FROM students WHERE id = ? AND balance != ?`).bind(to, ts, studentId, to),
    [env.DB.prepare('UPDATE students SET balance = ? WHERE id = ?').bind(to, studentId)]);
  return (await getStudent(env, studentId))!;
}

export const balanceText = (s: { balance: number; price: number }) =>
  s.balance > 0 ? `оплачено наперед: ${s.balance}` : s.balance < 0 ? `борг: ${-s.balance} ур., ${-s.balance * s.price} грн` : 'оплачено все';

/** One lesson of tutor time per pair lesson; money per student, a pair with one account at its one price. */
export async function monthMoney(env: Env, tutorId: number, from: number) {
  const rows = await all<{ id: number; pair: number | null; start_ts: number; price: number; shared: number }>(env,
    `SELECT l.id, l.pair, l.start_ts, a.price, (s.pair IS NOT NULL AND s.pair_mode = 'shared') shared FROM lessons l JOIN students s ON s.id = l.student_id
     JOIN students a ON a.id = (CASE WHEN s.pair IS NOT NULL AND s.pair_mode = 'shared' THEN MIN(s.id, s.pair) ELSE s.id END)
     WHERE l.tutor_id = ? AND l.status IN ('done', 'noshow') AND l.start_ts >= ?`, tutorId, from);
  const seen = new Set<string>(), paid = new Set<string>();
  let n = 0, sum = 0;
  for (const r of rows) {
    const k = r.pair ? `${r.pair}:${r.start_ts}` : `l${r.id}`;
    if (!seen.has(k)) { seen.add(k); n++; }
    if (r.shared && r.pair) { if (paid.has(k)) continue; paid.add(k); }
    sum += r.price;
  }
  return { n, sum };
}

const durMark = (l: Lesson, t: Tutor) => (l.dur !== t.dur ? `, ${l.dur} хв` : '');

/** Today's lessons (`pre` when the caller already loaded them and the pending moves). */
export async function todayText(env: Env, t: Tutor, now: number, pre?: { ls: Lesson[]; moves: Move[] }) {
  const ls = collapse(notOver(pre ? pre.ls : await lessonsOfTutor(env, t.id, now - MAX_DUR, dayStart(now, 1)), now));
  if (!ls.length) return 'Сьогодні уроків більше нема.';
  const mv = pre ? pre.moves : await pendingMoves(env, t.id);
  const ids = (g: Group) => g.members.map((m) => m.id);
  return `<b>Сьогодні уроків: ${ls.length}</b>\n` + ls.map((l) =>
    `${hm(parts(l.start_ts).h * 60 + parts(l.start_ts).mi)} ${esc(groupName(l))}${durMark(l, t)}${cantMark(l)}${l.extra ? ', разовий' : ''}${mv.some((m) => ids(l).includes(m.lesson_id)) ? ', просить перенести' : ''}${l.confirmed ? ' ✓' : ''}`).join('\n');
}

export async function weekText(env: Env, t: Tutor, now: number) {
  const ls = collapse(notOver(await lessonsOfTutor(env, t.id, now - MAX_DUR, dayStart(now, 7)), now));
  const mv = await pendingMoves(env, t.id);
  const kids = await studentsOf(env, t.id);
  const out = [`<b>Тиждень: уроків ${ls.length}</b>`];
  for (let n = 0; n < 7; n++) {
    const ds = dayStart(now, n), de = dayStart(now, n + 1), p = parts(ds);
    const day = ls.filter((l) => l.start_ts >= ds && l.start_ts < de);
    const cakes = kids.filter((s) => isBday(s.bday, p.y, p.m, p.d));
    const head = `<b>${['', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'НД'][p.wd]} ${String(p.d).padStart(2, '0')}.${String(p.m).padStart(2, '0')}</b>${n === 0 ? ' (сьогодні)' : ''}${cakes.length ? ` 🎂 ${esc(cakes.map((s) => s.name).join(', '))}` : ''}`;
    out.push(`\n${head}\n` + (day.length
      ? day.map((l) => `${hm(minutesOf(l.start_ts))} ${esc(groupName(l))}${l.dur !== t.dur ? ` (${l.dur} хв)` : ''}${l.members.length > 1 ? ' (пара)' : ''}${cantMark(l)}${mv.some((m) => l.members.some((x) => x.id === m.lesson_id)) ? ' (просить перенести)' : ''}${l.extra ? ' (разовий)' : l.start_ts !== l.origin_ts ? ' (перенесено)' : ''}${l.absent ? ' (тебе не буде)' : ''}${l.confirmed ? ' ✓' : ''}`).join('\n')
      : 'уроків нема'));
  }
  return out.join('\n');
}

// ---------- The cron ----------
// Workers Free allows 50 D1 queries and 50 outgoing requests per invocation. The cron works set-based: every step is one or two
// queries for ALL tutors together, so its D1 cost does not grow with the number of tutors (about 20 at most). Telegram messages
// are the part that grows, so one run sends at most CRON_TG of them. What does not fit waits for the next run (10 minutes later)
// and is never dropped: its flag (r1, r24, last_digest, wrap) is set only when the message is actually sent.

/** Telegram messages one cron run may send. */
export const CRON_TG = 40;
type Budget = { left: number };
/** Minutes after Kyiv midnight when the evening wrap-up goes out. */
export const WRAP_AT = 20 * 60 + 30;

/** Runs every 10 minutes: new lessons, finished lessons, reminders, morning digest, evening wrap-up. */
export async function cron(env: Env, now: number) {
  const budget: Budget = { left: CRON_TG };
  // One step failing must not stop the others (or other tutors' reminders).
  const step = async (name: string, f: () => Promise<unknown>) => { try { await f(); } catch (e) { console.log('cron step failed', name, String(e)); } };
  await step('materialize', async () => {
    // The whole 14-day horizon once a Kyiv day, otherwise only the days that just entered it.
    const first = await run(env, "INSERT INTO kv(k, v) VALUES('mat', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v WHERE kv.v != excluded.v", dateKey(now));
    await materialize(env, now, undefined, first.meta.changes ? 0 : 12);
  });
  await step('moves', () => expireMoves(env, now, budget));
  await step('bookings', () => expireBookings(env, now, budget));
  await step('cleanup', () => env.DB.batch([
    // A window that is not taken goes away when its time comes.
    env.DB.prepare("UPDATE offers SET status = 'closed' WHERE status IN ('open', 'claimed') AND ts < ?").bind(now),
    // Double-tap guards are needed for a few seconds; two days is plenty.
    env.DB.prepare("DELETE FROM kv WHERE k LIKE 'tap:%' AND CAST(v AS INTEGER) < ?").bind(now - 48 * H),
    // Days the tutor said «мене не буде» are kept until they are over.
    env.DB.prepare("DELETE FROM kv WHERE k LIKE 'away:%' AND CAST(v AS INTEGER) < ?").bind(now - 48 * H),
  ]));
  await step('finish', () => finishLessons(env, now));
  await step('remind', () => remindAll(env, now, budget));
  await step('digest', () => morningAndEvening(env, now, budget));
  await step('news', () => sendNews(env, budget));
}

/** «Що нового» to tutors with students who have not seen this release, as many as this run's messages allow. One select, one batch.
 *  The claim is conditional, so a tutor who got it from a message at the same moment is not sent it twice. Never to students. */
async function sendNews(env: Env, budget: Budget) {
  if (budget.left <= 0) return;
  const due = await all<Tutor>(env, `SELECT t.* FROM tutors t WHERE EXISTS (SELECT 1 FROM students s WHERE s.tutor_id = t.id AND s.active = 1)
    AND NOT EXISTS (SELECT 1 FROM kv WHERE k = 'news:' || t.id AND CAST(v AS INTEGER) >= ?) ORDER BY t.id LIMIT ?`, NEWS_V, budget.left);
  if (!due.length) return;
  const got = await env.DB.batch([...due.map((t) => claimNews(env, t.id)),
    // With the form buttons inside the news, the separate form question is not asked later.
    ...due.filter((t) => t.form === null).map((t) => env.DB.prepare('INSERT OR IGNORE INTO kv(k, v) VALUES(?, ?)').bind(`fq:${t.id}`, String(Date.now())))]);
  for (let i = 0; i < due.length; i++) {
    if (!got[i]?.meta?.changes || budget.left <= 0) continue;
    budget.left--;
    const m = newsMessage(env, due[i]);
    await send(env, due[i].id, m.text, m.markup);
  }
}

/** Pending moves whose time passed or whose lesson is gone are closed, and whoever asked is told. */
async function expireMoves(env: Env, now: number, budget: Budget) {
  const rows = await all<{ id: number; by: string; new_ts: number; tutor_id: number | null; student_id: number | null; start_ts: number | null; status: string | null; sname: string | null }>(env,
    `SELECT m.id, m.by, m.new_ts, l.tutor_id, l.student_id, l.start_ts, l.status, s.name sname FROM moves m LEFT JOIN lessons l ON l.id = m.lesson_id LEFT JOIN students s ON s.id = l.student_id
     WHERE m.status = 'pending' AND (m.new_ts < ? OR l.status != 'planned' OR l.start_ts < ?)`, now, now);
  if (!rows.length) return;
  const closed = new Set((await all<{ id: number }>(env, `UPDATE moves SET status = 'declined' WHERE status = 'pending' AND id IN (${rows.map((r) => r.id).join(',')}) RETURNING id`)).map((r) => r.id));
  // A lesson that was cancelled took its request with it; nobody needs a second message about that.
  const tell = rows.filter((r) => closed.has(r.id) && r.student_id && r.status !== 'cancelled');
  const contacts = await contactsOf(env, tell.filter((r) => r.by === 'student').map((r) => r.student_id!));
  for (const r of tell) {
    const what = `перенести урок ${label(r.start_ts!)} на ${label(r.new_ts)}`;
    if (r.by === 'student') {
      if (budget.left < (contacts.get(r.student_id!)?.length ?? 0)) continue;
      budget.left -= await notifyFrom(env, contacts, r.student_id!, `<b>${esc(r.sname ?? '')}</b>: запит ${what} закрито: відповіді не було вчасно. Урок лишився на своєму часі.`);
    } else if (budget.left > 0) {
      budget.left--;
      await send(env, r.tutor_id!, `<b>${esc(r.sname ?? '')}</b>: на твою пропозицію ${what} ніхто не відповів вчасно. Урок лишився на своєму часі.`);
    }
  }
}

/** Lessons whose own length has passed: charged once (both rows of a pair by their payment mode), or cancelled when the tutor was away.
 *  One select and one batch for all tutors. Each charge is conditional on the lesson still being planned, inside the same transaction
 *  as the status change, so an undo or a no-show tapped at the same moment cannot charge twice. */
async function finishLessons(env: Env, now: number) {
  const done = await all<{ id: number; student_id: number; absent: number; pair: number | null; start_ts: number; sp: number | null; mode: string | null }>(env,
    `SELECT l.id, l.student_id, l.absent, l.pair, l.start_ts, s.pair sp, s.pair_mode mode FROM lessons l JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id
     WHERE l.status = 'planned' AND l.start_ts + ${LDUR} * 60000 < ? ORDER BY l.start_ts, l.student_id`, now);
  if (!done.length) return;
  const P = (sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a);
  const stmts: D1PreparedStatement[] = [];
  for (const l of done) {
    if (l.absent) { stmts.push(P("UPDATE lessons SET status = 'cancelled' WHERE id = ? AND status = 'planned'", l.id)); continue; }
    const payer = accountId({ id: l.student_id, pair: l.sp, pair_mode: l.mode });
    const still = "EXISTS (SELECT 1 FROM lessons WHERE id = ? AND status = 'planned')";
    stmts.push(payer !== l.student_id && l.pair
      ? P(`UPDATE students SET balance = balance - 1 WHERE id = ? AND ${still} AND NOT EXISTS (SELECT 1 FROM lessons o WHERE o.pair = ? AND o.start_ts = ? AND o.id != ? AND o.status IN ('done', 'noshow'))`,
        payer, l.id, l.pair, l.start_ts, l.id)
      : P(`UPDATE students SET balance = balance - 1 WHERE id = ? AND ${still}`, payer, l.id));
    stmts.push(P("UPDATE lessons SET status = 'done' WHERE id = ? AND status = 'planned'", l.id));
  }
  await env.DB.batch(stmts);
}

/** " Урок у парі, з тобою буде Оля." from the names of the others. */
const matesText = (names: string[]) => (names.length ? ` Урок у парі, з тобою буде ${esc(names.map(firstName).join(', '))}.` : '');
/** "через годину" or "через 20 хв": the hour reminder also goes out for a lesson moved or added less than an hour ahead. */
export const soonText = (left: number) => (left > 50 * 60000 ? 'через годину' : `через ${Math.max(1, Math.round(left / 60000))} хв`);

/** The day-before and the hour-before reminders of every tutor: one select, one contacts query, one batch for the flags. */
async function remindAll(env: Env, now: number, budget: Budget) {
  const due = await all<{ id: number; student_id: number; start_ts: number; r1: number; sname: string; deadline_h: number; mates: string | null }>(env,
    `SELECT l.id, l.student_id, l.start_ts, l.r1, s.name sname, t.deadline_h,
       (SELECT GROUP_CONCAT(n, char(31)) FROM (SELECT s2.name n FROM lessons o JOIN students s2 ON s2.id = o.student_id
         WHERE l.pair IS NOT NULL AND o.pair = l.pair AND o.start_ts = l.start_ts AND o.status = 'planned' AND o.id != l.id ORDER BY o.student_id)) mates
     FROM lessons l JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id
     WHERE l.status = 'planned' AND l.absent = 0 AND l.start_ts >= ? AND l.start_ts < ?
       AND ((l.start_ts - ? <= ? AND l.r1 = 0)
         OR (l.start_ts - ? > ? AND l.r24 = 0 AND t.remind_day = 1 AND NOT EXISTS (SELECT 1 FROM moves m JOIN lessons o ON o.id = m.lesson_id
               WHERE m.status = 'pending' AND o.status = 'planned' AND (o.id = l.id OR (l.pair IS NOT NULL AND o.pair = l.pair AND o.start_ts = l.start_ts)))))
     ORDER BY l.start_ts, l.student_id`, now, now + 24 * H, now, 65 * 60000, now, 2 * H);
  if (!due.length) return;
  const contacts = await contactsOf(env, due.map((l) => l.student_id));
  // Soonest first; what does not fit into this run's messages keeps its flag unset and goes out in the next run.
  const go: typeof due = [];
  for (const l of due) {
    const cost = contacts.get(l.student_id)?.length ?? 0;
    if (cost > budget.left) break;
    budget.left -= cost;
    go.push(l);
  }
  const hour = (l: (typeof due)[number]) => l.start_ts - now <= 65 * 60000 && !l.r1;
  const r1 = go.filter(hour).map((l) => l.id), r24 = go.filter((l) => !hour(l)).map((l) => l.id);
  const stmts = [
    ...(r1.length ? [env.DB.prepare(`UPDATE lessons SET r1 = 1, r24 = 1 WHERE id IN (${r1.join(',')})`)] : []),
    ...(r24.length ? [env.DB.prepare(`UPDATE lessons SET r24 = 1 WHERE id IN (${r24.join(',')})`)] : []),
  ];
  if (stmts.length) await env.DB.batch(stmts);
  for (const l of go) {
    const left = l.start_ts - now, names = l.mates ? l.mates.split('\u001f') : [];
    if (hour(l)) { await notifyFrom(env, contacts, l.student_id, `<b>${esc(l.sname)}</b>: ${soonText(left)} урок, ${label(l.start_ts)}.${matesText(names)}`); continue; }
    const keys = [b('Буду', `ok:${l.id}`)];
    // A member of a pair cannot move the shared lesson alone, only say they cannot come.
    if (names.length) keys.push(b('Не зможу', `nz:${l.id}`));
    else if (left >= l.deadline_h * H) keys.push(b('Перенести', `mv:${l.id}`));
    await notifyFrom(env, contacts, l.student_id, `<b>${esc(l.sname)}</b>: нагадую про урок ${label(l.start_ts)}.${matesText(names)} Білий стежить. Будеш?`, kb([keys]), 'bilyi');
  }
}

/** Morning digests after 08:00 and evening wrap-ups after 20:30, for as many tutors as this run's messages allow.
 *  The order rotates daily, so the same tutors are not always the last ones on a busy morning. */
async function morningAndEvening(env: Env, now: number, budget: Budget) {
  const p = parts(now), dkey = dateKey(now), dg = p.h >= 8 ? 1 : 0, wr = p.h * 60 + p.mi >= WRAP_AT ? 1 : 0;
  if ((!dg && !wr) || budget.left <= 0) return;
  const rot = Math.floor(dayStart(now) / 86400000) % 997;
  const DG = "(? AND (t.last_digest IS NULL OR t.last_digest != ?))", WR = "(? AND NOT EXISTS (SELECT 1 FROM kv WHERE k = 'wrap:' || t.id AND v = ?))";
  const due = await all<Tutor & { dg: number; wr: number }>(env,
    `SELECT t.*, ${DG} dg, ${WR} wr FROM tutors t WHERE ${DG} OR ${WR} ORDER BY (t.id % 997 + ?) % 997, t.id LIMIT ?`,
    dg, dkey, wr, dkey, dg, dkey, wr, dkey, rot, budget.left);
  const pick: typeof due = [];
  for (const t of due) {
    const cost = (t.dg ? 1 : 0) + (t.wr ? 1 : 0);
    if (cost > budget.left) break;
    budget.left -= cost;
    pick.push(t);
  }
  const D = pick.filter((t) => t.dg), W = pick.filter((t) => t.wr);
  if (!D.length && !W.length) return;
  await env.DB.batch([
    ...(D.length ? [env.DB.prepare(`UPDATE tutors SET last_digest = ? WHERE id IN (${D.map((t) => t.id).join(',')})`).bind(dkey)] : []),
    ...W.map((t) => env.DB.prepare('INSERT OR REPLACE INTO kv(k, v) VALUES(?, ?)').bind(`wrap:${t.id}`, dkey)),
  ]);
  if (D.length) {
    const data = await digestData(env, D.map((t) => t.id), now);
    // A tutor who has not chosen «репетиторка» or «репетитор» gets the question under this digest, once (one query, only when needed).
    const open = D.filter((t) => t.form === null);
    const asked = open.length ? new Set((await all<{ k: string }>(env, `SELECT k FROM kv WHERE k IN (${open.map((t) => `'fq:${Number(t.id)}'`).join(',')})`)).map((r) => r.k)) : new Set<string>();
    const ask: number[] = [];
    for (const t of D) {
      const d = digestText(env, t, now, data);
      if (!d) continue;
      if (t.form === null && !asked.has(`fq:${t.id}`)) {
        ask.push(t.id);
        d.text += `\n\n${FORM_ASK}`;
        d.markup = { inline_keyboard: [...((d.markup as any)?.inline_keyboard ?? []), ...formKb('fm').inline_keyboard] };
      }
      await send(env, t.id, d.text, d.markup);
    }
    if (ask.length) await env.DB.batch(ask.map((id) => env.DB.prepare('INSERT OR IGNORE INTO kv(k, v) VALUES(?, ?)').bind(`fq:${id}`, String(now))));
  }
  if (W.length) {
    const rows = await wrapRows(env, W.map((t) => t.id), now);
    for (const t of W) { const w = wrapText(rows.filter((l) => l.tutor_id === t.id).slice(0, 30)); if (w) await send(env, t.id, w.text, w.markup); }
  }
}

const appButton = (env: Env, text: string) => (env.PUBLIC_URL ? { inline_keyboard: [[{ text, web_app: { url: `${env.PUBLIC_URL}/app/` } }]] } : undefined);

/** Students whose birthday is on the Kyiv day that contains `ts`. */
export const birthdaysOn = (list: Student[], ts: number) => { const p = parts(ts); return list.filter((s) => isBday(s.bday, p.y, p.m, p.d)); };

type DigestData = { ls: Lesson[]; moves: Move[]; kids: Student[]; linked: Set<number> };
/** Everything the digests of these tutors need, in four queries. */
async function digestData(env: Env, tutorIds: number[], now: number): Promise<DigestData> {
  const tids = tutorIds.map(Number).join(',');
  const ls = await all<Lesson>(env, `${LESSON} WHERE l.tutor_id IN (${tids}) AND l.status = 'planned' AND l.start_ts >= ? AND l.start_ts < ? ORDER BY l.start_ts, l.student_id`, now - MAX_DUR, dayStart(now, 1));
  const moves = await pendingMovesOf(env, tutorIds);
  const kids = await all<Student>(env, `SELECT * FROM students WHERE tutor_id IN (${tids}) AND active = 1 ORDER BY name`);
  const ids = [...new Set(ls.map((l) => l.student_id))];
  const linked = new Set(ids.length ? (await all<{ student_id: number }>(env, `SELECT DISTINCT student_id FROM contacts WHERE student_id IN (${ids.join(',')})`)).map((x) => x.student_id) : []);
  return { ls, moves, kids, linked };
}

/** The greeting by the Kyiv hour: the first digest of a tutor who joined in the afternoon is not a "good morning". */
const hello = (h: number) => (h < 12 ? 'Доброго ранку!' : h < 18 ? 'Добрий день!' : 'Добрий вечір!');

/** The morning message: today's lessons and what needs the tutor today. Null when there is nothing to say. */
function digestText(env: Env, t: Tutor, now: number, all_: DigestData): { text: string; markup?: unknown } | null {
  const own = all_.ls.filter((l) => l.tutor_id === t.id);
  const moves = all_.moves.filter((m) => m.tid === t.id);
  const ls = notOver(own, now).filter((l) => !l.absent);
  const fromKids = moves.filter((m) => m.by === 'student').length, fromMe = moves.length - fromKids;
  const kids = all_.kids.filter((s) => s.tutor_id === t.id), byId = new Map(kids.map((s) => [s.id, s]));
  // A pair with one account owes as a pair: the debt sits on the account holder.
  const accounts = [...new Set(ls.map((l) => { const s = byId.get(l.student_id); return s ? accountId(s) : l.student_id; }))];
  const debt = kids.filter((s) => accounts.includes(s.id) && s.balance < 0).map((s) => ({ ...s, name: s.pair && s.pair_mode === 'shared' ? `${s.name} і ${byId.get(s.pair)?.name ?? ''}` : s.name }));
  // Only a connected student can press «Буду», and only when the day-before reminder is on.
  const linked = t.remind_day ? all_.linked : new Set<number>();
  const unconfirmed = ls.filter((l) => !l.confirmed && linked.has(l.student_id));
  const cant = ls.filter((l) => l.cant);
  const need: string[] = [];
  if (fromKids) need.push(`Запити на перенос чекають твоєї відповіді: ${fromKids}.`);
  if (fromMe) need.push(`Твої пропозиції переносу чекають відповіді учня: ${fromMe}.`);
  if (cant.length) need.push(`Не зможуть на урок у парі: ${cant.map((l) => `${esc(l.sname)} ${hm(minutesOf(l.start_ts))}`).join(', ')}. Вирішити: кнопки в повідомленні про це або урок у «Тиждень».`);
  if (debt.length) need.push(`Борг і урок сьогодні: ${debt.map((s) => `${esc(s.name)} (${-s.balance} ур., ${-s.balance * s.price} грн)`).join(', ')}.`);
  if (unconfirmed.length) need.push(`Ще не підтвердили урок: ${unconfirmed.map((l) => `${esc(l.sname)} ${hm(minutesOf(l.start_ts))}`).join(', ')}.`);
  const party = [
    ...birthdaysOn(kids, now).map((s) => `Сьогодні день народження: ${esc(s.name)} 🎂`),
    ...birthdaysOn(kids, dayStart(now, 1) + 12 * H).map((s) => `Завтра день народження: ${esc(s.name)}`),
  ];
  if (!ls.length && !need.length && !party.length) return null;
  const today = collapse(notOver(own, now));
  const ids = (g: Group) => g.members.map((m) => m.id);
  const head = !ls.length ? 'Сьогодні уроків нема.' : !today.length ? 'Сьогодні уроків більше нема.' : `<b>Сьогодні уроків: ${today.length}</b>\n` + today.map((l) =>
    `${hm(minutesOf(l.start_ts))} ${esc(groupName(l))}${durMark(l, t)}${cantMark(l)}${l.extra ? ', разовий' : ''}${moves.some((m) => ids(l).includes(m.lesson_id)) ? ', просить перенести' : ''}${l.confirmed ? ' ✓' : ''}`).join('\n');
  return { text: `<b>${hello(parts(now).h)}</b>\n${head}${party.length ? `\n\n${party.join('\n')}` : ''}${need.length ? `\n\n<b>Потребує уваги</b>\n${need.join('\n')}` : ''}`, markup: appButton(env, 'Відкрити Дзвоник') };
}
/** The digest of one tutor right now (null when there is nothing to say). */
export async function digest(env: Env, t: Tutor, now: number) { return digestText(env, t, now, await digestData(env, [t.id], now)); }

const wrapRows = (env: Env, tutorIds: number[], now: number) =>
  all<Lesson>(env, `${LESSON} WHERE l.tutor_id IN (${tutorIds.map(Number).join(',')}) AND l.start_ts >= ? AND l.start_ts <= ? AND l.absent = 0
    AND l.status IN ('planned', 'done', 'noshow') ORDER BY l.tutor_id, l.start_ts, l.student_id`, dayStart(now, 0), now);

/** The evening check of the day: lessons that started today, each member with a button to fix it. Null on a day without lessons. */
function wrapText(ls: Lesson[]): { text: string; markup: unknown } | null {
  if (!ls.length) return null;
  const mark = (l: Lesson) => (l.status === 'noshow' ? ' (учня не було)' : '');
  const groups = collapse(ls);
  return {
    text: `<b>Сьогодні проведено ${plural(groups.length, ['урок', 'уроки', 'уроків'])}:</b>\n${groups.map((g) => `${hm(minutesOf(g.start_ts))} ${g.members.map((l) => `${esc(withIcon(l.sname, l.icon))}${mark(l)}`).join(' і ')}`).join('\n')}\n\nЯкщо якийсь урок не відбувся або учня не було, натисни на нього. Якщо все так, нічого робити не треба.`,
    markup: kb([...ls.map((l) => [b(`${hm(minutesOf(l.start_ts))} ${withIcon(l.sname, l.icon)}${mark(l)}`.slice(0, 60), `wx:${l.id}`)]), [b('Усе так', 'wok')]]),
  };
}
export async function wrapUp(env: Env, t: Tutor, now: number) { return wrapText((await wrapRows(env, [t.id], now)).slice(0, 30)); }

const STATUS: Record<string, string> = { done: 'проведено', noshow: 'учня не було', cancelled: 'не відбувся', planned: 'заплановано' };
const ymd = (ts: number) => { const p = parts(ts); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`; };

/** Two CSV files of the tutor's own data: students now, and lessons of the last 90 days. */
export async function exportCsv(env: Env, t: Tutor, now: number) {
  const st = await studentsOf(env, t.id), byId = new Map(st.map((s) => [s.id, s]));
  const reg = await all<{ student_id: number; weekday: number; time_min: number }>(env,
    'SELECT r.student_id, r.weekday, r.time_min FROM regular r JOIN students s ON s.id = r.student_id WHERE s.tutor_id = ? AND s.active = 1 ORDER BY r.weekday, r.time_min', t.id);
  const days = ['', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд'];
  const pairOf = (s: Student) => (s.pair && byId.get(s.pair) ? `${byId.get(s.pair)!.name}, ${MODE_TEXT[s.pair_mode ?? 'each'] ?? ''}` : '');
  const students = toCsv([
    ["Ім'я", 'Розклад', 'Ціна, грн', 'Тривалість, хв', 'Баланс, уроків', 'Помітка', 'Пара', 'День народження'],
    ...st.map((s) => [s.name, reg.filter((r) => r.student_id === s.id).map((r) => `${days[r.weekday]} ${hm(r.time_min)}`).join(', ') || FLEX, s.price, durOf(s, t), s.balance, s.note ?? '', pairOf(s), bdayText(s.bday)]),
  ]);
  const ls = await all<Lesson>(env, `${LESSON} WHERE l.tutor_id = ? AND l.start_ts >= ? AND l.start_ts <= ? ORDER BY l.start_ts, l.student_id`, t.id, dayStart(now, -90), now);
  const mate = (l: Lesson) => (l.pair ? ls.filter((x) => x.pair === l.pair && x.start_ts === l.start_ts && x.id !== l.id).map((x) => x.sname).join(', ') : '');
  const lessons = toCsv([
    ['Дата', 'Час', 'Учень', 'Тривалість, хв', 'Статус', 'У парі з'],
    ...ls.map((l) => [ymd(l.start_ts), hm(minutesOf(l.start_ts)), l.sname, l.dur, l.absent && l.status !== 'done' ? 'тебе не було' : (STATUS[l.status] ?? l.status), mate(l)]),
  ]);
  return { students, lessons, nStudents: st.length, nLessons: ls.length, date: ymd(now) };
}

// ---------- One-off lessons ----------

/** One extra lesson at `ts` for this student, or for both members of their pair when `both`. Checks the time is free.
 *  `how` = 'book': the lesson a student without a weekly time asked for, confirmed by the tutor. */
export async function addExtra(env: Env, t: Tutor, s: Student, ts: number, both: boolean, now: number, how: 'tutor' | 'book' = 'tutor'): Promise<Result> {
  const dur = durOf(s, t);
  const busy = await busyOf(env, t.id, ts - 4 * H, ts + 4 * H);
  if (busy.some((x) => overlaps(x.ts, x.dur, ts, dur))) return { ok: false, msg: `На ${label(ts)} уже зайнято. Обери інший час.` };
  const partner = both && s.pair ? await getStudent(env, s.pair) : null;
  const who = partner ? [s, partner].sort((x, y) => x.id - y.id) : [s];
  const key = partner ? pairKey(s) : null, near = ts - now < 24 * H ? 1 : 0;
  const ins = (sid: number, origin: number) => env.DB.prepare('INSERT OR IGNORE INTO lessons(tutor_id, student_id, origin_ts, start_ts, extra, r24, dur, pair) VALUES(?,?,?,?,1,?,?,?)').bind(t.id, sid, origin, ts, near, dur, key).run();
  const made: number[] = [];
  for (const x of who) {
    // The same student may already have a cancelled or moved lesson that started at this very minute.
    let r = await ins(x.id, ts);
    if (!r.meta.changes) r = await ins(x.id, ts + 1000);
    if (!r.meta.changes) {
      if (made.length) await run(env, `DELETE FROM lessons WHERE id IN (${made.join(',')})`);
      return { ok: false, msg: 'Не вдалося додати цей урок. Спробуй інший час.' };
    }
    made.push(r.meta.last_row_id);
  }
  if (how !== 'tutor') {
    const f = formOf(t);
    await notifyStudent(env, s.id, `<b>${esc(s.name)}</b>: записав тебе на разовий урок <b>${label(ts)}</b>, ${pick(f, 'репетитор підтвердив', 'репетиторка підтвердила', 'урок підтверджено')}. Нагадаю за день і за годину. Перенести чи скасувати можна, як і будь-який урок.`);
    return { ok: true, ts, msg: `Записав: ${esc(s.name)}, <b>${label(ts)}</b>. Це разовий урок: нагадування, «Буду», перенос і оплата як завжди.` };
  }
  for (const x of who) await notifyStudent(env, x.id, `<b>${esc(x.name)}</b>: разовий урок <b>${label(ts)}</b>.${withMates({ student_id: x.id }, who.map((y) => ({ student_id: y.id, sname: y.name })))}`);
  return { ok: true, ts, msg: `Додав разовий урок: ${esc(who.map((x) => x.name).join(' і '))}, <b>${label(ts)}</b>. Постійний розклад не змінився.` };
}

// ---------- Free window offers ----------

export type Offer = { id: number; tutor_id: number; ts: number; gap: number; status: string; sid: number | null; kind: string | null; dur: number | null; move_id: number | null };
/** "ср 16.12 о 17:00" */
export const whenAt = (ts: number) => `${label(ts).slice(0, 8)} о ${hm(minutesOf(ts))}`;

/** Free minutes from `ts` until the next taken time or the end of that day's working hours. 0 when `ts` itself is not free. */
export async function gapAt(env: Env, t: Tutor, ts: number, now: number): Promise<number> {
  if (ts <= now) return 0;
  const ds = dayStart(ts), h = hoursOfTutor(t)[parts(ds).wd], min = minutesOf(ts);
  if (!h || min < h[0] || min >= h[1]) return 0;
  const busy = await busyOf(env, t.id, ds, dayStart(ds, 1));
  if (busy.some((x) => x.ts <= ts && ts < x.ts + x.dur * 60000)) return 0;
  const end = Math.min(atDay(ds, h[1]), ...busy.filter((x) => x.ts > ts).map((x) => x.ts));
  return Math.round((end - ts) / 60000);
}

export const openOffers = (env: Env, tutorId: number, now: number) =>
  all<Offer & { sname: string | null }>(env, `SELECT o.*, s.name sname FROM offers o LEFT JOIN students s ON s.id = o.sid WHERE o.tutor_id = ? AND o.status IN ('open', 'claimed') AND o.ts > ? ORDER BY o.ts`, tutorId, now);

/** Sends the window to connected families whose lesson fits into it: all of them, or only `sids`. */
export async function offerWindow(env: Env, t: Tutor, ts: number, sids: number[] | null, now: number): Promise<Result & { id?: number }> {
  const gap = await gapAt(env, t, ts, now);
  if (gap < 30) return { ok: false, msg: 'Цей час уже зайнятий, минув або поза робочими годинами.' };
  const list = (await studentsOf(env, t.id)).filter((s) => !sids || sids.includes(s.id));
  const contacts = await contactsOf(env, list.map((s) => s.id));
  const fit = list.filter((s) => contacts.has(s.id) && durOf(s, t) <= gap);
  if (!fit.length) return { ok: false, msg: `Нікому надіслати: ${sids ? 'обрані учні' : 'учні'} не підключені до бота або їхній урок довший за вікно (${gap} хв).` };
  await run(env, "UPDATE offers SET status = 'closed' WHERE tutor_id = ? AND ts = ? AND status = 'open'", t.id, ts);
  const id = (await run(env, 'INSERT INTO offers(tutor_id, ts, gap, created) VALUES(?,?,?,?)', t.id, ts, gap, now)).meta.last_row_id;
  for (const s of fit) {
    const keys: Btn[][] = [[b('Беру додатковий', `wb:${id}:${s.id}`)]];
    if (!s.pair) keys.push([b('Перенести мій урок сюди', `wm:${id}:${s.id}`)]);
    await notifyFrom(env, contacts, s.id, `<b>${esc(s.name)}</b>: звільнилось місце: <b>${whenAt(ts)}</b>. Хочеш додатковий урок або перенести свій?`, kb(keys));
  }
  return { ok: true, id, msg: `Надіслав вікно ${whenAt(ts)} (${gap} хв): ${esc(fit.map((s) => s.name).join(', '))}. Хто перший натисне, того й вікно, а ти підтвердиш одним натиском.`, markup: kb([[b('Забрати вікно', `wc:${id}`)]]) };
}

/** A family taps the window. The first valid tap wins; the tutor still says yes. */
export async function claimOffer(env: Env, offerId: number, sid: number, kind: 'extra' | 'move', actor: number, now: number): Promise<Result> {
  const s = await getStudent(env, sid);
  if (!s || !(await isContact(env, actor, sid))) return { ok: false, msg: 'Це не твоє вікно.' };
  const o = await one<Offer>(env, 'SELECT * FROM offers WHERE id = ? AND tutor_id = ?', offerId, s.tutor_id);
  if (!o || o.ts <= now) return { ok: false, msg: 'Це вікно вже неактуальне.' };
  if (o.status !== 'open') return { ok: false, msg: 'Вже зайнято: це вікно взяв хтось інший.' };
  const t = (await getTutor(env, s.tutor_id))!;
  let lesson: Lesson | null = null, dur = durOf(s, t);
  if (kind === 'move') {
    if (s.pair) return { ok: false, msg: 'Урок у парі сам не переносиш. Можеш узяти вікно як додатковий урок.' };
    lesson = (await lessonsOfStudent(env, sid, now)).find((l) => !l.pair && l.start_ts !== o.ts && (l.absent || l.start_ts - now >= t.deadline_h * H)) ?? null;
    if (!lesson) return { ok: false, msg: `Нема уроку, який можна сюди перенести (до найближчого менше ніж ${t.deadline_h} год або уроків нема). Можеш узяти вікно як додатковий.` };
    dur = lesson.dur;
  }
  if (dur > o.gap) return { ok: false, msg: `Твій урок триває ${dur} хв, а вікно лише ${o.gap} хв.` };
  // Re-checked at the moment of the tap: something may have taken the time since the offer went out.
  const busy = await busyOf(env, t.id, o.ts - 4 * H, o.ts + 4 * H, lesson);
  if (busy.some((x) => overlaps(x.ts, x.dur, o.ts, dur))) return { ok: false, msg: 'Вже зайнято: цей час уже не вільний.' };
  const upd = await run(env, "UPDATE offers SET status = 'claimed', sid = ?, kind = ?, dur = ? WHERE id = ? AND status = 'open' AND ts > ?", sid, kind, dur, o.id, now);
  if (!upd.meta.changes) return { ok: false, msg: 'Вже зайнято: це вікно взяв хтось інший.' };
  if (kind === 'extra') {
    await sendCat(env, t.id, 'kytsia', `<b>${esc(s.name)}</b> бере вікно <b>${whenAt(o.ts)}</b> як додатковий урок (${dur} хв). Підтвердити?`, kb([[b('Так', `wy:${o.id}`), b('Ні', `wn:${o.id}`)]]));
    return { ok: true, msg: `Вікно твоє! Урок ${whenAt(o.ts)} з'явиться, щойно ${formOf(t) ? `${T(formOf(t)).nom} підтвердить` : 'його підтвердять'}.` };
  }
  await run(env, "UPDATE moves SET status = 'declined' WHERE lesson_id = ? AND status = 'pending'", lesson!.id);
  const mv = await run(env, 'INSERT INTO moves(lesson_id, new_ts, by, created) VALUES(?,?,?,?)', lesson!.id, o.ts, 'student', now);
  await run(env, 'UPDATE offers SET move_id = ? WHERE id = ?', mv.meta.last_row_id, o.id);
  await sendCat(env, t.id, 'kytsia', `<b>${esc(s.name)}</b> хоче перенести урок із ${label(lesson!.start_ts)} у вікно <b>${label(o.ts)}</b>. Киця чекає на твою відповідь.`, kb([[b('Так', `ma:${mv.meta.last_row_id}`), b('Ні', `md:${mv.meta.last_row_id}`)]]));
  return { ok: true, msg: `Вікно твоє! ${formOf(t) ? `Поки ${T(formOf(t)).nom} не підтвердить` : 'Поки перенос не підтверджено'}, урок лишається ${label(lesson!.start_ts)}.` };
}

/** The tutor answers a claim for an extra lesson. A «ні» opens the window again for the others. */
export async function confirmOffer(env: Env, offerId: number, yes: boolean, tutorId: number, now: number): Promise<Result> {
  const o = await one<Offer>(env, 'SELECT * FROM offers WHERE id = ? AND tutor_id = ?', offerId, tutorId);
  if (!o || o.status !== 'claimed' || (o.kind !== 'extra' && o.kind !== 'book') || !o.sid) return { ok: false, msg: 'Цей запит уже закрито.' };
  const s = await getStudent(env, o.sid), t = (await getTutor(env, tutorId))!;
  if (o.kind === 'book') return answerBooking(env, o, s, t, yes, now);
  if (!yes || !s || o.ts <= now) {
    await run(env, "UPDATE offers SET status = CASE WHEN ts > ? THEN 'open' ELSE 'closed' END, sid = NULL, kind = NULL, dur = NULL WHERE id = ? AND status = 'claimed'", now, o.id);
    if (s) await notifyStudent(env, s.id, `<b>${esc(s.name)}</b>: ${pick(formOf(t), 'репетитор не підтвердив разовий урок', 'репетиторка не підтвердила разовий урок', 'разовий урок не підтверджено:')} ${whenAt(o.ts)}.`);
    return { ok: true, msg: o.ts <= now ? 'Цей час уже минув.' : 'Відхилив. Вікно знову вільне для інших.' };
  }
  const upd = await run(env, "UPDATE offers SET status = 'taken' WHERE id = ? AND status = 'claimed'", o.id);
  if (!upd.meta.changes) return { ok: false, msg: 'Цей запит уже закрито.' };
  const r = await addExtra(env, t, s, o.ts, false, now);
  if (!r.ok) await run(env, "UPDATE offers SET status = 'closed' WHERE id = ?", o.id);
  return r;
}

/** The tutor takes a window back before anyone took it. */
export async function withdrawOffer(env: Env, offerId: number, tutorId: number): Promise<Result> {
  const upd = await run(env, "UPDATE offers SET status = 'closed' WHERE id = ? AND tutor_id = ? AND status = 'open'", offerId, tutorId);
  if (upd.meta.changes) return { ok: true, msg: 'Вікно забрав. Хто натисне тепер, побачить, що воно неактуальне.' };
  const o = await one<Offer>(env, 'SELECT * FROM offers WHERE id = ? AND tutor_id = ?', offerId, tutorId);
  return { ok: false, msg: o?.status === 'claimed' ? 'Вікно вже взяли. Підтвердь або відхили запит.' : 'Це вікно вже закрито.' };
}

// ---------- Students without a weekly time: they book a lesson themselves ----------
// A booking request is a row in `offers` with kind 'book' and status 'claimed': the hour is held (busyOf counts it) until the tutor
// answers with «Так» or «Ні» (the same wy:/wn: buttons as a window claim). «Так» makes it a one-off lesson (extra = 1), so reminders,
// «Буду», moves, cancelling and charging work as for any lesson. Status 'taken' after a yes, 'closed' after a no, a cancel or expiry.

/** Booking requests one student may have waiting at once. */
export const BOOK_MAX = 3;
/** «Мене не буде» for a day, remembered in kv as 'away:<tutor>:<minute of the day start>', and open booking requests of that day closed. */
async function markAway(env: Env, t: Tutor, ds: number, now: number): Promise<number> {
  await run(env, 'INSERT OR REPLACE INTO kv(k, v) VALUES(?, ?)', `away:${t.id}:${ds / 60000}`, String(ds));
  const gone = await all<{ sid: number; ts: number }>(env, "UPDATE offers SET status = 'closed' WHERE tutor_id = ? AND kind = 'book' AND status = 'claimed' AND ts >= ? AND ts < ? AND ts > ? RETURNING sid, ts",
    t.id, ds, dayStart(ds, 1), now);
  if (!gone.length) return 0;
  const contacts = await contactsOf(env, gone.map((g) => g.sid));
  const names = await all<{ id: number; name: string }>(env, `SELECT id, name FROM students WHERE id IN (${[...new Set(gone.map((g) => g.sid))].join(',')})`);
  for (const g of gone)
    await notifyFrom(env, contacts, g.sid, `<b>${esc(names.find((n) => n.id === g.sid)?.name ?? '')}</b>: ${formOf(t) ? `${T(formOf(t)).gen} не буде ${label(g.ts).slice(0, 8)}` : `${label(g.ts).slice(0, 8)} уроків не буде`}, тому запит на урок ${label(g.ts)} закрито. Обери інший час.`, bookKb(g.sid));
  return gone.length;
}
/** Kyiv day starts the tutor will be away: days said with «мене не буде» and days that have lessons marked so. One query. */
export async function awayDays(env: Env, tutorId: number, now: number): Promise<Set<number>> {
  const rows = await all<{ ts: number }>(env, `SELECT CAST(v AS INTEGER) ts FROM kv WHERE k >= ? AND k < ?
    UNION ALL SELECT start_ts ts FROM lessons WHERE tutor_id = ? AND status = 'planned' AND absent = 1 AND start_ts > ?`, `away:${tutorId}:`, `away:${tutorId};`, tutorId, now);
  return new Set(rows.map((r) => dayStart(r.ts, 0)));
}

/** The button under every message that invites a student to book. */
export const bookKb = (sid: number) => kb([[b('Обрати час уроку', `bk:${sid}`)]]);

/** Free start times a student without a weekly time may book: the tutor's free hours for this lesson length (lessons, pending moves,
 *  held windows and bookings, per-weekday hours, days off and days away all counted), not earlier than deadline_h hours from now and
 *  inside the 14-day horizon. Two queries. */
export async function bookSlots(env: Env, t: Tutor, dur: number, now: number): Promise<number[]> {
  const busy = await busyOf(env, t.id, dayStart(now, 0), dayStart(now, 14));
  const away = await awayDays(env, t.id, now), lead = now + t.deadline_h * H;
  return freeFrom(t, now, busy, 14, null, 0, dur).filter((ts) => ts >= lead && !away.has(dayStart(ts, 0)));
}

/** Can this student book at all? Only a student without a weekly time and outside a pair. */
export async function bookCheck(env: Env, s: Student): Promise<{ ok: boolean; msg: string; t?: Tutor }> {
  const t = await getTutor(env, s.tutor_id), f = formOf(t);
  if (s.pair) return { ok: false, msg: f ? `Урок у парі призначає ${T(f).nom}. Напиши ${pick(f, 'йому', 'їй', '')} сюди, я передам.` : 'Урок у парі призначають окремо. Напиши сюди, я передам.' };
  if ((await regularOf(env, s.id)).length) return { ok: false, msg: `У тебе постійний розклад, тож урок самостійно не обираєш. Щоб перенести урок, натисни «Перенести». ${f ? `Додатковий урок узгодь із ${T(f).ins}.` : 'Додатковий урок узгодь окремо: напиши сюди, я передам.'}` };
  return t ? { ok: true, msg: '', t } : { ok: false, msg: 'Розклад не знайшов.' };
}
/** The rule a student reads before picking. */
export const bookRule = (t: Tutor) => `Обрати урок можна щонайменше за ${t.deadline_h} год до початку і не далі ніж на 14 днів уперед. Урок з'явиться, ${formOf(t) ? `коли ${T(formOf(t)).nom} підтвердить` : 'після підтвердження'}.`;

/** Waiting booking requests of a student. */
export const bookingsOf = (env: Env, sid: number, now: number) =>
  all<{ id: number; ts: number; dur: number }>(env, "SELECT id, ts, dur FROM offers WHERE sid = ? AND kind = 'book' AND status = 'claimed' AND ts > ? ORDER BY ts", sid, now);

/** A student (or a parent) asks for a lesson at `ts`. The hour is held at once until the tutor confirms. Two students asking for the same hour: the second one is refused, even when both tap at the same moment,
 *  because the insert itself checks that nothing overlaps. A double tap answers «already sent». */
export async function requestBooking(env: Env, sid: number, ts: number, actor: number, now: number): Promise<Result> {
  const s = await getStudent(env, sid);
  if (!s || !(await isContact(env, actor, sid))) return { ok: false, msg: 'Це не твій учень.' };
  const chk = await bookCheck(env, s);
  if (!chk.ok) return chk;
  const t = chk.t!, dur = durOf(s, t);
  // The same request again (a double tap) is not a new one.
  const mine = () => one<{ id: number }>(env, `SELECT id FROM offers WHERE sid = ? AND kind = 'book' AND ts = ? AND (status = 'claimed'
    OR (status = 'taken' AND EXISTS (SELECT 1 FROM lessons l WHERE l.student_id = offers.sid AND l.start_ts = offers.ts AND l.status = 'planned')))`, sid, ts);
  if (await mine()) return { ok: true, msg: `Запит на ${label(ts)} уже надіслано.` };
  if (!Number.isInteger(ts) || ts <= now) return { ok: false, msg: 'Цей час уже минув. Обери інший.' };
  if (ts < now + t.deadline_h * H) return { ok: false, msg: `Урок можна обрати щонайменше за ${t.deadline_h} год до початку. Обери пізніший час.` };
  if (ts >= dayStart(now, 14)) return { ok: false, msg: 'Записатись можна лише на найближчі 14 днів.' };
  const waiting = await bookingsOf(env, sid, now);
  if (waiting.length >= BOOK_MAX) return { ok: false, msg: `У тебе вже ${BOOK_MAX} запити чекають на відповідь${formOf(t) ? ` ${T(formOf(t)).gen}` : ''}. Дочекайся відповіді або скасуй один із них.` };
  if (!(await bookSlots(env, t, dur, now)).includes(ts)) return { ok: false, msg: 'Цей час уже зайнятий: хтось записався раніше або він більше не вільний. Обери інший.' };
  const end = ts + dur * 60000;
  // One statement: nothing overlaps, and the student has fewer than BOOK_MAX waiting. A second request for the same hour fails here.
  const ins = await run(env, `INSERT INTO offers(tutor_id, ts, gap, status, sid, kind, dur, created) SELECT ?, ?, ?, 'claimed', ?, 'book', ?, ?
    WHERE NOT EXISTS (SELECT 1 FROM offers o WHERE o.tutor_id = ? AND o.status = 'claimed' AND o.kind IN ('extra', 'book') AND o.ts < ? AND o.ts + o.dur * 60000 > ?)
      AND NOT EXISTS (SELECT 1 FROM lessons l JOIN students s2 ON s2.id = l.student_id JOIN tutors t2 ON t2.id = l.tutor_id
        WHERE l.tutor_id = ? AND l.status = 'planned' AND l.start_ts < ? AND l.start_ts + COALESCE(l.dur, s2.dur, t2.dur) * 60000 > ?)
      AND (SELECT COUNT(*) FROM offers WHERE sid = ? AND kind = 'book' AND status = 'claimed' AND ts > ?) < ?`,
  t.id, ts, dur, sid, dur, now, t.id, end, ts, t.id, end, ts, sid, now, BOOK_MAX);
  if (!ins.meta.changes) {
    if (await mine()) return { ok: true, msg: `Запит на ${label(ts)} уже надіслано.` };
    return { ok: false, msg: 'Цей час щойно зайняли. Обери інший.' };
  }
  const id = ins.meta.last_row_id;
  await sendCat(env, t.id, 'kytsia', `<b>${esc(s.name)}</b> хоче урок <b>${whenAt(ts)}</b> (${dur} хв). Учень без постійного часу, обрав сам. Записати?`, kb([[b('Так', `wy:${id}`), b('Ні', `wn:${id}`)]]));
  return { ok: true, msg: `Запит на урок <b>${label(ts)}</b> надіслано. Тримаю цей час за тобою, ${formOf(t) ? `поки ${T(formOf(t)).nom} не відповість. Напишу, щойно ${pick(formOf(t), 'він', 'вона', '')} підтвердить` : 'поки не буде відповіді. Напишу, щойно урок підтвердять'}.` };
}

/** «Так» or «Ні» on a booking request. A yes makes it a one-off lesson; a no frees the hour. Once only. */
async function answerBooking(env: Env, o: Offer, s: Student | null, t: Tutor, yes: boolean, now: number): Promise<Result> {
  if (!yes || !s || o.ts <= now) {
    const upd = await run(env, "UPDATE offers SET status = 'closed' WHERE id = ? AND status = 'claimed'", o.id);
    if (!upd.meta.changes) return { ok: false, msg: 'Цей запит уже закрито.' };
    if (s) await notifyStudent(env, s.id, `<b>${esc(s.name)}</b>: ${pick(formOf(t), 'репетитор не підтвердив урок', 'репетиторка не підтвердила урок', 'урок не підтверджено:')} ${label(o.ts)}. Обери, будь ласка, інший час.`, bookKb(s.id));
    return { ok: true, msg: o.ts <= now ? 'Цей час уже минув, запит закрито.' : `Відхилив. Час звільнився, ${esc(s?.name ?? 'учень')} обере інший.` };
  }
  const upd = await run(env, "UPDATE offers SET status = 'taken' WHERE id = ? AND status = 'claimed'", o.id);
  if (!upd.meta.changes) return { ok: false, msg: 'Цей запит уже закрито.' };
  const r = await addExtra(env, t, s, o.ts, false, now, 'book');
  if (!r.ok) {
    await run(env, "UPDATE offers SET status = 'closed' WHERE id = ?", o.id);
    await notifyStudent(env, s.id, `<b>${esc(s.name)}</b>: урок ${label(o.ts)} не вдалося записати, цей час уже зайнятий. Обери інший.`, bookKb(s.id));
  }
  return r;
}

/** The student takes back a waiting request. */
export async function cancelBooking(env: Env, offerId: number, actor: number, now: number): Promise<Result> {
  const o = await one<Offer>(env, "SELECT * FROM offers WHERE id = ? AND kind = 'book'", offerId);
  if (!o || !o.sid || !(await isContact(env, actor, o.sid))) return { ok: false, msg: 'Це не твій запит.' };
  const upd = await run(env, "UPDATE offers SET status = 'closed' WHERE id = ? AND status = 'claimed' AND ts > ?", o.id, now);
  if (!upd.meta.changes) return { ok: false, msg: 'Цей запит уже закрито.' };
  const s = await getStudent(env, o.sid);
  await send(env, o.tutor_id, `<b>${esc(s?.name ?? '')}</b> скасував запит на урок ${label(o.ts)}. Час знову вільний.`);
  return { ok: true, msg: `Запит на ${label(o.ts)} скасовано.` };
}

/** Booking requests nobody answered before their hour are closed, and the family is told. */
async function expireBookings(env: Env, now: number, budget: Budget) {
  const gone = await all<{ sid: number; ts: number }>(env, "UPDATE offers SET status = 'closed' WHERE kind = 'book' AND status = 'claimed' AND ts < ? RETURNING sid, ts", now);
  if (!gone.length) return;
  const contacts = await contactsOf(env, gone.map((g) => g.sid));
  const names = await all<{ id: number; name: string }>(env, `SELECT id, name FROM students WHERE id IN (${[...new Set(gone.map((g) => g.sid))].join(',')})`);
  for (const g of gone) {
    if (budget.left < (contacts.get(g.sid)?.length ?? 0)) continue;
    budget.left -= await notifyFrom(env, contacts, g.sid, `<b>${esc(names.find((n) => n.id === g.sid)?.name ?? '')}</b>: запит на урок ${label(g.ts)} закрито: відповіді не було вчасно. Обери інший час.`, bookKb(g.sid));
  }
}
