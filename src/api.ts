// The Mini App talks to these two endpoints. Every call proves who it is with Telegram's signed initData.
import * as c from './core';
import * as bot from './bot';
import { atDay, dayStart, hm, label, localToUtc, minutesOf, parts, DAY_SHORT } from './time';
import { botUsername, Env, esc, send } from './tg';
import { bdayText, DURS, ICONS, isBday, okIcon, readBday } from './logic';
import { Agg, RANKS, Row, studentStats, tutorStats, weekStart, WEEKS } from './stats';
import { formOf, T } from './form';

const enc = new TextEncoder();
async function hmac(key: ArrayBuffer | Uint8Array, data: string) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(data));
}

// Constant-time string comparison, so secrets can't be guessed from response timing.
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function verifyInitData(initData: string, token: string, now: number): Promise<number | null> {
  const p = new URLSearchParams(initData);
  const hash = p.get('hash');
  if (!hash) return null;
  p.delete('hash');
  const str = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const sig = await hmac(await hmac(enc.encode('WebAppData'), token), str);
  const hex = [...new Uint8Array(sig)].map((x) => x.toString(16).padStart(2, '0')).join('');
  if (!safeEqual(hex, hash) || now / 1000 - +(p.get('auth_date') ?? 0) > 86400) return null;
  try { return JSON.parse(p.get('user') ?? '').id ?? null; } catch { return null; }
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

const MONTHS = ['', 'Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const int = (v: unknown) => (Number.isInteger(+(v as any)) ? +(v as any) : NaN);

/** A person who pressed "tutor" by mistake and has no students of their own, but is connected to a student, is a student. */
async function roleOf(env: Env, uid: number) {
  const t = await c.getTutor(env, uid), kids = await c.studentsOfContact(env, uid);
  return { t: t && !(kids.length && !(await c.studentsOf(env, t.id)).length) ? t : null, kids };
}

async function tutorState(env: Env, t: c.Tutor, now: number) {
  // A pair lesson is one item with both members in `members`; actions on its id act on the whole pair.
  const lessons = c.collapse(c.notOver(await c.lessonsOfTutor(env, t.id, now - 120 * 60000, dayStart(now, 7)), now));
  const moves = await c.pendingMoves(env, t.id);
  const free = await c.freeFor(env, t, now, 7);
  const hours = c.hoursOfTutor(t);
  const list = await c.studentsOf(env, t.id), byId = new Map(list.map((s) => [s.id, s]));
  const cakeOn = (sid: number, ts: number) => { const p = parts(ts), s = byId.get(sid); return !!s && isBday(s.bday, p.y, p.m, p.d); };
  const offers = await c.openOffers(env, t.id, now);
  const days: unknown[] = [];
  for (let n = 0; n < 7; n++) {
    const ds = dayStart(now, n), de = dayStart(now, n + 1), p = parts(ds);
    const items = [
      ...lessons.filter((l) => l.start_ts >= ds && l.start_ts < de).map((l) => ({
        ts: l.start_ts, t: hm(minutesOf(l.start_ts)), name: c.groupName(l, false), icon: l.members.length > 1 ? '' : l.icon, dur: l.dur, kind: 'lesson', id: l.id, started: l.start_ts <= now,
        moved: l.start_ts !== l.origin_ts && !l.extra, extra: !!l.extra, absent: !!l.absent, confirmed: !!l.confirmed, asks: moves.some((m) => l.members.some((x) => x.id === m.lesson_id)),
        cake: l.members.some((x) => cakeOn(x.student_id, ds)),
        ...(l.members.length > 1 ? { mode: byId.get(l.student_id)?.pair_mode ?? 'each', members: l.members.map((x) => ({ id: x.id, sid: x.student_id, name: x.sname, icon: x.icon, confirmed: !!x.confirmed, cant: !!x.cant, cake: cakeOn(x.student_id, ds) })) } : {}) })),
      ...moves.filter((m) => m.new_ts >= ds && m.new_ts < de).map((m) => ({ ts: m.new_ts, t: hm(minutesOf(m.new_ts)), name: `${m.sname}, чекає «так»`, icon: m.icon, dur: m.dur, kind: 'wait', id: m.lesson_id })),
      ...free.filter((f) => f >= ds && f < de).map((f) => ({ ts: f, t: hm(minutesOf(f)), name: 'вільно', kind: 'free', id: 0 })),
    ].sort((a, b) => a.ts - b.ts);
    days.push({ d: DAY_SHORT[p.wd], date: `${p.d}.${String(p.m).padStart(2, '0')}`, md: `${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`, ds, off: !hours[p.wd], items,
      offers: offers.filter((o) => o.ts >= ds && o.ts < de).map((o) => ({ id: o.id, ts: o.ts, t: hm(minutesOf(o.ts)), status: o.status, kind: o.kind, name: o.sname ?? '', gap: o.gap })) });
  }
  const bot_ = await botUsername(env);
  // Weekly hours and connected families of every student in two queries, not three per student.
  const reg = await env.DB.prepare('SELECT r.student_id, r.weekday, r.time_min FROM regular r JOIN students s ON s.id = r.student_id WHERE s.tutor_id = ? AND s.active = 1 ORDER BY r.weekday, r.id')
    .bind(t.id).all<{ student_id: number; weekday: number; time_min: number }>();
  const joinedBy = new Map((await env.DB.prepare('SELECT c.student_id, COUNT(*) n FROM contacts c JOIN students s ON s.id = c.student_id WHERE s.tutor_id = ? AND s.active = 1 GROUP BY c.student_id')
    .bind(t.id).all<{ student_id: number; n: number }>()).results.map((r) => [r.student_id, r.n]));
  const students: unknown[] = [];
  const today = parts(now);
  for (const s of list) {
    const mine = reg.results.filter((r) => r.student_id === s.id);
    const mate = s.pair ? byId.get(s.pair) : undefined, shared = !!mate && s.pair_mode === 'shared';
    students.push({ id: s.id, name: s.name, icon: s.icon ?? '', dur: c.durOf(s, t), sched: c.schedOf(mine), flex: !mine.length, slots: mine.map((r) => ({ day: r.weekday, time: r.time_min })),
      price: s.price, balance: s.balance, note: s.note ?? '', joined: joinedBy.get(s.id) ?? 0, link: bot_ ? `https://t.me/${bot_}?start=${s.code}` : '',
      pair: mate ? { id: mate.id, name: mate.name, mode: s.pair_mode ?? 'each' } : null,
      // In a pair with one account the balance and price live on the member with the smaller id.
      account: shared ? c.accountId(s) : s.id,
      bday: bdayText(s.bday), cake: isBday(s.bday, today.y, today.m, today.d) });
  }
  const p = parts(now), monthStart = dayStart(now, 1 - p.d);
  // A lesson the student skipped is charged, so it counts like a held one. A pair lesson is one lesson.
  const m = await c.monthMoney(env, t.id, monthStart);
  return {
    role: 'tutor', now, name: t.name, dur: t.dur, days, students,
    // Booking requests of students without a weekly time, waiting for «Так» or «Ні».
    bookings: offers.filter((o) => o.kind === 'book' && o.status === 'claimed').map((o) => ({ id: o.id, sid: o.sid, name: o.sname ?? '', icon: (o.sid && byId.get(o.sid)?.icon) || '', when: label(o.ts), dur: o.dur })),
    pending: moves.map((x) => ({ id: x.id, lesson: x.lesson_id, name: x.sname, icon: x.pair ? '' : x.icon, from: label(x.start_ts), to: label(x.new_ts), by: x.by })),
    recent: (await c.recentDone(env, t.id, now)).map((l) => ({ id: l.id, name: l.sname, icon: l.icon, when: label(l.start_ts), status: l.status })),
    money: { month: MONTHS[p.m], done: m.n, earned: m.sum, debt: list.filter((s) => s.balance < 0).reduce((a, s) => a - s.balance * s.price, 0) },
    settings: { deadline_h: t.deadline_h, dur: t.dur, work_start: t.work_start, work_end: t.work_end, remind_day: t.remind_day, hours, form: formOf(t) }, opts: bot.OPTS,
    durs: DURS, icons: ICONS,
  };
}

/** Rows with the same key become one, names joined: two halves of a pair lesson. A no-show of one member wins over «done». */
function pairUp<T extends { k: string; name: string; icon: string; status?: string }>(rows: T[]): T[] {
  const out: T[] = [], by = new Map<string, T>();
  for (const r of rows) {
    const g = by.get(r.k);
    if (!g) { const n = { ...r }; by.set(r.k, n); out.push(n); continue; }
    g.name = `${g.name} і ${r.name}`;
    g.icon = '';
    if (r.status === 'noshow') g.status = 'noshow';
  }
  return out;
}

/** One calendar month: real lessons where they exist, the weekly schedule projected onto later days. */
async function monthState(env: Env, t: c.Tutor, now: number, off: number) {
  const p = parts(now), idx = p.y * 12 + (p.m - 1) + off, y = Math.floor(idx / 12), mo = (idx % 12) + 1;
  const first = localToUtc(y, mo, 1, 0), nextIdx = idx + 1, last = localToUtc(Math.floor(nextIdx / 12), (nextIdx % 12) + 1, 1, 0);
  // Both halves of a pair lesson become one item "Марк і Оля", with the worst status of the two shown.
  const rows = pairUp((await env.DB.prepare(
    `SELECT l.start_ts ts, l.status, l.absent, s.name, COALESCE(s.icon, '') icon, COALESCE('p' || l.pair || ':' || l.start_ts, 'l' || l.id) k FROM lessons l JOIN students s ON s.id = l.student_id
     WHERE l.tutor_id = ? AND l.status IN ('planned', 'done', 'noshow') AND l.start_ts >= ? AND l.start_ts < ? ORDER BY l.start_ts, l.student_id`).bind(t.id, first, last).all<{ ts: number; status: string; absent: number; name: string; icon: string; k: string }>()).results);
  const reg = pairUp((await env.DB.prepare(
    "SELECT r.weekday, r.time_min, s.name, COALESCE(s.icon, '') icon, COALESCE(MIN(s.id, s.pair), s.id) || ':' || r.weekday || ':' || r.time_min k FROM regular r JOIN students s ON s.id = r.student_id WHERE s.tutor_id = ? AND s.active = 1 ORDER BY r.time_min, s.id").bind(t.id).all<{ weekday: number; time_min: number; name: string; icon: string; k: string }>()).results);
  const horizon = dayStart(now, 14), today = dayStart(now, 0);
  const days: unknown[] = [];
  for (let ds = first; ds < last; ds = dayStart(ds, 1)) {
    const de = dayStart(ds, 1), q = parts(ds);
    const items = ds >= horizon
      ? reg.filter((r) => r.weekday === q.wd).map((r) => ({ t: hm(r.time_min), name: r.name, icon: r.icon, st: 'plan' }))
      : rows.filter((r) => r.ts >= ds && r.ts < de).map((r) => ({ t: hm(minutesOf(r.ts)), name: r.name, icon: r.icon, st: r.absent && r.status === 'planned' ? 'absent' : r.status }));
    days.push({ d: q.d, wd: q.wd, md: `${String(q.m).padStart(2, '0')}-${String(q.d).padStart(2, '0')}`, today: ds === today, past: ds < today, items });
  }
  return { title: `${MONTHS[mo]} ${y}`, off, days };
}

async function studentState(env: Env, kids: c.Student[], now: number) {
  const students: unknown[] = [];
  // Children of one tutor share the tutor and the pending moves: loaded once per tutor.
  const tutors = new Map<number, Promise<c.Tutor | null>>(), movesOf = new Map<number, Promise<c.Move[]>>();
  const once = <T>(m: Map<number, Promise<T>>, id: number, f: () => Promise<T>) => { if (!m.has(id)) m.set(id, f()); return m.get(id)!; };
  for (const s of kids) {
    const ls = await c.lessonsOfStudent(env, s.id, now);
    const moves = await once(movesOf, s.tutor_id, () => c.pendingMoves(env, s.tutor_id));
    // A pair with one account: both families see the one shared balance and price; with own accounts each sees only their own.
    const acc = c.accountId(s) === s.id ? s : (await c.getStudent(env, c.accountId(s))) ?? s;
    const mate = s.pair ? await c.getStudent(env, s.pair) : null;
    const done = (await env.DB.prepare("SELECT start_ts ts, status FROM lessons WHERE student_id = ? AND status IN ('done', 'noshow') ORDER BY start_ts DESC LIMIT 8").bind(s.id).all<{ ts: number; status: string }>()).results;
    // SELECT * also works before payments.kind exists.
    const pays = (await env.DB.prepare('SELECT * FROM payments WHERE student_id = ? ORDER BY ts DESC LIMIT 8').bind(acc.id).all<{ n: number; ts: number; kind?: string | null }>()).results;
    const tutor = await once(tutors, s.tutor_id, () => c.getTutor(env, s.tutor_id));
    const sched = await c.schedText(env, s.id), flex = !sched && !mate, n = T(formOf(tutor));
    // A student without a weekly time books lessons: the waiting requests and the rule (minimum notice) come along.
    const waiting = flex ? await c.bookingsOf(env, s.id, now) : [];
    students.push({
      // How to name the tutor on this screen (the neutral «репетитор(ка)» while the tutor has not chosen).
      tn: { nom: n.nom, gen: n.gen, dat: n.dat },
      id: s.id, name: s.name, icon: s.icon ?? '', icons: ICONS, dur: tutor ? c.durOf(s, tutor) : s.dur, tutor: tutor?.name ?? '', balance: acc.balance, price: acc.price, sched,
      flex, book: flex && tutor ? { lead: tutor.deadline_h, max: c.BOOK_MAX, waiting: waiting.map((w) => ({ id: w.id, ts: w.ts, when: label(w.ts) })) } : null,
      pair: mate ? { with: c.firstName(mate.name), mode: s.pair_mode ?? 'each' } : null,
      lessons: ls.map((l) => {
        const mv = moves.find((m) => m.lesson_id === l.id || (l.pair && m.pair === l.pair && m.start_ts === l.start_ts));
        return { id: l.id, ts: l.start_ts, when: label(l.start_ts), dur: l.dur, moved: l.start_ts !== l.origin_ts && !l.extra, extra: !!l.extra, absent: !!l.absent, confirmed: !!l.confirmed,
          pair: l.mates ? l.mates.split(', ').map(c.firstName).join(', ') : null, cant: !!l.cant,
          pending: mv ? { id: mv.id, to: label(mv.new_ts), mine: mv.by === 'student' } : null };
      }),
      history: [...done.map((d) => d.status === 'noshow'
        ? { ts: d.ts, text: `Урок ${label(d.ts)}, учня не було`, n: -1, kind: 'noshow' }
        : { ts: d.ts, text: `Урок ${label(d.ts)}`, n: -1, kind: 'lesson' }),
      ...pays.map((x) => ({ ts: x.ts, text: x.n > 0 && x.kind !== 'fix' ? `Оплата, ${label(x.ts).slice(3, 8)}` : `Виправлення, ${label(x.ts).slice(3, 8)}`, n: x.n, kind: 'pay' }))]
        .sort((a, b) => b.ts - a.ts).slice(0, 10),
    });
  }
  return { role: 'student', now, students };
}

/** Statistics: three queries for a tutor, one per child for a student, each over a bounded range or grouped per student. */
async function tutorStatsOf(env: Env, t: c.Tutor, now: number) {
  const from = dayStart(weekStart(now), -7 * (WEEKS - 1)), to = dayStart(weekStart(now), 7);
  const LDUR = 'COALESCE(l.dur, s.dur, t.dur)', J = 'FROM lessons l JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id';
  const raw = (await env.DB.prepare(`SELECT l.student_id, l.start_ts, ${LDUR} dur, l.status, l.pair ${J} WHERE l.tutor_id = ? AND l.status IN ('planned', 'done', 'noshow') AND l.start_ts >= ? AND l.start_ts < ?`)
    .bind(t.id, from, to).all<Row & { pair: number | null }>()).results;
  // Tutor time: a pair lesson counts once.
  const seen = new Set<string>();
  const rows = raw.filter((r) => { if (!r.pair) return true; const k = `${r.pair}:${r.start_ts}`; return !seen.has(k) && !!seen.add(k); });
  const aggs = (await env.DB.prepare(`SELECT l.student_id sid, s.name, COALESCE(s.icon, '') icon, s.active, MIN(l.start_ts) first, SUM(l.status = 'done') done, SUM(l.status = 'noshow') noshow, SUM(${LDUR}) min
    ${J} WHERE l.tutor_id = ? AND l.status IN ('done', 'noshow') GROUP BY l.student_id`).bind(t.id).all<Agg & { active: number }>()).results;
  const tot = await env.DB.prepare(`SELECT COALESCE(SUM(d), 0) min, COUNT(*) n FROM (SELECT MAX(${LDUR}) d ${J} WHERE l.tutor_id = ? AND l.status IN ('done', 'noshow')
    GROUP BY CASE WHEN l.pair IS NULL THEN 'l' || l.id ELSE 'p' || l.pair || ':' || l.start_ts END)`).bind(t.id).first<{ min: number; n: number }>();
  return { ...tutorStats(rows, aggs.filter((a) => a.active), tot?.min ?? 0, now, tot?.n ?? 0), ranks: RANKS };
}
async function studentStatsOf(env: Env, kids: c.Student[], now: number) {
  const out: unknown[] = [];
  for (const s of kids) {
    const tutor = await c.getTutor(env, s.tutor_id);
    // The newest 1000 held lessons are plenty for every rank and chart.
    const rows = (await env.DB.prepare(`SELECT l.student_id, l.start_ts, COALESCE(l.dur, s.dur, t.dur) dur, l.status FROM lessons l JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id
      WHERE l.student_id = ? AND l.status IN ('done', 'noshow') ORDER BY l.start_ts DESC LIMIT 1000`).bind(s.id).all<Row>()).results;
    out.push(studentStats(s, tutor?.name ?? '', rows, now));
  }
  return { role: 'student', now, students: out, ranks: RANKS };
}

/** A birthday from the form: '' clears it, null-like keeps nothing, a bad text is `false`. */
function readBdayBody(v: unknown): string | null | false {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  return readBday(String(v)) ?? false;
}

/** «Перший разовий урок» from the form: { ds: the Kyiv day start, time: minutes }, or null when empty or wrong. */
function firstOf(v: any): number | null {
  if (!v || typeof v !== 'object') return null;
  const ds = int(v.ds), time = int(v.time);
  if (!Number.isInteger(ds) || !(time >= 0 && time < 1440) || dayStart(ds, 0) !== ds) return null;
  return atDay(ds, time);
}

function readSlots(v: unknown): { day: number; time: number }[] | null {
  if (!Array.isArray(v) || !v.length || v.length > 14) return null;
  const out = v.map((x: any) => ({ day: int(x?.day), time: int(x?.time) }));
  return out.every((x) => x.day >= 1 && x.day <= 7 && x.time >= 0 && x.time < 1440) ? out.sort((a, b) => a.day - b.day || a.time - b.time) : null;
}

export async function handleApi(env: Env, req: Request, path: string): Promise<Response> {
  const now = Date.now();
  const uid = await verifyInitData(req.headers.get('x-init-data') ?? '', env.BOT_TOKEN, now);
  if (!uid) return json({ error: 'Відкрий це вікно з чату з ботом.' }, 401);
  const { t, kids } = await roleOf(env, uid);

  if (path === '/api/state') {
    if (t) return json(await tutorState(env, t, now));
    return json(kids.length ? await studentState(env, kids, now) : { role: 'none' });
  }
  if (path === '/api/stats') {
    if (t) return json(await tutorStatsOf(env, t, now));
    return json(kids.length ? await studentStatsOf(env, kids, now) : { role: 'none' });
  }
  if (path === '/api/month') {
    if (!t) return json({ error: 'Лише для репетитора.' }, 403);
    const off = int(new URL(req.url).searchParams.get('off') ?? '0');
    return json(await monthState(env, t, now, off >= -12 && off <= 12 ? off : 0));
  }

  if (path === '/api/act' && req.method === 'POST') {
    const body: any = await req.json().catch(() => ({}));
    const id = int(body.id), a = String(body.a ?? '');
    if (a === 'cancel') { const r = await c.cancelLesson(env, id, uid, now); return json({ ...r, msg: r.msg.replace(/<[^>]+>/g, ''), markup: undefined }); }
    if (a === 'cant') { const r = await c.cantCome(env, id, uid, now); return json({ ...r, msg: r.msg.replace(/<[^>]+>/g, '') }); }
    if (a === 'slots' && body.sid !== undefined) {
      // Free hours for a one-off lesson of this student, with the student's own length.
      const s = t ? await c.getStudent(env, int(body.sid)) : null;
      if (!t || !s || s.tutor_id !== t.id) return json({ slots: [] });
      // Inside one free range of the week view: every 15 or 30 minutes where the student's lesson fits.
      if (body.from !== undefined) {
        const dur = c.durOf(s, t), step = dur % 30 ? 15 : 30;
        return json({ slots: (await c.startsIn(env, t, int(body.from), int(body.to), dur, step, now)).map((ts) => ({ ts, when: label(ts) })) });
      }
      return json({ slots: (await c.freeFor(env, t, now, 14, null, 0, c.durOf(s, t))).map((ts) => ({ ts, when: label(ts) })) });
    }
    if (a === 'slots') {
      const l = await c.getLesson(env, id);
      if (!l || (l.tutor_id !== uid && !(await c.isContact(env, uid, l.student_id)))) return json({ slots: [] });
      if (l.tutor_id !== uid && (await c.siblings(env, l)).length > 1) return json({ slots: [] });
      const tutor = (await c.getTutor(env, l.tutor_id))!;
      return json({ slots: (await c.freeFor(env, tutor, now, 10, l, l.absent ? dayStart(l.start_ts, 0) : 0, l.dur)).map((ts) => ({ ts, when: label(ts) })) });
    }
    if (a === 'move') {
      const l = await c.getLesson(env, id);
      if (!l) return json({ ok: false, msg: 'Цього уроку вже нема.' });
      if (l.tutor_id !== uid && !(await c.isContact(env, uid, l.student_id))) return json({ ok: false, msg: 'Це не твій урок.' }, 403);
      const r = await c.requestMove(env, id, +body.ts, l.tutor_id === uid ? 'tutor' : 'student', now);
      return json({ ...r, msg: r.msg.replace(/<[^>]+>/g, '') });
    }
    if (a === 'resolve') return json(await c.resolveMove(env, id, !!body.yes, uid, now));
    if (a === 'ok') {
      const l = await c.getLesson(env, id);
      if (!l || l.status !== 'planned' || !(await c.isContact(env, uid, l.student_id))) return json({ ok: false, msg: 'Цього уроку вже нема.' });
      await env.DB.prepare('UPDATE lessons SET confirmed = 1 WHERE id = ?').bind(id).run();
      return json({ ok: true, msg: 'Чудово, чекаю!' });
    }
    if (a === 'icon') {
      // The tutor of this student or anyone connected to them.
      const s = Number.isInteger(id) ? await c.getStudent(env, id) : null;
      if (!s || (s.tutor_id !== uid && !(await c.isContact(env, uid, s.id)))) return json({ ok: false, msg: 'Це не твій учень.' }, 403);
      if (!okIcon(body.icon)) return json({ ok: false, msg: 'Такої іконки нема. Обери зі списку.' });
      await env.DB.prepare('UPDATE students SET icon = ? WHERE id = ?').bind(body.icon, s.id).run();
      return json({ ok: true, msg: body.icon ? `Іконку ${body.icon} збережено.` : 'Іконку прибрано.' });
    }
    // A student without a weekly time: the free hours to book, a booking request, taking a request back.
    if (a === 'bookslots' || a === 'book') {
      const s = await c.getStudent(env, int(body.sid));
      if (!s || !(await c.isContact(env, uid, s.id))) return json({ ok: false, msg: 'Це не твій учень.', slots: [] }, 403);
      if (a === 'book') { const r = await c.requestBooking(env, s.id, int(body.ts), uid, now); return json({ ...r, msg: r.msg.replace(/<[^>]+>/g, '') }); }
      const chk = await c.bookCheck(env, s);
      if (!chk.ok) return json({ ok: false, msg: chk.msg, slots: [] });
      return json({ ok: true, rule: c.bookRule(chk.t!), slots: (await c.bookSlots(env, chk.t!, c.durOf(s, chk.t!), now)).map((ts) => ({ ts, when: label(ts) })) });
    }
    if (a === 'unbook') { const r = await c.cancelBooking(env, id, uid, now); return json({ ...r, msg: r.msg.replace(/<[^>]+>/g, '') }); }
    if (a === 'say' && !t && kids.length) {
      const text = String(body.text ?? '').trim().slice(0, 1000);
      if (!text) return json({ ok: false, msg: 'Напиши хоч слово.' });
      for (const tid of [...new Set(kids.map((s) => s.tutor_id))])
        await send(env, tid, `<b>${esc(kids.filter((s) => s.tutor_id === tid).map((s) => s.name).join(', '))}</b> пише:\n${esc(text)}`);
      const f = formOf(await c.getTutor(env, kids[0].tutor_id));
      return json({ ok: true, msg: f ? `Передав ${T(f).dat}.` : 'Передав.' });
    }

    if (!t) return json({ ok: false, msg: 'Ця дія лише для репетитора.' }, 403);
    const own = async () => { const s = Number.isInteger(id) ? await c.getStudent(env, id) : null; return s && s.tutor_id === t.id ? s : null; };

    if (a === 'pay') {
      const s = await own(), n = int(body.n);
      if (!s || !n || n < -20 || n > 40) return json({ ok: false, msg: 'Не вийшло записати.' });
      // Once per tap: the app sends a one-off id with each tap. An older app without it gets a 3-second guard per student and amount.
      const rid = typeof body.rid === 'string' && /^[\w-]{6,40}$/.test(body.rid) ? body.rid : '';
      const claim = rid
        ? await env.DB.prepare('INSERT OR IGNORE INTO kv(k, v) VALUES(?, ?)').bind(`tap:app:${uid}:${rid}`, String(now)).run()
        : await env.DB.prepare('INSERT INTO kv(k, v) VALUES(?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v WHERE CAST(kv.v AS INTEGER) < ?').bind(`tap:app:${uid}:${s.id}:${n}`, String(now), now - 3000).run();
      if (!claim.meta.changes) return json({ ok: true, msg: 'Цю оплату вже записано.' });
      const upd = await c.pay(env, c.accountId(s), n, n < 0 ? 'fix' : null);
      return json({ ok: true, msg: `${s.pair && s.pair_mode === 'shared' ? 'Рахунок пари' : s.name}: ${n > 0 ? '+' : ''}${n} ур. Тепер ${c.balanceText(upd)}.`, paid: n > 0 });
    }
    if (a === 'add') {
      // «Без постійного часу»: no days and hours at all; the student books lessons.
      const flex = body.flex === true;
      const name = String(body.name ?? '').replace(/[,\n<>]/g, ' ').trim().slice(0, 40), slots = flex ? [] : readSlots(body.slots), price = int(body.price);
      if (!name || !slots || !(price >= 0 && price <= 100000)) return json({ ok: false, msg: 'Потрібні ім\'я, хоча б один день із часом (або «Без постійного часу») і ціна.' });
      const dur = body.dur === undefined || body.dur === null ? t.dur : int(body.dur);
      if (!DURS.includes(dur)) return json({ ok: false, msg: bot.durError });
      const icon = body.icon ?? '';
      if (!okIcon(icon)) return json({ ok: false, msg: 'Такої іконки нема. Обери зі списку.' });
      const bd = readBdayBody(body.bday);
      if (bd === false) return json({ ok: false, msg: 'День народження пиши як 14.03 або 14.03.2012.' });
      // «Перший разовий урок» of a student without a weekly time: checked before anything is saved.
      const first = flex ? firstOf(body.first) : null;
      if (first && !(await c.fitsAt(env, t, first, dur, now))) return json({ ok: false, msg: 'Перший разовий урок: цей час зайнятий, минув або поза робочими годинами. Обери інший або залиш порожнім.' });
      const r = await bot.addStudentFull(env, t, { name, slots, price, dur, icon }, now);
      if (!r.ok) return json({ ok: false, msg: r.msg.replace(/<[^>]+>/g, '') });
      const note = String(body.note ?? '').trim().slice(0, 200);
      if (note || bd) await env.DB.prepare('UPDATE students SET note = ?, bday = ? WHERE tutor_id = ? AND code = ?').bind(note, bd || null, t.id, r.code).run();
      let firstMsg = '';
      if (first) {
        const made = await env.DB.prepare('SELECT * FROM students WHERE tutor_id = ? AND code = ?').bind(t.id, r.code).first<c.Student>();
        const x = made ? await c.addExtra(env, t, made, first, false, now) : null;
        firstMsg = x?.ok ? ` Перший разовий урок: ${label(first)}.` : ' Перший разовий урок не вийшло записати, додай його в картці учня.';
      }
      return json({ ok: true, msg: `Додав: ${name}.${firstMsg} Посилання для учня є в його картці.`, link: /https:\S+/.exec(r.msg)?.[0] });
    }
    if (a === 'edit') {
      const s = await own();
      if (!s) return json({ ok: false, msg: 'Нема такого учня.' });
      const name = String(body.name ?? s.name).replace(/[,\n<>]/g, ' ').trim().slice(0, 40) || s.name, price = int(body.price ?? s.price);
      if (name.toLowerCase() !== s.name.toLowerCase() && (await c.studentsOf(env, t.id)).some((x) => x.id !== s.id && x.name.toLowerCase() === name.toLowerCase()))
        return json({ ok: false, msg: `Учень «${name}» уже є. Щоб не плутати, додай прізвище або літеру.` });
      if (!(price >= 0 && price <= 100000)) return json({ ok: false, msg: 'Ціна має бути числом.' });
      const dur = body.dur === undefined || body.dur === null ? c.durOf(s, t) : int(body.dur), icon = body.icon === undefined ? s.icon ?? '' : body.icon;
      if (!DURS.includes(dur)) return json({ ok: false, msg: bot.durError });
      if (!okIcon(icon)) return json({ ok: false, msg: 'Такої іконки нема. Обери зі списку.' });
      const flex = body.flex === true;
      const slots = flex || body.slots === undefined ? null : readSlots(body.slots);
      if (!flex && body.slots !== undefined && !slots) return json({ ok: false, msg: 'Потрібен хоча б один день із часом, або увімкни «Без постійного часу».' });
      const bd = body.bday === undefined ? s.bday : readBdayBody(body.bday);
      if (bd === false) return json({ ok: false, msg: 'День народження пиши як 14.03 або 14.03.2012.' });
      // In a pair with one account the price is the pair's and lives on the account holder.
      const acc = c.accountId(s);
      await env.DB.batch([
        env.DB.prepare('UPDATE students SET name = ?, note = ?, icon = ?, bday = ? WHERE id = ?').bind(name, String(body.note ?? s.note ?? '').trim().slice(0, 200), icon, bd || null, s.id),
        ...(body.price === undefined ? [] : [env.DB.prepare('UPDATE students SET price = ? WHERE id = ?').bind(price, acc)]),
      ]);
      const cur = (await c.regularOf(env, s.id)).map((r) => `${r.weekday}:${r.time_min}`).join();
      // A student without a weekly time may get a one-off lesson from the same form.
      const first = flex ? firstOf(body.first) : null;
      if (first && !(await c.fitsAt(env, t, first, dur, now))) return json({ ok: false, msg: 'Разовий урок: цей час зайнятий, минув або поза робочими годинами. Обери інший або залиш порожнім.' });
      const firstText = async () => { if (!first) return ''; const x = await c.addExtra(env, t, { ...s, dur: dur === t.dur ? null : dur }, first, false, now); return x.ok ? ` Разовий урок: ${label(first)}.` : ` Разовий урок не записав: ${x.msg.replace(/<[^>]+>/g, '')}`; };
      if (flex && cur) {
        const r = await bot.makeFlexible(env, t, { ...s, name }, now);
        if (r.ok && dur !== c.durOf(s, t)) await bot.setStudentDur(env, t, s, dur, now);
        return json({ ok: r.ok, msg: r.ok ? `Зберіг. ${name} тепер без постійного часу: майбутні уроки за розкладом прибрав, разові й перенесені лишились. Учня попередив.${await firstText()}` : `Ім'я, ціну й помітку зберіг, а розклад ні. ${r.msg.replace(/<[^>]+>/g, '')}` });
      }
      if (slots && slots.map((x) => `${x.day}:${x.time}`).join() !== cur) {
        const r = await bot.reschedule(env, t, { ...s, name }, slots, now, dur);
        return json({ ok: r.ok, msg: r.ok ? 'Зберіг. Новий розклад уже діє, учня попередив.' : `Ім'я, ціну й помітку зберіг, а розклад ні. ${r.msg.replace(/<[^>]+>/g, '')}` });
      }
      if (dur !== c.durOf(s, t)) {
        const r = await bot.setStudentDur(env, t, s, dur, now);
        return json({ ok: r.ok, msg: r.ok ? `Зберіг. Нова тривалість діє для наступних уроків.${await firstText()}` : `Ім'я, ціну й помітку зберіг, а тривалість ні. ${r.msg.replace(/<[^>]+>/g, '')}` });
      }
      return json({ ok: true, msg: `Зберіг.${await firstText()}` });
    }
    if (a === 'del') { const s = await own(); return s ? json({ ok: true, msg: await bot.removeStudent(env, s, formOf(t)) }) : json({ ok: false, msg: 'Нема такого учня.' }); }
    if (a === 'debt') {
      const r = await bot.remindDebtors(env, t, Number.isInteger(id) ? id : 0);
      return json({ ok: true, msg: `Нагадав: ${r.sent}.${r.missed.length ? ` Не підключені до бота: ${r.missed.join(', ')}.` : ''}` });
    }
    if (a === 'absent') {
      const ds = int(body.ds);
      if (!(ds >= dayStart(now, 0) && ds <= dayStart(now, 14)) || dayStart(ds, 0) !== ds) return json({ ok: false, msg: 'Не той день.' });
      return json({ ok: true, msg: (await c.markAbsent(env, t, ds, now)).replace(/<[^>]+>/g, '') });
    }
    if (a === 'undo') { const r = await c.undoLesson(env, id, t.id, now); return json({ ...r, msg: r.msg.replace(/<[^>]+>/g, '') }); }
    if (a === 'noshow') { const r = await c.noShow(env, id, t.id, now); return json({ ...r, msg: r.msg.replace(/<[^>]+>/g, '') }); }
    if (a === 'force') { const r = await c.forceMoveNotify(env, id, t.id, now); return json({ ...r, msg: r.msg.replace(/<[^>]+>/g, '') }); }
    if (a === 'set' && body.key === 'hours') return json(await bot.setHours(env, t, body.val));
    if (a === 'set' && body.key === 'form') return json(await bot.setForm(env, t, String(body.val)));
    if (a === 'set') return json(await bot.setOption(env, t, String(body.key), int(body.val), now));
    if (a === 'extra') {
      // Any minute inside the working hours works (the free-range sheet offers 15 and 30 minute steps), as long as nothing overlaps.
      const s = await own(), ts = int(body.ts);
      if (!s || !(await c.fitsAt(env, t, ts, c.durOf(s, t), now))) return json({ ok: false, msg: 'Цей час уже зайнятий.' });
      const r = await c.addExtra(env, t, s, ts, !!body.both && !!s.pair, now);
      return json({ ...r, msg: r.msg.replace(/<[^>]+>/g, '') });
    }
    const plain = (r: c.Result) => json({ ok: r.ok, msg: r.msg.replace(/<[^>]+>/g, '') });
    if (a === 'one') return plain(await c.holdWithOne(env, id, t.id, now));
    if (a === 'pair') {
      const s = await own(), o = Number.isInteger(int(body.with)) ? await c.getStudent(env, int(body.with)) : null;
      if (!s || !o || o.tutor_id !== t.id || (body.mode !== 'each' && body.mode !== 'shared')) return json({ ok: false, msg: 'Обери другого учня і як вони платять.' });
      return plain(await bot.makePair(env, t, s, o, body.mode, now));
    }
    if (a === 'unpair') { const s = await own(); return s ? plain(await bot.unpair(env, t, s, now)) : json({ ok: false, msg: 'Нема такого учня.' }); }
    if (a === 'gap') {
      // How long the free time at `ts` is and who could get it: connected students whose lesson fits.
      const ts = int(body.ts), gap = await c.gapAt(env, t, ts, now);
      const linked = new Set((await env.DB.prepare('SELECT DISTINCT c.student_id FROM contacts c JOIN students s ON s.id = c.student_id WHERE s.tutor_id = ? AND s.active = 1').bind(t.id).all<{ student_id: number }>()).results.map((x) => x.student_id));
      return json({ ok: true, gap, when: c.whenAt(ts), ids: (await c.studentsOf(env, t.id)).filter((s) => linked.has(s.id) && c.durOf(s, t) <= gap).map((s) => s.id) });
    }
    if (a === 'window') {
      const sids = Array.isArray(body.sids) ? body.sids.map(int).filter((x: number) => Number.isInteger(x)) : null;
      if (sids && !sids.length) return json({ ok: false, msg: 'Обери хоча б одного учня.' });
      return plain(await c.offerWindow(env, t, int(body.ts), sids, now));
    }
    if (a === 'withdraw') return plain(await c.withdrawOffer(env, id, t.id));
    if (a === 'offer') return plain(await c.confirmOffer(env, id, !!body.yes, t.id, now));
  }
  return json({ error: 'not found' }, 404);
}
