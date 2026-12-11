// D1 query budget: Workers Free allows 50 queries per invocation (a batch counts as one). Each scenario must stay at 40 or below.
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { handleApi } from '../src/api';
import { handleUpdate } from '../src/bot';
import { cron, materialize } from '../src/core';
import { localToUtc } from '../src/time';
import { Call, countQueries, fakeTelegram, makeDb } from './d1-shim';

const LIMIT = 40;
const at = (d: number, h: number, mi = 0) => localToUtc(2026, 12, d, h * 60 + mi); // 2026-12-14 is a Monday
const calls: Call[] = [];
let env: any;
const seen: Record<string, number> = {};
const q = async (sql: string, ...a: unknown[]) => (await env.DB.prepare(sql).bind(...a).all()).results as any[];
const msg = (text: string, from: number) => handleUpdate(env, { message: { message_id: 1, text, from: { id: from, first_name: 'T' }, chat: { id: from, type: 'private' } } });
const tap = (data: string, from: number, mid = 7) => handleUpdate(env, { callback_query: { id: 'q', data, from: { id: from }, message: { message_id: mid, chat: { id: from } } } });
function initData(id: number) {
  const user = JSON.stringify({ id, first_name: 'T' }), auth = String(Math.floor(Date.now() / 1000));
  const key = createHmac('sha256', 'WebAppData').update('t').digest();
  const hash = createHmac('sha256', key).update([`auth_date=${auth}`, `user=${user}`].sort().join('\n')).digest('hex');
  return new URLSearchParams({ auth_date: auth, user, hash }).toString();
}
const api = (path: string, uid: number) => handleApi(env, new Request(`https://x${path}`, { headers: { 'x-init-data': initData(uid) } }), path.split('?')[0]);
async function budget(name: string, f: () => Promise<unknown>) {
  const n = await countQueries(env.DB, f);
  seen[name] = n;
  expect.soft(n, `${name}: ${n} D1 queries`).toBeLessThanOrEqual(LIMIT);
  return n;
}

const NAMES = ['Олександра', 'Максим', 'Анастасія', 'Вероніка', 'Дмитро', 'Богдана', 'Святослав', 'Катерина', 'Ярослава', 'Владислав', 'Єлизавета', 'Станіслав',
  'Мирослава', 'Христина', 'Олександр', 'Софія', 'Тимофій', 'Соломія', 'Вікторія', 'Ростислав', 'Анна', 'Даниїл', 'Ангеліна', 'Євгенія', 'Захар', 'Тарас', 'Ілля', 'Марта', 'Назар', 'Злата'];

/** A tutor with 30 students and 60 weekly slots (hours 9..17 every day), two pairs, contacts, offers, a pending move and some history. */
async function seedTutor(tid: number, now: number) {
  await q("INSERT INTO tutors(id, name) VALUES(?, 'T')", tid);
  const ids: number[] = [];
  for (let i = 0; i < 30; i++) {
    await q('INSERT INTO students(tutor_id, name, price, code, balance) VALUES(?,?,?,?,?)', tid, NAMES[i], 400 + i * 10, `c${tid}x${i}`, i % 5 === 0 ? -2 : 3);
    ids.push((await q('SELECT MAX(id) id FROM students'))[0].id);
  }
  for (let i = 0; i < 30; i++) {
    // Members 1 and 3 copy the slots of 0 and 2: they are pairs.
    const src = i === 1 ? 0 : i === 3 ? 2 : i;
    for (const k of [2 * src, 2 * src + 1]) await q('INSERT INTO regular(student_id, weekday, time_min) VALUES(?,?,?)', ids[i], (k % 7) + 1, (9 + Math.floor(k / 7)) * 60);
    await q('INSERT INTO contacts(tg_id, student_id) VALUES(?, ?)', tid * 1000 + i, ids[i]);
    if (i % 4 === 0) await q('INSERT INTO contacts(tg_id, student_id) VALUES(?, ?)', tid * 1000 + 500 + i, ids[i]);
  }
  await q("UPDATE students SET pair = ?, pair_mode = 'each' WHERE id = ?", ids[1], ids[0]);
  await q("UPDATE students SET pair = ?, pair_mode = 'each' WHERE id = ?", ids[0], ids[1]);
  await q("UPDATE students SET pair = ?, pair_mode = 'shared' WHERE id = ?", ids[3], ids[2]);
  await q("UPDATE students SET pair = ?, pair_mode = 'shared' WHERE id = ?", ids[2], ids[3]);
  await q("UPDATE students SET bday = '12-14' WHERE id = ?", ids[5]);
  await materialize(env, now, tid);
  // History: two held lessons a week back for everyone, a payment each.
  for (let i = 0; i < 30; i++) {
    for (const d of [7, 8]) await q("INSERT INTO lessons(tutor_id, student_id, origin_ts, start_ts, status, dur) VALUES(?,?,?,?, 'done', 60)", tid, ids[i], at(d, 9 + (i % 8)), at(d, 9 + (i % 8)));
    await q('INSERT INTO payments(student_id, n, ts) VALUES(?, 4, ?)', ids[i], at(8, 12));
  }
  const [l] = await q("SELECT id FROM lessons WHERE student_id = ? AND status = 'planned' ORDER BY start_ts DESC LIMIT 1", ids[10]);
  await q("INSERT INTO moves(lesson_id, new_ts, by, created) VALUES(?, ?, 'student', ?)", l.id, at(19, 20), now);
  for (const h of [19, 20]) await q("INSERT INTO offers(tutor_id, ts, gap, created) VALUES(?, ?, 60, ?)", tid, at(18, h), now);
  await q("INSERT INTO offers(tutor_id, ts, gap, status, sid, kind, dur, created) VALUES(?, ?, 60, 'claimed', ?, 'extra', 60, ?)", tid, at(17, 20), ids[12], now);
  return ids;
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at(14, 7));
  vi.stubGlobal('fetch', fakeTelegram(calls));
  env = { DB: await makeDb(), BOT_TOKEN: 't', WEBHOOK_SECRET: 's', TG_API: 'http://tg', PUBLIC_URL: 'https://dzv.test' };
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  console.log('D1 queries per invocation:\n' + Object.entries(seen).map(([k, v]) => `  ${String(v).padStart(3)}  ${k}`).join('\n'));
});

describe('D1 queries per invocation stay under the Workers Free limit', () => {
  const T = 1, PARENT = 9000;
  let ids: number[] = [];
  it('Mini App for a tutor with 30 students, 2 pairs and offers; for a parent of 3', async () => {
    ids = await seedTutor(T, Date.now());
    for (const i of [5, 6, 7]) await q('INSERT INTO contacts(tg_id, student_id) VALUES(?, ?)', PARENT, ids[i]);
    let r: any;
    await budget('/api/state tutor, 30 students', async () => { r = await (await api('/api/state', T)).json(); });
    expect(r.role).toBe('tutor');
    expect(r.students).toHaveLength(30);
    expect(r.students.every((s: any) => s.slots.length === 2 && s.sched && s.joined >= 1)).toBe(true);
    await budget('/api/state parent of 3', async () => { r = await (await api('/api/state', PARENT)).json(); });
    expect(r.students).toHaveLength(3);
    await budget('/api/month', async () => { r = await (await api('/api/month', T)).json(); });
    expect(r.days.length).toBeGreaterThan(27);
    await budget('/api/stats tutor', async () => { r = await (await api('/api/stats', T)).json(); });
    await budget('/api/stats parent of 3', async () => { r = await (await api('/api/stats', PARENT)).json(); });
    expect(r.students).toHaveLength(3);
  });
  it('week text and export', async () => {
    await budget('Тиждень', () => msg('Тиждень', T));
    await budget('Сьогодні', () => msg('Сьогодні', T));
    await budget('Учні', () => msg('Учні', T));
    await budget('Гроші', () => msg('Гроші', T));
    await budget('Експорт', () => msg('Експорт', T));
    await budget('«Нагадати боржникам»', () => tap('debt', T));
    const n = calls.length;
    await budget('window offered to all 30', () => tap(`wa:${at(15, 20) / 60000}`, T));
    expect(calls.slice(n).filter((c) => /звільнилось місце/.test(c.body.text ?? '')).length).toBeGreaterThanOrEqual(30);
  });
  it('cron for this tutor: reminders, digest, a 1-hour reminder, wrap-up', async () => {
    vi.setSystemTime(at(14, 7, 50));
    await budget('cron 07:50 (first run, day-before reminders)', () => cron(env, Date.now()));
    vi.setSystemTime(at(14, 8, 0));
    await budget('cron 08:00 digest', () => cron(env, Date.now()));
    vi.setSystemTime(at(14, 15, 55));
    await budget('cron 15:55 hour reminders', () => cron(env, Date.now()));
    vi.setSystemTime(at(14, 20, 30));
    await budget('cron 20:30 wrap-up', () => cron(env, Date.now()));
    vi.setSystemTime(at(14, 20, 40));
    await budget('cron 20:40 nothing due', () => cron(env, Date.now()));
  });
  it('«мене не буде» on a day with 12 lessons', async () => {
    // Wednesday 16.12: move 12 lessons onto it.
    const ds = at(16, 0);
    const rows = await q("SELECT id FROM lessons WHERE tutor_id = ? AND status = 'planned' AND start_ts >= ? AND start_ts < ? ORDER BY start_ts", T, ds, at(17, 0));
    expect(rows.length).toBeGreaterThanOrEqual(8);
    // Eight weekly lessons stand on Wednesday 10..17; four lessons of Thursday move to the free 9, 18, 19 and 20 o'clock.
    const more = await q("SELECT id FROM lessons WHERE tutor_id = ? AND status = 'planned' AND pair IS NULL AND start_ts >= ? ORDER BY start_ts LIMIT 4", T, at(17, 0));
    for (const [k, r] of more.entries()) await q('UPDATE lessons SET start_ts = ? WHERE id = ?', at(16, [9, 18, 19, 20][k]), r.id);
    const n = (await q("SELECT COUNT(*) n FROM lessons WHERE tutor_id = ? AND status = 'planned' AND start_ts >= ? AND start_ts < ?", T, ds, at(17, 0)))[0].n;
    expect(n).toBeGreaterThanOrEqual(12);
    vi.setSystemTime(at(14, 21, 0));
    await budget('«у середу мене не буде» (question)', () => msg('у середу мене не буде', T));
    const sent = calls.length;
    await budget(`«так, написати», ${n} lessons`, () => tap(`ab:${ds / 60000}`, T));
    expect(calls.slice(sent).filter((c) => c.method !== 'answerCallbackQuery').length).toBeGreaterThan(10);
  });
  it('adding 15 students in one message; importing 30 from a timetable', async () => {
    const T2 = 2, T3 = 3;
    await q("INSERT INTO tutors(id, name) VALUES(?, 'T2'), (?, 'T3')", T2, T3);
    const add = NAMES.slice(0, 15).map((n, i) => `${n}, ${['пн', 'вт', 'ср', 'чт', 'пт'][i % 5]} ${10 + Math.floor(i / 5)}:00, 400`).join('\n');
    await budget('15 students in one message', () => msg(add, T2));
    expect((await q('SELECT COUNT(*) n FROM students WHERE tutor_id = ?', T2))[0].n).toBe(15);
    const tt = NAMES.map((n, i) => `${['Пн', 'Вт', 'Ср', 'Чт', 'Пт'][i % 5]} ${9 + Math.floor(i / 5)}:00 ${n} 450`).join('\n');
    await budget('timetable of 30: preview', () => msg(tt, T3));
    await budget('timetable of 30: «Так, додати всіх»', () => tap('imp:y', T3));
    expect((await q('SELECT COUNT(*) n FROM students WHERE tutor_id = ?', T3))[0].n).toBe(30);
    expect((await q("SELECT COUNT(DISTINCT student_id) n FROM lessons WHERE tutor_id = ? AND status = 'planned'", T3))[0].n).toBe(30);
  });
});

describe('cron with many tutors', () => {
  it('stays within the query budget and the message budget, and catches up on the next runs without losing anyone', async () => {
    const { CRON_TG } = await import('../src/core');
    env = { ...env, DB: await makeDb() };
    const N = 45;
    for (let i = 0; i < N; i++) {
      const tid = 100 + i;
      await q("INSERT INTO tutors(id, name) VALUES(?, 'T')", tid);
      await q("INSERT INTO students(tutor_id, name, price, code) VALUES(?, 'Марк', 400, ?)", tid, `m${tid}`);
      const [s] = await q('SELECT MAX(id) id FROM students');
      await q('INSERT INTO regular(student_id, weekday, time_min) VALUES(?, 1, ?)', s.id, 18 * 60);
      await q('INSERT INTO contacts(tg_id, student_id) VALUES(?, ?)', 10000 + tid, s.id);
    }
    await materialize(env, at(14, 7, 0));
    const digests = new Map<number, number>(), reminders = new Map<number, number>();
    // 06:00: 45 day-before reminders are due, 40 fit. 08:00: the other 5 and 35 digests. 08:10: the last 10 digests.
    for (const [h, mi] of [[6, 0], [8, 0], [8, 10], [8, 20]]) {
      vi.setSystemTime(at(14, h, mi));
      const n = calls.length;
      await budget(`cron ${N} tutors ${h}:${String(mi).padStart(2, '0')}`, () => cron(env, Date.now()));
      const out = calls.slice(n);
      expect(out.length, 'Telegram calls in one run').toBeLessThanOrEqual(CRON_TG);
      for (const c of out) {
        const to = +c.body.chat_id, text = c.body.text ?? c.body.caption ?? '';
        if (/Доброго ранку/.test(text)) digests.set(to, (digests.get(to) ?? 0) + 1);
        if (/нагадую про урок/.test(text)) reminders.set(to, (reminders.get(to) ?? 0) + 1);
      }
    }
    expect(digests.size).toBe(N);
    expect([...digests.values()].every((v) => v === 1)).toBe(true);
    expect(reminders.size).toBe(N);
    expect([...reminders.values()].every((v) => v === 1)).toBe(true);
    vi.setSystemTime(at(14, 8, 40));
    const n = calls.length;
    await budget(`cron ${N} tutors, nothing due`, () => cron(env, Date.now()));
    expect(calls.length).toBe(n);
  });
});
