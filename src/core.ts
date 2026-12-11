// Everything that reads or changes the schedule. The chat and the Mini App both call these.
import { Busy, freeSlots, Hours, hoursOf, overlaps, plural, toCsv } from './logic';
import { atDay, dateKey, dayStart, hm, label, minutesOf, parts } from './time';
import { b, Cat, Env, esc, kb, send, sendCat } from './tg';

export type Tutor = { id: number; name: string; work_start: number; work_end: number; dur: number; deadline_h: number; remind_day: number; last_digest: string | null; hours: string | null };
/** `dur` is the student's own lesson length; null means the tutor's default. */
export type Student = { id: number; tutor_id: number; name: string; price: number; code: string; balance: number; note: string | null; dur: number | null; icon: string | null };
/** `dur` is the real length of this lesson in minutes, `icon` the student's icon. */
export type Lesson = { id: number; tutor_id: number; student_id: number; origin_ts: number; start_ts: number; status: string; sname: string; price: number; r24: number; r1: number; confirmed: number; absent: number; extra: number; dur: number; icon: string };
export type Result = { ok: boolean; msg: string; moveId?: number };
const H = 3600000;

const all = async <T>(env: Env, sql: string, ...a: unknown[]) => (await env.DB.prepare(sql).bind(...a).all<T>()).results;
const one = <T>(env: Env, sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a).first<T>();
const run = (env: Env, sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a).run();
// Old rows may have no length yet: they fall back to the student's, then the tutor's.
const LDUR = 'COALESCE(l.dur, s.dur, t.dur)';
const LESSON = `SELECT l.id, l.tutor_id, l.student_id, l.origin_ts, l.start_ts, l.status, l.r24, l.r1, l.confirmed, l.absent, l.extra,
  ${LDUR} dur, s.name sname, s.price, COALESCE(s.icon, '') icon
  FROM lessons l JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id`;
const MAX_DUR = 120 * 60000;

/** The lesson length of a student: their own or the tutor's default. */
export const durOf = (s: { dur: number | null }, t: { dur: number }) => s.dur ?? t.dur;
export const hoursOfTutor = (t: Tutor): Hours => hoursOf(t.hours, t.work_start, t.work_end);
/** "🐱 Марк" or just "Марк". */
export const withIcon = (name: string, icon?: string | null) => (icon ? `${icon} ${name}` : name);
/** Lessons that have not ended yet. */
export const notOver = (ls: Lesson[], now: number) => ls.filter((l) => l.start_ts + l.dur * 60000 > now);

export const getTutor = (env: Env, id: number) => one<Tutor>(env, 'SELECT * FROM tutors WHERE id = ?', id);
export const studentsOf = (env: Env, tutorId: number) => all<Student>(env, 'SELECT * FROM students WHERE tutor_id = ? AND active = 1 ORDER BY name', tutorId);
export const getStudent = (env: Env, id: number) => one<Student>(env, 'SELECT * FROM students WHERE id = ? AND active = 1', id);
export const studentsOfContact = (env: Env, tgId: number) =>
  all<Student>(env, 'SELECT s.* FROM students s JOIN contacts c ON c.student_id = s.id WHERE c.tg_id = ? AND s.active = 1', tgId);
export const getLesson = (env: Env, id: number) => one<Lesson>(env, `${LESSON} WHERE l.id = ?`, id);
export const regularOf = (env: Env, studentId: number) =>
  all<{ weekday: number; time_min: number }>(env, 'SELECT weekday, time_min FROM regular WHERE student_id = ? ORDER BY weekday', studentId);
export const lessonsOfTutor = (env: Env, tutorId: number, from: number, to: number) =>
  all<Lesson>(env, `${LESSON} WHERE l.tutor_id = ? AND l.status = 'planned' AND l.start_ts >= ? AND l.start_ts < ? ORDER BY l.start_ts`, tutorId, from, to);
export const lessonsOfStudent = (env: Env, studentId: number, now: number) =>
  all<Lesson>(env, `${LESSON} WHERE l.student_id = ? AND l.status = 'planned' AND l.start_ts > ? ORDER BY l.start_ts LIMIT 8`, studentId, now);
export const pendingMoves = (env: Env, tutorId: number) =>
  all<{ id: number; lesson_id: number; new_ts: number; by: string; sname: string; icon: string; start_ts: number; student_id: number; dur: number }>(env,
    `SELECT m.id, m.lesson_id, m.new_ts, m.by, s.name sname, COALESCE(s.icon, '') icon, l.start_ts, l.student_id, ${LDUR} dur
     FROM moves m JOIN lessons l ON l.id = m.lesson_id JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id
     WHERE l.tutor_id = ? AND m.status = 'pending' AND l.status = 'planned'`, tutorId);
export const isContact = async (env: Env, tgId: number, studentId: number) =>
  !!(await one(env, 'SELECT 1 x FROM contacts WHERE tg_id = ? AND student_id = ?', tgId, studentId));

export async function notifyStudent(env: Env, studentId: number, text: string, markup?: unknown, cat?: Cat) {
  const ids = await all<{ tg_id: number }>(env, 'SELECT tg_id FROM contacts WHERE student_id = ?', studentId);
  for (const c of ids) await (cat ? sendCat(env, c.tg_id, cat, text, markup) : send(env, c.tg_id, text, markup));
  return ids.length;
}

export async function schedText(env: Env, studentId: number) {
  const r = await regularOf(env, studentId);
  const days = ['', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд'];
  return r.map((x) => `${days[x.weekday]} ${hm(x.time_min)}`).join(', ');
}

/** Creates the concrete lessons of the next 14 days from the weekly schedule. Safe to repeat. */
export async function materialize(env: Env, now: number, tutorId?: number) {
  const rows = await all<{ student_id: number; tutor_id: number; weekday: number; time_min: number; dur: number }>(env,
    `SELECT r.student_id, s.tutor_id, r.weekday, r.time_min, COALESCE(s.dur, t.dur) dur FROM regular r JOIN students s ON s.id = r.student_id JOIN tutors t ON t.id = s.tutor_id
     WHERE s.active = 1 ${tutorId ? 'AND s.tutor_id = ?' : ''}`, ...(tutorId ? [tutorId] : []));
  const stmts: D1PreparedStatement[] = [];
  for (let n = 0; n < 14; n++) {
    const ds = dayStart(now, n), wd = parts(ds).wd;
    for (const r of rows) {
      const ts = atDay(ds, r.time_min);
      if (r.weekday === wd && ts > now)
        stmts.push(env.DB.prepare('INSERT OR IGNORE INTO lessons(tutor_id, student_id, origin_ts, start_ts, dur) VALUES(?,?,?,?,?)').bind(r.tutor_id, r.student_id, ts, ts, r.dur));
    }
  }
  if (stmts.length) await env.DB.batch(stmts);
}

/** Planned lessons plus hours already offered to someone, each with its real length. Nobody else can take these. */
export async function busyOf(env: Env, tutorId: number, from: number, to: number, exceptLesson = 0): Promise<Busy[]> {
  const l = await all<Busy>(env, `SELECT l.start_ts ts, ${LDUR} dur FROM lessons l JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id
    WHERE l.tutor_id = ? AND l.status = 'planned' AND l.id != ? AND l.start_ts >= ? AND l.start_ts < ?`, tutorId, exceptLesson, from - MAX_DUR, to);
  const m = await all<Busy>(env, `SELECT m.new_ts ts, ${LDUR} dur FROM moves m JOIN lessons l ON l.id = m.lesson_id JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id
    WHERE l.tutor_id = ? AND m.status = 'pending' AND l.status = 'planned' AND m.lesson_id != ?`, tutorId, exceptLesson);
  return [...l, ...m];
}

/** Free start times for a lesson of `dur` minutes (the tutor's default if not given), inside each weekday's working hours. */
export async function freeFor(env: Env, t: Tutor, now: number, days = 7, exceptLesson = 0, skipDay = 0, dur = t.dur): Promise<number[]> {
  const from = dayStart(now, 0), to = dayStart(now, days);
  const busy = await busyOf(env, t.id, from, to, exceptLesson);
  const hours = hoursOfTutor(t);
  const out: number[] = [];
  for (let n = 0; n < days; n++) {
    const ds = dayStart(now, n), h = hours[parts(ds).wd];
    if (ds === skipDay || !h) continue;
    out.push(...freeSlots({ dayStart: ds, workStart: h[0], workEnd: h[1], dur, busy, now, step: dur >= 60 ? 60 : 30 }));
  }
  return out;
}

/** Planned lessons of a tutor with their lengths, except one. Used to re-check a move at the moment it is accepted. */
const takenBy = (env: Env, tutorId: number, exceptLesson: number) =>
  all<Busy>(env, `SELECT l.start_ts ts, ${LDUR} dur FROM lessons l JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id
    WHERE l.tutor_id = ? AND l.status = 'planned' AND l.id != ?`, tutorId, exceptLesson);

/** Step one of picking a new time: the days that still have free hours. */
export function dayButtons(lessonId: number, slots: number[]) {
  const days: number[] = [];
  for (const ts of slots) { const d = dayStart(ts); if (!days.includes(d)) days.push(d); }
  const rows: ReturnType<typeof b>[][] = [];
  days.slice(0, 10).forEach((d, i) => {
    if (i % 2 === 0) rows.push([]);
    rows[rows.length - 1].push(b(label(d).slice(0, 8), `dd:${lessonId}:${d / 60000}`));
  });
  return kb(rows);
}

/** Step two: the free hours of one day. */
export function slotButtons(lessonId: number, slots: number[]) {
  const rows: ReturnType<typeof b>[][] = [];
  slots.slice(0, 24).forEach((ts, i) => {
    if (i % 3 === 0) rows.push([]);
    rows[rows.length - 1].push(b(hm(minutesOf(ts)), `ms:${lessonId}:${ts / 60000}`));
  });
  return kb(rows);
}

/** The tutor will be away on the day that starts at `ds`: nobody is charged, everyone gets to pick another time. */
export async function markAbsent(env: Env, t: Tutor, ds: number, now: number): Promise<string> {
  const ls = await lessonsOfTutor(env, t.id, Math.max(ds, now), dayStart(ds, 1));
  if (!ls.length) return 'На цей день уроків уже нема.';
  await run(env, `UPDATE lessons SET absent = 1 WHERE tutor_id = ? AND id IN (${ls.map((l) => l.id).join(',')})`, t.id);
  const reached: string[] = [], missed: string[] = [];
  for (const l of ls) {
    const free = await freeFor(env, t, now, 10, l.id, ds, l.dur);
    const n = await notifyStudent(env, l.student_id,
      `<b>${esc(l.sname)}</b>: репетитора не буде ${label(l.start_ts)}. Цей урок не відбудеться і в оплату не рахується. Обери інший день:`, dayButtons(l.id, free));
    (n ? reached : missed).push(esc(l.sname));
  }
  return [
    'Ці уроки не відбудуться і в оплату не підуть.',
    reached.length ? `Написав: ${reached.join(', ')}. Кожен обере новий час, а ти підтвердиш.` : '',
    missed.length ? `Не підключені до бота, попередь сам: ${missed.join(', ')}.` : '',
  ].filter(Boolean).join('\n');
}

/** Charged lessons of the last three days: held ones and those the student skipped. */
export const recentDone = (env: Env, tutorId: number, now: number) =>
  all<Lesson>(env, `${LESSON} WHERE l.tutor_id = ? AND l.status IN ('done', 'noshow') AND l.start_ts > ? ORDER BY l.start_ts DESC LIMIT 12`, tutorId, now - 72 * H);

/** Lessons that already started but are not counted yet (the cron counts them after they end). */
export const startedPlanned = async (env: Env, tutorId: number, now: number) =>
  (await all<Lesson>(env, `${LESSON} WHERE l.tutor_id = ? AND l.status = 'planned' AND l.absent = 0 AND l.start_ts <= ? AND l.start_ts > ? ORDER BY l.start_ts DESC`, tutorId, now, now - 3 * H));

/** A lesson did not happen: give it back. Works for a counted lesson and for one that started but is not counted yet. */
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
  await run(env, 'UPDATE students SET balance = balance + 1 WHERE id = ?', l.student_id);
  await notifyStudent(env, l.student_id, `<b>${esc(l.sname)}</b>: урок ${label(l.start_ts)} не відбувся, в оплату він не рахується.`);
  return { ok: true, msg: `Урок ${esc(l.sname)} ${label(l.start_ts)} позначив як такий, що не відбувся. Повернув 1 урок на рахунок.` };
}

/** The student did not come and nobody warned in time: the lesson stays charged and the family is told why. */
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
    await run(env, 'UPDATE students SET balance = balance - 1 WHERE id = ?', l.student_id);
  } else return { ok: false, msg: l.status === 'planned' ? 'Цей урок ще не почався.' : 'Цей урок уже виправлено.' };
  const t = (await getTutor(env, tutorId))!;
  await notifyStudent(env, l.student_id, `<b>${esc(l.sname)}</b>: на уроці ${label(l.start_ts)} учня не було. Урок зараховано в оплату, бо ніхто не попередив щонайменше за ${t.deadline_h} год.`);
  return { ok: true, msg: `Урок ${esc(l.sname)} ${label(l.start_ts)}: учня не було, урок зараховано. Сім'ю попередив.` };
}

export async function requestMove(env: Env, lessonId: number, newTs: number, by: 'student' | 'tutor', now: number): Promise<Result> {
  const l = await getLesson(env, lessonId);
  if (!l || l.status !== 'planned' || l.start_ts <= now) return { ok: false, msg: 'Цього уроку вже нема в розкладі.' };
  const t = (await getTutor(env, l.tutor_id))!;
  if (newTs <= now) return { ok: false, msg: 'Цей час уже минув.' };
  if (by === 'student' && !l.absent && l.start_ts - now < t.deadline_h * H)
    return { ok: false, msg: `До уроку менше ніж ${t.deadline_h} год, самому переносити вже запізно. Напиши репетитору напряму.` };
  const busy = await busyOf(env, t.id, newTs - 4 * H, newTs + 4 * H, l.id);
  if (busy.some((x) => overlaps(x.ts, x.dur, newTs, l.dur))) return { ok: false, msg: `На ${label(newTs)} уже зайнято. Обери інший час.` };
  if (by === 'student' && !(await freeFor(env, t, now, 14, l.id, 0, l.dur)).includes(newTs)) return { ok: false, msg: 'Цей час недоступний. Обери один із запропонованих.' };
  await run(env, "UPDATE moves SET status = 'declined' WHERE lesson_id = ? AND status = 'pending'", l.id);
  const mv = await run(env, 'INSERT INTO moves(lesson_id, new_ts, by, created) VALUES(?,?,?,?)', l.id, newTs, by, now);
  const id = mv.meta.last_row_id;
  const yesNo = kb([[b('Так', `ma:${id}`), b('Ні', `md:${id}`)]]);
  if (by === 'student') {
    await sendCat(env, t.id, 'kytsia', `<b>${esc(l.sname)}</b> хоче перенести урок із ${label(l.start_ts)} на <b>${label(newTs)}</b>. Киця чекає на твою відповідь.`, yesNo);
    return { ok: true, msg: `Запит надіслано. Поки репетитор не підтвердить, урок лишається ${label(l.start_ts)}.` };
  }
  const n = await notifyStudent(env, l.student_id, `<b>${esc(l.sname)}</b>: репетитор пропонує перенести урок із ${label(l.start_ts)} на <b>${label(newTs)}</b>. Підходить?`, yesNo);
  if (!n) {
    await forceMove(env, id);
    return { ok: true, msg: `${esc(l.sname)} ще не підключився до бота, тому переніс одразу на <b>${label(newTs)}</b>.` };
  }
  return { ok: true, moveId: id, msg: `Написав: ${esc(l.sname)}. Чекаю на «так». До того урок лишається ${label(l.start_ts)}.` };
}

/** The tutor already agreed by phone: move now and just tell the family. */
export async function forceMoveNotify(env: Env, moveId: number, tutorId: number, now: number): Promise<Result> {
  const m = await one<{ id: number; lesson_id: number; new_ts: number; status: string }>(env, 'SELECT * FROM moves WHERE id = ?', moveId);
  if (!m || m.status !== 'pending') return { ok: false, msg: 'Цей запит уже закрито.' };
  const l = await getLesson(env, m.lesson_id);
  if (!l || l.tutor_id !== tutorId || l.status !== 'planned') return { ok: false, msg: 'Цього уроку вже нема в розкладі.' };
  const taken = await takenBy(env, tutorId, l.id);
  if (m.new_ts <= now || taken.some((x) => overlaps(x.ts, x.dur, m.new_ts, l.dur))) return { ok: false, msg: 'Цей час уже недоступний.' };
  await forceMove(env, m.id);
  await notifyStudent(env, l.student_id, `<b>${esc(l.sname)}</b>: урок перенесено на <b>${label(m.new_ts)}</b>.`);
  return { ok: true, msg: `Переніс: ${esc(l.sname)}, <b>${label(m.new_ts)}</b>. Учня попередив.` };
}

export async function forceMove(env: Env, moveId: number) {
  const m = await one<{ lesson_id: number; new_ts: number }>(env, 'SELECT * FROM moves WHERE id = ?', moveId);
  if (m) await env.DB.batch([
    env.DB.prepare("UPDATE lessons SET start_ts = ?, r24 = 0, r1 = 0, confirmed = 0, absent = 0 WHERE id = ?").bind(m.new_ts, m.lesson_id),
    env.DB.prepare("UPDATE moves SET status = 'accepted' WHERE id = ?").bind(moveId),
  ]);
  return {};
}

export async function resolveMove(env: Env, moveId: number, accept: boolean, actor: number, now: number): Promise<Result> {
  const m = await one<{ id: number; lesson_id: number; new_ts: number; by: string; status: string }>(env, 'SELECT * FROM moves WHERE id = ?', moveId);
  if (!m || m.status !== 'pending') return { ok: false, msg: 'Цей запит уже закрито.' };
  const l = await getLesson(env, m.lesson_id);
  if (!l || l.status !== 'planned' || l.start_ts <= now) return { ok: false, msg: 'Цього уроку вже нема в розкладі.' };
  const isTutor = actor === l.tutor_id;
  const isContact = !!(await one(env, 'SELECT 1 x FROM contacts WHERE tg_id = ? AND student_id = ?', actor, l.student_id));
  if ((m.by === 'student' && !isTutor) || (m.by === 'tutor' && !isContact)) return { ok: false, msg: 'Підтвердити має інша сторона.' };
  const other = (text: string) => (m.by === 'student' ? notifyStudent(env, l.student_id, text) : send(env, l.tutor_id, text));
  if (!accept) {
    await run(env, "UPDATE moves SET status = 'declined' WHERE id = ?", m.id);
    await other(`Перенос на ${label(m.new_ts)} не підійшов. Урок <b>${esc(l.sname)}</b> лишається ${label(l.start_ts)}.`);
    return { ok: true, msg: `Відхилено. Урок лишається ${label(l.start_ts)}.` };
  }
  const taken = await takenBy(env, l.tutor_id, l.id);
  if (m.new_ts <= now || taken.some((x) => overlaps(x.ts, x.dur, m.new_ts, l.dur))) {
    await run(env, "UPDATE moves SET status = 'declined' WHERE id = ?", m.id);
    return { ok: false, msg: 'Цей час уже недоступний. Урок лишився на старому місці.' };
  }
  await forceMove(env, m.id);
  await other(`Готово: урок <b>${esc(l.sname)}</b> перенесено на <b>${label(m.new_ts)}</b>.`);
  return { ok: true, msg: `Перенесено на ${label(m.new_ts)}.` };
}

export async function cancelLesson(env: Env, lessonId: number, actor: number, now: number): Promise<Result> {
  const l = await getLesson(env, lessonId);
  if (!l || l.status !== 'planned' || l.start_ts <= now) return { ok: false, msg: 'Цього уроку вже нема в розкладі.' };
  const t = (await getTutor(env, l.tutor_id))!;
  const byTutor = actor === t.id;
  if (!byTutor && !(await one(env, 'SELECT 1 x FROM contacts WHERE tg_id = ? AND student_id = ?', actor, l.student_id))) return { ok: false, msg: 'Це не твій урок.' };
  await env.DB.batch([
    env.DB.prepare("UPDATE lessons SET status = 'cancelled' WHERE id = ?").bind(l.id),
    env.DB.prepare("UPDATE moves SET status = 'declined' WHERE lesson_id = ? AND status = 'pending'").bind(l.id),
  ]);
  if (byTutor) {
    await notifyStudent(env, l.student_id, `<b>${esc(l.sname)}</b>: урок ${label(l.start_ts)} скасовано репетитором. В оплату він не рахується.`);
    return { ok: true, msg: `Скасував урок ${esc(l.sname)} ${label(l.start_ts)}.` };
  }
  const late = l.start_ts - now < t.deadline_h * H;
  await send(env, t.id, `<b>${esc(l.sname)}</b> скасував урок ${label(l.start_ts)}.${late ? ` Це менше ніж за ${t.deadline_h} год. Рахувати його в оплату?` : ''}`,
    late ? kb([[b('Рахувати', `late:${l.id}:1`), b('Не рахувати', `late:${l.id}:0`)]]) : undefined);
  return { ok: true, msg: `Урок ${label(l.start_ts)} скасовано.${late ? ' Це пізнє скасування, репетитор вирішить, чи рахувати його.' : ''}` };
}

export async function pay(env: Env, studentId: number, n: number) {
  await env.DB.batch([
    env.DB.prepare('UPDATE students SET balance = balance + ? WHERE id = ?').bind(n, studentId),
    env.DB.prepare('INSERT INTO payments(student_id, n, ts) VALUES(?,?,?)').bind(studentId, n, Date.now()),
  ]);
  return (await getStudent(env, studentId))!;
}

export const balanceText = (s: { balance: number; price: number }) =>
  s.balance > 0 ? `оплачено наперед: ${s.balance}` : s.balance < 0 ? `борг: ${-s.balance} ур., ${-s.balance * s.price} грн` : 'оплачено все';

const durMark = (l: Lesson, t: Tutor) => (l.dur !== t.dur ? `, ${l.dur} хв` : '');

export async function todayText(env: Env, t: Tutor, now: number) {
  const ls = notOver(await lessonsOfTutor(env, t.id, now - MAX_DUR, dayStart(now, 1)), now);
  if (!ls.length) return 'Сьогодні уроків більше нема.';
  const mv = await pendingMoves(env, t.id);
  return `<b>Сьогодні уроків: ${ls.length}</b>\n` + ls.map((l) =>
    `${hm(parts(l.start_ts).h * 60 + parts(l.start_ts).mi)} ${esc(withIcon(l.sname, l.icon))}${durMark(l, t)}${mv.some((m) => m.lesson_id === l.id) ? ', просить перенести' : ''}${l.confirmed ? ' ✓' : ''}`).join('\n');
}

export async function weekText(env: Env, t: Tutor, now: number) {
  const ls = notOver(await lessonsOfTutor(env, t.id, now - MAX_DUR, dayStart(now, 7)), now);
  const mv = await pendingMoves(env, t.id);
  const out = [`<b>Тиждень: уроків ${ls.length}</b>`];
  for (let n = 0; n < 7; n++) {
    const ds = dayStart(now, n), de = dayStart(now, n + 1), p = parts(ds);
    const day = ls.filter((l) => l.start_ts >= ds && l.start_ts < de);
    const head = `<b>${['', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'НД'][p.wd]} ${String(p.d).padStart(2, '0')}.${String(p.m).padStart(2, '0')}</b>${n === 0 ? ' (сьогодні)' : ''}`;
    out.push(`\n${head}\n` + (day.length
      ? day.map((l) => `${hm(minutesOf(l.start_ts))} ${esc(withIcon(l.sname, l.icon))}${l.dur !== t.dur ? ` (${l.dur} хв)` : ''}${mv.some((m) => m.lesson_id === l.id) ? ' (просить перенести)' : ''}${l.extra ? ' (разовий)' : l.start_ts !== l.origin_ts ? ' (перенесено)' : ''}${l.absent ? ' (тебе не буде)' : ''}${l.confirmed ? ' ✓' : ''}`).join('\n')
      : 'уроків нема'));
  }
  return out.join('\n');
}

/** Runs every 10 minutes: new lessons, finished lessons, reminders, morning digest, evening wrap-up. */
export async function cron(env: Env, now: number) {
  await materialize(env, now);
  await run(env, "UPDATE moves SET status = 'declined' WHERE status = 'pending' AND (new_ts < ? OR lesson_id IN (SELECT id FROM lessons WHERE status != 'planned' OR start_ts < ?))", now, now);
  const tutors = await all<Tutor>(env, 'SELECT * FROM tutors');
  // One tutor's failure must not stop reminders for the others.
  for (const t of tutors) try { await cronTutor(env, t, now); } catch (e) { console.log('cron failed for tutor', t.id, String(e)); }
}

async function cronTutor(env: Env, t: Tutor, now: number) {
  {
    // A lesson is over when its own length has passed.
    const done = await all<{ id: number; student_id: number; absent: number }>(env,
      `SELECT l.id, l.student_id, l.absent FROM lessons l JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id
       WHERE l.tutor_id = ? AND l.status = 'planned' AND l.start_ts + ${LDUR} * 60000 < ?`, t.id, now);
    for (const l of done) {
      if (l.absent) { await run(env, "UPDATE lessons SET status = 'cancelled' WHERE id = ? AND status = 'planned'", l.id); continue; }
      const upd = await run(env, "UPDATE lessons SET status = 'done' WHERE id = ? AND status = 'planned'", l.id);
      if (upd.meta.changes) await run(env, 'UPDATE students SET balance = balance - 1 WHERE id = ?', l.student_id);
    }
    const soon = await lessonsOfTutor(env, t.id, now, now + 24 * H);
    const asked = (await pendingMoves(env, t.id)).map((m) => m.lesson_id);
    for (const l of soon) {
      if (l.absent) continue;
      const left = l.start_ts - now;
      if (left <= 65 * 60000 && !l.r1) {
        await run(env, 'UPDATE lessons SET r1 = 1, r24 = 1 WHERE id = ?', l.id);
        await notifyStudent(env, l.student_id, `<b>${esc(l.sname)}</b>: через годину урок, ${label(l.start_ts)}.`);
      } else if (left > 2 * H && !l.r24 && t.remind_day && !asked.includes(l.id)) {
        await run(env, 'UPDATE lessons SET r24 = 1 WHERE id = ?', l.id);
        const keys = [b('Буду', `ok:${l.id}`)];
        if (left >= t.deadline_h * H) keys.push(b('Перенести', `mv:${l.id}`));
        await notifyStudent(env, l.student_id, `<b>${esc(l.sname)}</b>: нагадую про урок ${label(l.start_ts)}. Білий стежить. Будеш?`, kb([keys]), 'bilyi');
      }
    }
    const p = parts(now), key = dateKey(now);
    if (p.h >= 8 && t.last_digest !== key) {
      await run(env, 'UPDATE tutors SET last_digest = ? WHERE id = ?', key, t.id);
      const d = await digest(env, t, now);
      if (d) await send(env, t.id, d.text, d.markup);
    }
    // The evening wrap-up is remembered in kv: the tutors table has no column for it.
    if (p.h * 60 + p.mi >= WRAP_AT) {
      const seen = await one<{ v: string }>(env, 'SELECT v FROM kv WHERE k = ?', `wrap:${t.id}`);
      if (seen?.v !== key) {
        await run(env, 'INSERT OR REPLACE INTO kv(k, v) VALUES(?, ?)', `wrap:${t.id}`, key);
        const w = await wrapUp(env, t, now);
        if (w) await send(env, t.id, w.text, w.markup);
      }
    }
  }
}

/** Minutes after Kyiv midnight when the evening wrap-up goes out. */
export const WRAP_AT = 20 * 60 + 30;
const appButton = (env: Env, text: string) => (env.PUBLIC_URL ? { inline_keyboard: [[{ text, web_app: { url: `${env.PUBLIC_URL}/app/` } }]] } : undefined);

/** The morning message: today's lessons and what needs the tutor today. Null when there is nothing to say. */
export async function digest(env: Env, t: Tutor, now: number): Promise<{ text: string; markup?: unknown } | null> {
  const ls = notOver(await lessonsOfTutor(env, t.id, now - MAX_DUR, dayStart(now, 1)), now).filter((l) => !l.absent);
  const moves = await pendingMoves(env, t.id);
  const fromKids = moves.filter((m) => m.by === 'student').length, fromMe = moves.length - fromKids;
  const ids = [...new Set(ls.map((l) => l.student_id))];
  const debt = ids.length ? await all<{ name: string; balance: number; price: number }>(env,
    `SELECT name, balance, price FROM students WHERE tutor_id = ? AND active = 1 AND balance < 0 AND id IN (${ids.join(',')}) ORDER BY name`, t.id) : [];
  // Only a connected student can press «Буду», and only when the day-before reminder is on.
  const linked = ids.length && t.remind_day ? new Set((await all<{ student_id: number }>(env,
    `SELECT DISTINCT student_id FROM contacts WHERE student_id IN (${ids.join(',')})`)).map((x) => x.student_id)) : new Set<number>();
  const unconfirmed = ls.filter((l) => !l.confirmed && linked.has(l.student_id));
  const need: string[] = [];
  if (fromKids) need.push(`Запити на перенос чекають твоєї відповіді: ${fromKids}.`);
  if (fromMe) need.push(`Твої пропозиції переносу чекають відповіді учня: ${fromMe}.`);
  if (debt.length) need.push(`Борг і урок сьогодні: ${debt.map((s) => `${esc(s.name)} (${-s.balance} ур., ${-s.balance * s.price} грн)`).join(', ')}.`);
  if (unconfirmed.length) need.push(`Ще не підтвердили урок: ${unconfirmed.map((l) => `${esc(l.sname)} ${hm(minutesOf(l.start_ts))}`).join(', ')}.`);
  if (!ls.length && !need.length) return null;
  const head = ls.length ? await todayText(env, t, now) : 'Сьогодні уроків нема.';
  return { text: `<b>Доброго ранку!</b>\n${head}${need.length ? `\n\n<b>Потребує уваги</b>\n${need.join('\n')}` : ''}`, markup: appButton(env, 'Відкрити Дзвоник') };
}

/** The evening check of the day: lessons that started today, each with a button to fix it. Null on a day without lessons. */
export async function wrapUp(env: Env, t: Tutor, now: number): Promise<{ text: string; markup: unknown } | null> {
  const ls = await all<Lesson>(env, `${LESSON} WHERE l.tutor_id = ? AND l.start_ts >= ? AND l.start_ts <= ? AND l.absent = 0
    AND l.status IN ('planned', 'done', 'noshow') ORDER BY l.start_ts LIMIT 30`, t.id, dayStart(now, 0), now);
  if (!ls.length) return null;
  const mark = (l: Lesson) => (l.status === 'noshow' ? ' (учня не було)' : '');
  return {
    text: `<b>Сьогодні проведено ${plural(ls.length, ['урок', 'уроки', 'уроків'])}:</b>\n${ls.map((l) => `${hm(minutesOf(l.start_ts))} ${esc(withIcon(l.sname, l.icon))}${mark(l)}`).join('\n')}\n\nЯкщо якийсь урок не відбувся або учня не було, натисни на нього. Якщо все так, нічого робити не треба.`,
    markup: kb([...ls.map((l) => [b(`${hm(minutesOf(l.start_ts))} ${withIcon(l.sname, l.icon)}${mark(l)}`.slice(0, 60), `wx:${l.id}`)]), [b('Усе так', 'wok')]]),
  };
}

const STATUS: Record<string, string> = { done: 'проведено', noshow: 'учня не було', cancelled: 'не відбувся', planned: 'заплановано' };
const ymd = (ts: number) => { const p = parts(ts); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`; };

/** Two CSV files of the tutor's own data: students now, and lessons of the last 90 days. */
export async function exportCsv(env: Env, t: Tutor, now: number) {
  const st = await studentsOf(env, t.id);
  const reg = await all<{ student_id: number; weekday: number; time_min: number }>(env,
    'SELECT r.student_id, r.weekday, r.time_min FROM regular r JOIN students s ON s.id = r.student_id WHERE s.tutor_id = ? AND s.active = 1 ORDER BY r.weekday, r.time_min', t.id);
  const days = ['', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд'];
  const students = toCsv([
    ["Ім'я", 'Розклад', 'Ціна, грн', 'Тривалість, хв', 'Баланс, уроків', 'Помітка'],
    ...st.map((s) => [s.name, reg.filter((r) => r.student_id === s.id).map((r) => `${days[r.weekday]} ${hm(r.time_min)}`).join(', '), s.price, durOf(s, t), s.balance, s.note ?? '']),
  ]);
  const ls = await all<Lesson>(env, `${LESSON} WHERE l.tutor_id = ? AND l.start_ts >= ? AND l.start_ts <= ? ORDER BY l.start_ts`, t.id, dayStart(now, -90), now);
  const lessons = toCsv([
    ['Дата', 'Час', 'Учень', 'Тривалість, хв', 'Статус'],
    ...ls.map((l) => [ymd(l.start_ts), hm(minutesOf(l.start_ts)), l.sname, l.dur, l.absent && l.status !== 'done' ? 'тебе не було' : (STATUS[l.status] ?? l.status)]),
  ]);
  return { students, lessons, nStudents: st.length, nLessons: ls.length, date: ymd(now) };
}
