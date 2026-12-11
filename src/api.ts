// The Mini App talks to these two endpoints. Every call proves who it is with Telegram's signed initData.
import * as c from './core';
import * as bot from './bot';
import { atDay, dayStart, hm, label, localToUtc, minutesOf, parts, DAY_SHORT } from './time';
import { botUsername, Env, esc, send } from './tg';
import { DURS, ICONS, okIcon } from './logic';
import { Agg, RANKS, Row, studentStats, tutorStats, weekStart, WEEKS } from './stats';

const enc = new TextEncoder();
async function hmac(key: ArrayBuffer | Uint8Array, data: string) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(data));
}

export async function verifyInitData(initData: string, token: string, now: number): Promise<number | null> {
  const p = new URLSearchParams(initData);
  const hash = p.get('hash');
  if (!hash) return null;
  p.delete('hash');
  const str = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const sig = await hmac(await hmac(enc.encode('WebAppData'), token), str);
  const hex = [...new Uint8Array(sig)].map((x) => x.toString(16).padStart(2, '0')).join('');
  if (hex !== hash || now / 1000 - +(p.get('auth_date') ?? 0) > 86400) return null;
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
  const lessons = c.notOver(await c.lessonsOfTutor(env, t.id, now - 120 * 60000, dayStart(now, 7)), now);
  const moves = await c.pendingMoves(env, t.id);
  const free = await c.freeFor(env, t, now, 7);
  const hours = c.hoursOfTutor(t);
  const days: unknown[] = [];
  for (let n = 0; n < 7; n++) {
    const ds = dayStart(now, n), de = dayStart(now, n + 1), p = parts(ds);
    const items = [
      ...lessons.filter((l) => l.start_ts >= ds && l.start_ts < de).map((l) => ({
        ts: l.start_ts, t: hm(minutesOf(l.start_ts)), name: l.sname, icon: l.icon, dur: l.dur, kind: 'lesson', id: l.id, started: l.start_ts <= now,
        moved: l.start_ts !== l.origin_ts && !l.extra, extra: !!l.extra, absent: !!l.absent, confirmed: !!l.confirmed, asks: moves.some((m) => m.lesson_id === l.id) })),
      ...moves.filter((m) => m.new_ts >= ds && m.new_ts < de).map((m) => ({ ts: m.new_ts, t: hm(minutesOf(m.new_ts)), name: `${m.sname}, чекає «так»`, icon: m.icon, dur: m.dur, kind: 'wait', id: m.lesson_id })),
      ...free.filter((f) => f >= ds && f < de).map((f) => ({ ts: f, t: hm(minutesOf(f)), name: 'вільно', kind: 'free', id: 0 })),
    ].sort((a, b) => a.ts - b.ts);
    days.push({ d: DAY_SHORT[p.wd], date: `${p.d}.${String(p.m).padStart(2, '0')}`, md: `${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`, ds, off: !hours[p.wd], items });
  }
  const bot_ = await botUsername(env);
  const students: unknown[] = [];
  const list = await c.studentsOf(env, t.id);
  for (const s of list) {
    const joined = await env.DB.prepare('SELECT COUNT(*) n FROM contacts WHERE student_id = ?').bind(s.id).first<{ n: number }>();
    students.push({ id: s.id, name: s.name, icon: s.icon ?? '', dur: c.durOf(s, t), sched: await c.schedText(env, s.id), slots: (await c.regularOf(env, s.id)).map((r) => ({ day: r.weekday, time: r.time_min })),
      price: s.price, balance: s.balance, note: s.note ?? '', joined: joined?.n ?? 0, link: `https://t.me/${bot_}?start=${s.code}` });
  }
  const p = parts(now), monthStart = dayStart(now, 1 - p.d);
  // A lesson the student skipped is charged, so it counts like a held one.
  const m = await env.DB.prepare("SELECT COUNT(*) n, COALESCE(SUM(s.price), 0) sum FROM lessons l JOIN students s ON s.id = l.student_id WHERE l.tutor_id = ? AND l.status IN ('done', 'noshow') AND l.start_ts >= ?").bind(t.id, monthStart).first<{ n: number; sum: number }>();
  return {
    role: 'tutor', now, name: t.name, dur: t.dur, days, students,
    pending: moves.map((x) => ({ id: x.id, lesson: x.lesson_id, name: x.sname, icon: x.icon, from: label(x.start_ts), to: label(x.new_ts), by: x.by })),
    recent: (await c.recentDone(env, t.id, now)).map((l) => ({ id: l.id, name: l.sname, icon: l.icon, when: label(l.start_ts), status: l.status })),
    money: { month: MONTHS[p.m], done: m?.n ?? 0, earned: m?.sum ?? 0, debt: list.filter((s) => s.balance < 0).reduce((a, s) => a - s.balance * s.price, 0) },
    settings: { deadline_h: t.deadline_h, dur: t.dur, work_start: t.work_start, work_end: t.work_end, remind_day: t.remind_day, hours }, opts: bot.OPTS,
    durs: DURS, icons: ICONS,
  };
}

/** One calendar month: real lessons where they exist, the weekly schedule projected onto later days. */
async function monthState(env: Env, t: c.Tutor, now: number, off: number) {
  const p = parts(now), idx = p.y * 12 + (p.m - 1) + off, y = Math.floor(idx / 12), mo = (idx % 12) + 1;
  const first = localToUtc(y, mo, 1, 0), nextIdx = idx + 1, last = localToUtc(Math.floor(nextIdx / 12), (nextIdx % 12) + 1, 1, 0);
  const rows = (await env.DB.prepare(
    `SELECT l.start_ts ts, l.status, l.absent, s.name, COALESCE(s.icon, '') icon FROM lessons l JOIN students s ON s.id = l.student_id
     WHERE l.tutor_id = ? AND l.status IN ('planned', 'done', 'noshow') AND l.start_ts >= ? AND l.start_ts < ? ORDER BY l.start_ts`).bind(t.id, first, last).all<{ ts: number; status: string; absent: number; name: string; icon: string }>()).results;
  const reg = (await env.DB.prepare(
    "SELECT r.weekday, r.time_min, s.name, COALESCE(s.icon, '') icon FROM regular r JOIN students s ON s.id = r.student_id WHERE s.tutor_id = ? AND s.active = 1 ORDER BY r.time_min").bind(t.id).all<{ weekday: number; time_min: number; name: string; icon: string }>()).results;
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
  for (const s of kids) {
    const ls = await c.lessonsOfStudent(env, s.id, now);
    const moves = (await c.pendingMoves(env, s.tutor_id)).filter((m) => m.student_id === s.id);
    const done = (await env.DB.prepare("SELECT start_ts ts, status FROM lessons WHERE student_id = ? AND status IN ('done', 'noshow') ORDER BY start_ts DESC LIMIT 8").bind(s.id).all<{ ts: number; status: string }>()).results;
    const pays = (await env.DB.prepare('SELECT n, ts FROM payments WHERE student_id = ? ORDER BY ts DESC LIMIT 8').bind(s.id).all<{ n: number; ts: number }>()).results;
    const tutor = await c.getTutor(env, s.tutor_id);
    students.push({
      id: s.id, name: s.name, icon: s.icon ?? '', icons: ICONS, dur: tutor ? c.durOf(s, tutor) : s.dur, tutor: tutor?.name ?? '', balance: s.balance, price: s.price, sched: await c.schedText(env, s.id),
      lessons: ls.map((l) => {
        const mv = moves.find((m) => m.lesson_id === l.id);
        return { id: l.id, ts: l.start_ts, when: label(l.start_ts), dur: l.dur, moved: l.start_ts !== l.origin_ts && !l.extra, extra: !!l.extra, absent: !!l.absent, confirmed: !!l.confirmed,
          pending: mv ? { id: mv.id, to: label(mv.new_ts), mine: mv.by === 'student' } : null };
      }),
      history: [...done.map((d) => d.status === 'noshow'
        ? { ts: d.ts, text: `Урок ${label(d.ts)}, учня не було`, n: -1, kind: 'noshow' }
        : { ts: d.ts, text: `Урок ${label(d.ts)}`, n: -1, kind: 'lesson' }),
      ...pays.map((x) => ({ ts: x.ts, text: x.n > 0 ? `Оплата, ${label(x.ts).slice(3, 8)}` : `Виправлення, ${label(x.ts).slice(3, 8)}`, n: x.n, kind: 'pay' }))]
        .sort((a, b) => b.ts - a.ts).slice(0, 10),
    });
  }
  return { role: 'student', now, students };
}

/** Statistics: three queries for a tutor, one per child for a student, each over a bounded range or grouped per student. */
async function tutorStatsOf(env: Env, t: c.Tutor, now: number) {
  const from = dayStart(weekStart(now), -7 * (WEEKS - 1)), to = dayStart(weekStart(now), 7);
  const LDUR = 'COALESCE(l.dur, s.dur, t.dur)', J = 'FROM lessons l JOIN students s ON s.id = l.student_id JOIN tutors t ON t.id = l.tutor_id';
  const rows = (await env.DB.prepare(`SELECT l.student_id, l.start_ts, ${LDUR} dur, l.status ${J} WHERE l.tutor_id = ? AND l.status IN ('planned', 'done', 'noshow') AND l.start_ts >= ? AND l.start_ts < ?`)
    .bind(t.id, from, to).all<Row>()).results;
  const aggs = (await env.DB.prepare(`SELECT l.student_id sid, s.name, COALESCE(s.icon, '') icon, s.active, MIN(l.start_ts) first, SUM(l.status = 'done') done, SUM(l.status = 'noshow') noshow, SUM(${LDUR}) min
    ${J} WHERE l.tutor_id = ? AND l.status IN ('done', 'noshow') GROUP BY l.student_id`).bind(t.id).all<Agg & { active: number }>()).results;
  const allMin = aggs.reduce((a, x) => a + x.min, 0);
  return { ...tutorStats(rows, aggs.filter((a) => a.active), allMin, now), ranks: RANKS };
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
    if (a === 'cancel') return json(await c.cancelLesson(env, id, uid, now));
    if (a === 'slots' && body.sid !== undefined) {
      // Free hours for a one-off lesson of this student, with the student's own length.
      const s = t ? await c.getStudent(env, int(body.sid)) : null;
      if (!t || !s || s.tutor_id !== t.id) return json({ slots: [] });
      return json({ slots: (await c.freeFor(env, t, now, 14, 0, 0, c.durOf(s, t))).map((ts) => ({ ts, when: label(ts) })) });
    }
    if (a === 'slots') {
      const l = await c.getLesson(env, id);
      if (!l || (l.tutor_id !== uid && !(await c.isContact(env, uid, l.student_id)))) return json({ slots: [] });
      const tutor = (await c.getTutor(env, l.tutor_id))!;
      return json({ slots: (await c.freeFor(env, tutor, now, 10, l.id, l.absent ? dayStart(l.start_ts, 0) : 0, l.dur)).map((ts) => ({ ts, when: label(ts) })) });
    }
    if (a === 'move') {
      const l = await c.getLesson(env, id);
      if (!l) return json({ ok: false, msg: 'Цього уроку вже нема.' });
      if (l.tutor_id !== uid && !(await c.isContact(env, uid, l.student_id))) return json({ ok: false, msg: 'Це не твій урок.' }, 403);
      return json(await c.requestMove(env, id, +body.ts, l.tutor_id === uid ? 'tutor' : 'student', now));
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
    if (a === 'say' && !t && kids.length) {
      const text = String(body.text ?? '').trim().slice(0, 1000);
      if (!text) return json({ ok: false, msg: 'Напиши хоч слово.' });
      for (const tid of [...new Set(kids.map((s) => s.tutor_id))])
        await send(env, tid, `<b>${esc(kids.filter((s) => s.tutor_id === tid).map((s) => s.name).join(', '))}</b> пише:\n${esc(text)}`);
      return json({ ok: true, msg: 'Передав репетитору.' });
    }

    if (!t) return json({ ok: false, msg: 'Ця дія лише для репетитора.' }, 403);
    const own = async () => { const s = Number.isInteger(id) ? await c.getStudent(env, id) : null; return s && s.tutor_id === t.id ? s : null; };

    if (a === 'pay') {
      const s = await own(), n = int(body.n);
      if (!s || !n || n < -20 || n > 40) return json({ ok: false, msg: 'Не вийшло записати.' });
      const upd = await c.pay(env, s.id, n);
      return json({ ok: true, msg: `${s.name}: ${n > 0 ? '+' : ''}${n} ур. Тепер ${c.balanceText(upd)}.`, paid: n > 0 });
    }
    if (a === 'add') {
      const name = String(body.name ?? '').replace(/[,\n<>]/g, ' ').trim().slice(0, 40), slots = readSlots(body.slots), price = int(body.price);
      if (!name || !slots || !(price >= 0 && price <= 100000)) return json({ ok: false, msg: 'Потрібні ім\'я, хоча б один день із часом і ціна.' });
      const dur = body.dur === undefined || body.dur === null ? t.dur : int(body.dur);
      if (!DURS.includes(dur)) return json({ ok: false, msg: bot.durError });
      const icon = body.icon ?? '';
      if (!okIcon(icon)) return json({ ok: false, msg: 'Такої іконки нема. Обери зі списку.' });
      const msg = await bot.addStudentCore(env, t, { name, slots, price, dur, icon }, now);
      if (!msg.startsWith('Додав')) return json({ ok: false, msg: msg.replace(/<[^>]+>/g, '') });
      const note = String(body.note ?? '').trim().slice(0, 200);
      if (note) await env.DB.prepare('UPDATE students SET note = ? WHERE tutor_id = ? AND code = ?').bind(note, t.id, /start=(\w+)/.exec(msg)?.[1] ?? '').run();
      return json({ ok: true, msg: `Додав: ${name}. Посилання для учня є в його картці.`, link: /https:\S+/.exec(msg)?.[0] });
    }
    if (a === 'edit') {
      const s = await own();
      if (!s) return json({ ok: false, msg: 'Нема такого учня.' });
      const name = String(body.name ?? s.name).replace(/[,\n<>]/g, ' ').trim().slice(0, 40) || s.name, price = int(body.price ?? s.price);
      if (!(price >= 0 && price <= 100000)) return json({ ok: false, msg: 'Ціна має бути числом.' });
      const dur = body.dur === undefined || body.dur === null ? c.durOf(s, t) : int(body.dur), icon = body.icon === undefined ? s.icon ?? '' : body.icon;
      if (!DURS.includes(dur)) return json({ ok: false, msg: bot.durError });
      if (!okIcon(icon)) return json({ ok: false, msg: 'Такої іконки нема. Обери зі списку.' });
      const slots = body.slots === undefined ? null : readSlots(body.slots);
      if (body.slots !== undefined && !slots) return json({ ok: false, msg: 'Потрібен хоча б один день із часом.' });
      await env.DB.prepare('UPDATE students SET name = ?, price = ?, note = ?, icon = ? WHERE id = ?').bind(name, price, String(body.note ?? s.note ?? '').trim().slice(0, 200), icon, s.id).run();
      const cur = (await c.regularOf(env, s.id)).map((r) => `${r.weekday}:${r.time_min}`).join();
      if (slots && slots.map((x) => `${x.day}:${x.time}`).join() !== cur) {
        const r = await bot.reschedule(env, t, { ...s, name }, slots, now, dur);
        return json({ ok: r.ok, msg: r.ok ? 'Зберіг. Новий розклад уже діє, учня попередив.' : `Ім'я, ціну й помітку зберіг, а розклад ні. ${r.msg.replace(/<[^>]+>/g, '')}` });
      }
      if (dur !== c.durOf(s, t)) {
        const r = await bot.setStudentDur(env, t, s, dur, now);
        return json({ ok: r.ok, msg: r.ok ? 'Зберіг. Нова тривалість діє для наступних уроків.' : `Ім'я, ціну й помітку зберіг, а тривалість ні. ${r.msg.replace(/<[^>]+>/g, '')}` });
      }
      return json({ ok: true, msg: 'Зберіг.' });
    }
    if (a === 'del') { const s = await own(); return s ? json({ ok: true, msg: await bot.removeStudent(env, s) }) : json({ ok: false, msg: 'Нема такого учня.' }); }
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
    if (a === 'set') return json(await bot.setOption(env, t, String(body.key), int(body.val), now));
    if (a === 'extra') {
      const s = await own(), ts = int(body.ts);
      if (!s || !(await c.freeFor(env, t, now, 14, 0, 0, c.durOf(s, t))).includes(ts)) return json({ ok: false, msg: 'Цей час уже зайнятий.' });
      const ins = (origin: number) => env.DB.prepare('INSERT OR IGNORE INTO lessons(tutor_id, student_id, origin_ts, start_ts, extra, r24, dur) VALUES(?,?,?,?,1,?,?)').bind(t.id, s.id, origin, ts, ts - now < 86400000 ? 1 : 0, c.durOf(s, t)).run();
      if (!(await ins(ts)).meta.changes && !(await ins(ts + 1000)).meta.changes) return json({ ok: false, msg: 'Не вдалося додати.' });
      await c.notifyStudent(env, s.id, `<b>${esc(s.name)}</b>: додатковий урок <b>${label(ts)}</b>.`);
      return json({ ok: true, msg: `Додав разовий урок: ${s.name}, ${label(ts)}.` });
    }
  }
  return json({ error: 'not found' }, 404);
}
