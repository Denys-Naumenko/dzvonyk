// The Mini App talks to these two endpoints. Every call proves who it is with Telegram's signed initData.
import * as c from './core';
import { dayStart, hm, label, minutesOf, parts, DAY_SHORT } from './time';
import { Env } from './tg';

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

export async function handleApi(env: Env, req: Request, path: string): Promise<Response> {
  const now = Date.now();
  const uid = await verifyInitData(req.headers.get('x-init-data') ?? '', env.BOT_TOKEN, now);
  if (!uid) return json({ error: 'Відкрий це вікно з чату з ботом.' }, 401);
  const t = await c.getTutor(env, uid);

  if (path === '/api/state') {
    const kids = await c.studentsOfContact(env, uid);
    // Someone who pressed Start as a tutor by mistake but is really a parent sees the student screen.
    if (t && !(kids.length && !(await c.studentsOf(env, t.id)).length)) {
      const lessons = await c.lessonsOfTutor(env, t.id, now - t.dur * 60000, dayStart(now, 7));
      const moves = await c.pendingMoves(env, t.id);
      const free = await c.freeFor(env, t, now, 7);
      const days: unknown[] = [];
      for (let n = 0; n < 7; n++) {
        const ds = dayStart(now, n), de = dayStart(now, n + 1), p = parts(ds);
        const items = [
          ...lessons.filter((l) => l.start_ts >= ds && l.start_ts < de).map((l) => ({ ts: l.start_ts, t: hm(minutesOf(l.start_ts)), name: l.sname, kind: 'lesson', id: l.id })),
          ...moves.filter((m) => m.new_ts >= ds && m.new_ts < de).map((m) => ({ ts: m.new_ts, t: hm(minutesOf(m.new_ts)), name: `${m.sname}, чекає «так»`, kind: 'wait', id: m.lesson_id })),
          ...free.filter((f) => f >= ds && f < de).map((f) => ({ ts: f, t: hm(minutesOf(f)), name: 'вільно', kind: 'free', id: 0 })),
        ].sort((a, b) => a.ts - b.ts);
        days.push({ d: DAY_SHORT[p.wd], date: `${p.d}.${String(p.m).padStart(2, '0')}`, items });
      }
      const students: unknown[] = [];
      for (const s of await c.studentsOf(env, t.id)) students.push({ id: s.id, name: s.name, sched: await c.schedText(env, s.id), price: s.price, balance: s.balance, note: s.note ?? '' });
      return json({ role: 'tutor', dur: t.dur, days, students });
    }
    const mine = kids;
    if (!mine.length) return json({ role: 'none' });
    const students: unknown[] = [];
    for (const s of mine) {
      const ls = await c.lessonsOfStudent(env, s.id, now);
      students.push({ name: s.name, balance: s.balance, price: s.price, lessons: ls.map((l) => ({ id: l.id, when: label(l.start_ts), moved: l.start_ts !== l.origin_ts })) });
    }
    return json({ role: 'student', students });
  }

  if (path === '/api/act' && req.method === 'POST') {
    const body: any = await req.json().catch(() => ({}));
    const id = +body.id;
    if (body.a === 'cancel') return json(await c.cancelLesson(env, id, uid, now));
    if (body.a === 'slots') {
      const l = await c.getLesson(env, id);
      if (!l || (l.tutor_id !== uid && !(await c.isContact(env, uid, l.student_id)))) return json({ slots: [] });
      const tutor = (await c.getTutor(env, l.tutor_id))!;
      return json({ slots: (await c.freeFor(env, tutor, now, 7, l.id)).map((ts) => ({ ts, when: label(ts) })) });
    }
    if (body.a === 'move') {
      const l = await c.getLesson(env, id);
      if (!l) return json({ ok: false, msg: 'Цього уроку вже нема.' });
      const own = (await c.studentsOfContact(env, uid)).some((s) => s.id === l.student_id);
      if (l.tutor_id !== uid && !own) return json({ ok: false, msg: 'Це не твій урок.' }, 403);
      return json(await c.requestMove(env, id, +body.ts, l.tutor_id === uid ? 'tutor' : 'student', now));
    }
    if (body.a === 'pay' && t) {
      const s = await c.getStudent(env, id);
      if (!s || s.tutor_id !== t.id) return json({ ok: false, msg: 'Нема такого учня.' }, 403);
      await c.pay(env, id, Math.max(-20, Math.min(20, +body.n || 0)));
      return json({ ok: true, msg: 'Записав.' });
    }
  }
  return json({ error: 'not found' }, 404);
}
