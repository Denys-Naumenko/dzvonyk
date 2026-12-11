// Students without a weekly time («без постійного часу»): adding, switching both ways, booking a lesson, limits, privacy, query budget.
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { handleApi } from '../src/api';
import { handleUpdate } from '../src/bot';
import { cron, exportCsv, getTutor } from '../src/core';
import { parseFlex, parseStudent } from '../src/logic';
import { localToUtc } from '../src/time';
import { Call, countQueries, fakeTelegram, makeDb } from './d1-shim';

const T = 1, MARK_KID = 501, OLIA_KID = 502, STRANGER = 503;
const calls: Call[] = [];
let env: any;
const at = (d: number, h: number, mi = 0) => localToUtc(2026, 12, d, h * 60 + mi); // 2026-12-14 is a Monday
const q = async (sql: string, ...a: unknown[]) => (await env.DB.prepare(sql).bind(...a).all()).results as any[];
async function msg(text: string, from = T) {
  const n = calls.length;
  await handleUpdate(env, { message: { message_id: 1, text, from: { id: from, first_name: 'T' }, chat: { id: from, type: 'private' } } });
  return calls.slice(n);
}
async function tap(data: string, from = T) {
  const n = calls.length;
  await handleUpdate(env, { callback_query: { id: 'q', data, from: { id: from }, message: { message_id: 7, chat: { id: from } } } });
  return calls.slice(n);
}
const texts = (cs: Call[], chat = T) => cs.filter((c) => +c.body.chat_id === chat && (c.body.text || c.body.caption)).map((c) => c.body.text ?? c.body.caption).join('\n');
const alert = (cs: Call[]) => cs.find((c) => c.method === 'answerCallbackQuery')?.body.text ?? '';
const keys = (cs: Call[]) => cs.flatMap((c) => c.body.reply_markup?.inline_keyboard?.flat() ?? []).map((x: any) => x.callback_data as string);
function initData(id: number) {
  const user = JSON.stringify({ id, first_name: 'T' }), auth = String(Math.floor(Date.now() / 1000));
  const key = createHmac('sha256', 'WebAppData').update('t').digest();
  const hash = createHmac('sha256', key).update([`auth_date=${auth}`, `user=${user}`].sort().join('\n')).digest('hex');
  return new URLSearchParams({ auth_date: auth, user, hash }).toString();
}
const state = async (uid: number) => (await handleApi(env, new Request('https://x/api/state', { headers: { 'x-init-data': initData(uid) } }), '/api/state')).json() as Promise<any>;
const act = async (uid: number, body: unknown) => (await handleApi(env, new Request('https://x/api/act', { method: 'POST', headers: { 'x-init-data': initData(uid) }, body: JSON.stringify(body) }), '/api/act')).json() as Promise<any>;
const sid = async (name: string) => (await q('SELECT id FROM students WHERE name = ? AND active = 1', name))[0].id as number;
const code = async (name: string) => (await q('SELECT code FROM students WHERE name = ?', name))[0].code as string;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at(14, 7));
  vi.stubGlobal('fetch', fakeTelegram(calls));
  env = { DB: await makeDb(), BOT_TOKEN: 't', WEBHOOK_SECRET: 's', TG_API: 'http://tg', PUBLIC_URL: 'https://dzv.test' };
  await tap('role:t');
});
afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('parsing', () => {
  it('a name and a price is a student without a weekly time', () => {
    expect(parseStudent('Марк, 450')).toEqual({ name: 'Марк', slots: [], price: 450 });
    expect(parseStudent('Марія К, 450, 90 хв')).toEqual({ name: 'Марія К', slots: [], price: 450, dur: 90 });
    expect(parseStudent('Марк, вт 16:00, 450')?.slots).toHaveLength(1);
    expect(parseStudent('Марк, вт 16:00')).toBeNull();
    expect(parseStudent('16:00, 450')).toBeNull();
    expect(parseStudent('купити 3 зошити, 450')).toBeNull();
    expect(parseFlex('Марк без розкладу')).toBe('марк');
    expect(parseFlex('Марію К без постійного часу')).toBe('марію к');
    expect(parseFlex('Марк без уроку')).toBeNull();
  });
});

describe('adding and switching', () => {
  it('chat: one line, with a length, and inside a multi-line add next to normal lines', async () => {
    let out = texts(await msg('Марк, 450'));
    expect(out).toMatch(/Додав: <b>Марк<\/b>, без постійного часу, 450 грн за урок\./);
    expect(out).toMatch(/обиратиме сам/);
    out = texts(await msg('Оля, вт 10:00, 500\nДана, 400, 90 хв'));
    expect(out).toMatch(/Додав: <b>Оля<\/b>, вт 10:00, 500/);
    expect(out).toMatch(/Додав: <b>Дана<\/b>, без постійного часу, 400 грн за урок, 90 хв/);
    expect(await q("SELECT r.* FROM regular r JOIN students s ON s.id = r.student_id WHERE s.name IN ('Марк', 'Дана')")).toHaveLength(0);
    expect(await q("SELECT * FROM lessons l JOIN students s ON s.id = l.student_id WHERE s.name = 'Марк'")).toHaveLength(0);
  });
  it('every tutor view shows «без постійного часу», never an empty schedule', async () => {
    await msg(`/start ${await code('Марк')}`, MARK_KID);
    await msg(`/start ${await code('Оля')}`, OLIA_KID);
    const list = (await msg('Учні')).flatMap((c) => c.body.reply_markup?.inline_keyboard?.flat() ?? []).map((x: any) => x.text).join('\n');
    expect(list).toMatch(/Марк 🔀/);
    expect(list).not.toMatch(/Оля 🔀/);
    const card = texts(await tap(`st:${await sid('Марк')}`));
    expect(card).toMatch(/без постійного часу · 450 грн · 60 хв/);
    const st = await state(T);
    const m = st.students.find((s: any) => s.name === 'Марк');
    expect([m.flex, m.sched, m.slots]).toEqual([true, '', []]);
    const e = await exportCsv(env, (await getTutor(env, T))!, Date.now());
    expect(e.students).toMatch(/Марк;без постійного часу;450;/);
    for (const w of ['Тиждень', 'Сьогодні', 'Гроші']) expect(texts(await msg(w))).not.toMatch(/undefined|, ,/);
    // A connected flexible student and a parent get the booking button.
    const kid = await msg('/start', MARK_KID);
    expect(texts(kid, MARK_KID)).toMatch(/Постійного часу нема/);
    expect(keys(kid)).toContain(`bk:${await sid('Марк')}`);
    const ks = await state(MARK_KID);
    expect([ks.students[0].flex, ks.students[0].book.lead, ks.students[0].book.max]).toEqual([true, 12, 3]);
  });
  it('Mini App: add with the toggle, no day needed; without the toggle a day is still required', async () => {
    let r = await act(T, { a: 'add', name: 'Ліна', price: 500, flex: true });
    expect(r.ok).toBe(true);
    expect(await q("SELECT r.* FROM regular r JOIN students s ON s.id = r.student_id WHERE s.name = 'Ліна'")).toHaveLength(0);
    r = await act(T, { a: 'add', name: 'Зоя', price: 500, slots: [] });
    expect(r.ok).toBe(false);
  });
  it('switching to flexible keeps one-off and moved lessons, removes the weekly ones ahead; and back again', async () => {
    await msg('Тарас, ср 12:00 пт 12:00, 400');
    const ta = await sid('Тарас');
    await msg('додай Тарасу урок у суботу о 12');
    // One weekly lesson is moved by hand: it was agreed for a date and stays.
    const [mv] = await q("SELECT id, start_ts FROM lessons WHERE student_id = ? AND extra = 0 ORDER BY start_ts LIMIT 1", ta);
    await q('UPDATE lessons SET start_ts = ? WHERE id = ?', mv.start_ts + 3600000, mv.id);
    const before = await q("SELECT * FROM lessons WHERE student_id = ? AND status = 'planned'", ta);
    const out = texts(await msg('Тарас без розкладу'));
    expect(out).toMatch(/Тарас тепер без постійного часу/);
    expect(out).toMatch(new RegExp(`Прибрав уроків за розкладом попереду: ${before.length - 2}`));
    const after = await q("SELECT extra, start_ts != origin_ts moved FROM lessons WHERE student_id = ? AND status = 'planned' ORDER BY start_ts", ta);
    expect(after).toHaveLength(2);
    expect(after.every((l) => l.extra || l.moved)).toBe(true);
    expect(await q('SELECT * FROM regular WHERE student_id = ?', ta)).toHaveLength(0);
    expect(texts(await msg('Тарас без розкладу'))).toMatch(/і так без постійного часу/);
    expect(texts(await msg('Тарас тепер ср 15:00'))).toMatch(/ср 15:00/);
    expect((await q('SELECT * FROM regular WHERE student_id = ?', ta))).toHaveLength(1);
    // Mini App both ways.
    expect((await act(T, { a: 'edit', id: ta, name: 'Тарас', price: 400, flex: true })).ok).toBe(true);
    expect(await q('SELECT * FROM regular WHERE student_id = ?', ta)).toHaveLength(0);
    expect((await act(T, { a: 'edit', id: ta, name: 'Тарас', price: 400, slots: [{ day: 4, time: 780 }] })).ok).toBe(true);
    expect((await state(T)).students.find((s: any) => s.id === ta).sched).toBe('чт 13:00');
  });
});

describe('booking', () => {
  let mark = 0, ola = 0, dana = 0, tueSlot = 0;
  it('the student picks a day, then an hour, from the free hours only, with the minimum notice', async () => {
    mark = await sid('Марк'); ola = await sid('Оля'); dana = await sid('Дана');
    let cs = await tap(`bk:${mark}`, MARK_KID);
    expect(texts(cs, MARK_KID)).toMatch(/обери день уроку \(60 хв\)\. Обрати урок можна щонайменше за 12 год/);
    const days = keys(cs).filter((k) => k.startsWith('bd:'));
    expect(days.length).toBeGreaterThan(5);
    // Monday 07:00 with 12 h notice: nothing today before 19:00.
    const slotsApi = (await act(MARK_KID, { a: 'bookslots', sid: mark })).slots.map((x: any) => x.ts);
    expect(Math.min(...slotsApi)).toBeGreaterThanOrEqual(at(14, 19));
    expect(Math.max(...slotsApi)).toBeLessThan(at(28, 0));
    expect(slotsApi).not.toContain(at(15, 10)); // Olia's lesson on Tuesday
    cs = await tap(`bd:${mark}:${at(15, 0) / 60000}`, MARK_KID);
    const hours = keys(cs).filter((k) => k.startsWith('bs:'));
    expect(hours).not.toContain(`bs:${mark}:${at(15, 10) / 60000}`);
    tueSlot = at(15, 14);
    expect(hours).toContain(`bs:${mark}:${tueSlot / 60000}`);
  });
  it('a request holds the hour; the tutor gets Так/Ні; a double tap is harmless; a second student is refused', async () => {
    let cs = await tap(`bs:${mark}:${tueSlot / 60000}`, MARK_KID);
    expect(texts(cs, MARK_KID)).toMatch(/Запит на урок .*надіслано/);
    expect(texts(cs)).toMatch(/<b>Марк<\/b> хоче урок <b>вт 15\.12 о 14:00<\/b> \(60 хв\)/);
    const yes = keys(cs).find((k) => k.startsWith('wy:'))!;
    expect(yes).toBeTruthy();
    cs = await tap(`bs:${mark}:${tueSlot / 60000}`, MARK_KID);
    expect(texts(cs, MARK_KID)).toMatch(/уже надіслано/);
    expect(await q("SELECT * FROM offers WHERE kind = 'book' AND status = 'claimed'")).toHaveLength(1);
    // The hour is held: not offered to others, refused when tried, not free for a move either.
    expect((await act(T, { a: 'bookslots', sid: dana })).slots).toEqual([]); // the tutor is no contact: 403
    await q('INSERT INTO contacts(tg_id, student_id) VALUES(?, ?)', 504, dana);
    expect((await act(504, { a: 'bookslots', sid: dana })).slots.map((x: any) => x.ts)).not.toContain(tueSlot);
    expect(alert(await tap(`bs:${dana}:${tueSlot / 60000}`, 504))).toMatch(/зайнятий/);
    expect((await state(T)).days[1].items.some((i: any) => i.kind === 'free' && i.ts === tueSlot)).toBe(false);
    expect((await state(T)).bookings).toEqual([expect.objectContaining({ name: 'Марк', dur: 60 })]);
    // «Так»: a normal one-off lesson; a second «Так» does nothing.
    cs = await tap(yes);
    expect(texts(cs, MARK_KID)).toMatch(/записав тебе на разовий урок <b>вт 15\.12 14:00<\/b>, урок підтверджено/);
    expect(texts(await tap(yes))).toMatch(/уже закрито/);
    const l = await q("SELECT * FROM lessons WHERE student_id = ? AND status = 'planned'", mark);
    expect(l).toHaveLength(1);
    expect([l[0].start_ts, l[0].extra, l[0].dur]).toEqual([tueSlot, 1, 60]);
    expect(texts(await tap(`bs:${mark}:${tueSlot / 60000}`, MARK_KID), MARK_KID)).toMatch(/уже надіслано/);
  });
  it('after «Так» it is any lesson: reminders with «Буду», charged when it ends', async () => {
    vi.setSystemTime(at(14, 15));
    let cs: Call[] = [];
    const n = calls.length;
    await cron(env, Date.now());
    cs = calls.slice(n);
    expect(texts(cs, MARK_KID)).toMatch(/нагадую про урок вт 15\.12 14:00/);
    expect(keys(cs).some((k) => k.startsWith('ok:'))).toBe(true);
    vi.setSystemTime(at(15, 15, 10));
    await cron(env, Date.now());
    expect((await q('SELECT balance FROM students WHERE id = ?', mark))[0].balance).toBe(-1);
    expect((await q('SELECT status FROM lessons WHERE student_id = ?', mark))[0].status).toBe('done');
  });
  it('«Ні» frees the hour and tells the family', async () => {
    const ts = at(17, 15);
    let cs = await tap(`bs:${mark}:${ts / 60000}`, MARK_KID);
    const no = keys(cs).find((k) => k.startsWith('wn:'))!;
    cs = await tap(no);
    expect(texts(cs, MARK_KID)).toMatch(/урок не підтверджено: чт 17\.12 15:00/);
    expect(keys(cs)).toContain(`bk:${mark}`);
    expect((await act(MARK_KID, { a: 'bookslots', sid: mark })).slots.map((x: any) => x.ts)).toContain(ts);
    expect(await q("SELECT * FROM lessons WHERE student_id = ? AND start_ts = ?", mark, ts)).toHaveLength(0);
  });
  it('two students tap the same hour at the same moment: one wins, the other gets a clear refusal', async () => {
    const ts = at(18, 11);
    const [a, b] = await Promise.all([act(MARK_KID, { a: 'book', sid: mark, ts }), act(504, { a: 'book', sid: dana, ts })]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect((a.ok ? b : a).msg).toMatch(/зайнят/);
    expect(await q("SELECT * FROM offers WHERE kind = 'book' AND status = 'claimed' AND ts = ?", ts)).toHaveLength(1);
    await q("UPDATE offers SET status = 'closed' WHERE kind = 'book' AND status = 'claimed'");
  });
  it('limits: 3 waiting, minimum notice, 14 days, the past, invented hours', async () => {
    const now = Date.now();
    for (const h of [10, 11, 12]) expect((await act(MARK_KID, { a: 'book', sid: mark, ts: at(21, h) })).ok).toBe(true);
    const r = await act(MARK_KID, { a: 'book', sid: mark, ts: at(21, 13) });
    expect([r.ok, r.msg]).toEqual([false, expect.stringMatching(/вже 3 запити/)]);
    const v = await tap(`bk:${mark}`, MARK_KID);
    expect(texts(v, MARK_KID)).toMatch(/уже 3 запити чекають/);
    expect(keys(v).filter((k) => k.startsWith('bx:'))).toHaveLength(3);
    // Taking one back frees a place.
    const [w] = await q("SELECT id FROM offers WHERE sid = ? AND status = 'claimed' ORDER BY ts LIMIT 1", mark);
    expect((await act(STRANGER, { a: 'unbook', id: w.id })).ok).toBe(false);
    expect((await act(MARK_KID, { a: 'unbook', id: w.id })).ok).toBe(true);
    expect((await act(MARK_KID, { a: 'book', sid: mark, ts: now + 5 * 3600000 - (now % 3600000) })).msg).toMatch(/щонайменше за 12 год/);
    expect((await act(MARK_KID, { a: 'book', sid: mark, ts: at(30, 12) })).msg).toMatch(/14 днів/);
    expect((await act(MARK_KID, { a: 'book', sid: mark, ts: now - 3600000 })).msg).toMatch(/минув/);
    expect((await act(MARK_KID, { a: 'book', sid: mark, ts: at(22, 12, 7) })).msg).toMatch(/зайнятий/);
  });
  it('privacy and roles: strangers, the tutor, students with a weekly time and pairs cannot book', async () => {
    expect((await act(STRANGER, { a: 'book', sid: mark, ts: at(23, 12) })).ok).toBe(false);
    expect((await act(STRANGER, { a: 'bookslots', sid: mark })).slots).toEqual([]);
    expect(alert(await tap(`bk:${mark}`, STRANGER))).toMatch(/не твій/);
    expect(alert(await tap(`bs:${mark}:${at(23, 12) / 60000}`, STRANGER))).toMatch(/не твій/);
    expect((await act(OLIA_KID, { a: 'book', sid: ola, ts: at(23, 12) })).msg).toMatch(/постійний розклад/);
    expect(texts(await msg('/book', OLIA_KID), OLIA_KID)).toMatch(/постійний розклад/);
    const ks = JSON.stringify(await state(MARK_KID));
    expect(ks).not.toMatch(/Дана|Оля|Тарас/); // the free hours are bare times; no other names
    expect(texts(await msg('/book'))).toMatch(/для учнів без постійного часу/);
  });
  it('«мене не буде» blocks booking that day and closes its requests', async () => {
    const ts = at(24, 12);
    const r = await act(MARK_KID, { a: 'book', sid: mark, ts });
    expect(r.ok).toBe(true);
    const cs = calls.length;
    const out = (await act(T, { a: 'absent', ds: at(24, 0) })).msg;
    expect(out).toMatch(/без постійного часу \(1\) закрив/);
    expect(texts(calls.slice(cs), MARK_KID)).toMatch(/чт 24\.12 уроків не буде, тому запит на урок чт 24\.12 12:00 закрито/);
    const free = (await act(MARK_KID, { a: 'bookslots', sid: mark })).slots.map((x: any) => x.ts);
    expect(free.some((x: number) => x >= at(24, 0) && x < at(25, 0))).toBe(false);
  });
  it('an unanswered request closes when its hour comes, and the family is told', async () => {
    const [w] = await q("SELECT id, ts FROM offers WHERE sid = ? AND status = 'claimed' ORDER BY ts LIMIT 1", mark);
    vi.setSystemTime(w.ts + 60000);
    const n = calls.length;
    await cron(env, Date.now());
    expect(texts(calls.slice(n), MARK_KID)).toMatch(/закрито: відповіді не було вчасно/);
    expect((await q('SELECT status FROM offers WHERE id = ?', w.id))[0].status).toBe('closed');
  });
});

describe('query budget with 10 flexible students out of 30', () => {
  it('stays at 40 or below', async () => {
    vi.setSystemTime(at(14, 7));
    env = { ...env, DB: await makeDb() };
    await q("INSERT INTO tutors(id, name) VALUES(77, 'T')");
    for (let i = 0; i < 30; i++) {
      await q('INSERT INTO students(tutor_id, name, price, code) VALUES(77, ?, 400, ?)', `Учень${i}`, `b${i}`);
      const [s] = await q('SELECT MAX(id) id FROM students');
      if (i >= 10) for (const k of [2 * i, 2 * i + 1]) await q('INSERT INTO regular(student_id, weekday, time_min) VALUES(?,?,?)', s.id, (k % 7) + 1, (9 + Math.floor(k / 7) % 11) * 60);
      await q('INSERT INTO contacts(tg_id, student_id) VALUES(?, ?)', 7000 + i, s.id);
    }
    await cron(env, Date.now());
    const [f] = await q("SELECT id FROM students WHERE code = 'b0'");
    const seen: Record<string, number> = {};
    const count = async (name: string, fn: () => Promise<unknown>) => { seen[name] = await countQueries(env.DB, fn); };
    await count('/api/state tutor', () => state(77));
    await count('/api/state flexible student', () => state(7000));
    let slots: any[] = [];
    await count('bookslots', async () => { slots = (await act(7000, { a: 'bookslots', sid: f.id })).slots; });
    await count('chat «Обрати час уроку»', () => tap(`bk:${f.id}`, 7000));
    await count('chat day', () => tap(`bd:${f.id}:${at(16, 0) / 60000}`, 7000));
    await count('book', () => act(7000, { a: 'book', sid: f.id, ts: slots[0].ts }));
    const [o] = await q("SELECT id FROM offers WHERE kind = 'book'");
    await count('tutor «Так»', () => tap(`wy:${o.id}`, 77));
    await count('«Марк без розкладу»', () => msg('Учень15 без розкладу', 77));
    await count('Учні', () => msg('Учні', 77));
    await count('cron', () => cron(env, Date.now()));
    console.log('flex D1 queries:', JSON.stringify(seen));
    for (const [k, v] of Object.entries(seen)) expect.soft(v, k).toBeLessThanOrEqual(40);
  });
});
