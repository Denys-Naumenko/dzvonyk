// Regression tests for the day-one review: money, double taps, media from families, long previews, notes, duplicate names, getMe,
// the tutor keyboard of a parent, and the small ones.
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { handleApi } from '../src/api';
import { handleUpdate } from '../src/bot';
import { cron } from '../src/core';
import { splitText } from '../src/tg';
import { localToUtc } from '../src/time';
import { Call, fakeTelegram, makeDb } from './d1-shim';

const at = (d: number, h: number, mi = 0) => localToUtc(2026, 12, d, h * 60 + mi); // 2026-12-14 is a Monday
const calls: Call[] = [];
let env: any, getMeFails = false, mid = 100;
const q = async (sql: string, ...a: unknown[]) => (await env.DB.prepare(sql).bind(...a).all()).results as any[];
async function msg(text: string, from: number) {
  const n = calls.length;
  await handleUpdate(env, { message: { message_id: ++mid, text, from: { id: from, first_name: 'T' }, chat: { id: from, type: 'private' } } });
  return calls.slice(n);
}
async function media(m: Record<string, unknown>, from: number) {
  const n = calls.length;
  await handleUpdate(env, { message: { message_id: ++mid, from: { id: from, first_name: 'M' }, chat: { id: from, type: 'private' }, ...m } });
  return calls.slice(n);
}
async function tap(data: string, from: number, message: number = ++mid, markup?: unknown) {
  const n = calls.length;
  await handleUpdate(env, { callback_query: { id: 'q', data, from: { id: from }, message: { message_id: message, chat: { id: from }, reply_markup: markup } } });
  return calls.slice(n);
}
const texts = (cs: Call[], chat: number) => cs.filter((c) => +c.body.chat_id === chat && (c.body.text || c.body.caption)).map((c) => c.body.text ?? c.body.caption).join('\n');
const buttons = (cs: Call[]) => cs.flatMap((c) => c.body.reply_markup?.inline_keyboard?.flat() ?? []) as { text: string; callback_data: string }[];
const answers = (cs: Call[]) => cs.filter((c) => c.method === 'answerCallbackQuery').map((c) => c.body.text).join('\n');
const bal = async (name: string, tutor: number) => (await q('SELECT balance FROM students WHERE name = ? AND tutor_id = ?', name, tutor))[0].balance as number;
const sid = async (name: string, tutor: number) => (await q('SELECT id FROM students WHERE name = ? AND tutor_id = ?', name, tutor))[0].id as number;
async function tutor(id: number) {
  await tap('role:t', id);
}
function initData(id: number) {
  const user = JSON.stringify({ id }), auth = String(Math.floor(Date.now() / 1000));
  const key = createHmac('sha256', 'WebAppData').update('t').digest();
  const hash = createHmac('sha256', key).update([`auth_date=${auth}`, `user=${user}`].sort().join('\n')).digest('hex');
  return new URLSearchParams({ auth_date: auth, user, hash }).toString();
}
const act = async (uid: number, body: unknown) => (await handleApi(env, new Request('https://x/api/act', { method: 'POST', headers: { 'x-init-data': initData(uid) }, body: JSON.stringify(body) }), '/api/act')).json() as Promise<any>;
const state = async (uid: number) => (await handleApi(env, new Request('https://x/api/state', { headers: { 'x-init-data': initData(uid) } }), '/api/state')).json() as Promise<any>;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at(14, 7));
  const fake = fakeTelegram(calls);
  vi.stubGlobal('fetch', async (url: string, init: any) => {
    if (String(url).endsWith('/getMe') && getMeFails) return new Response(JSON.stringify({ ok: false, description: 'Bad Gateway' }));
    return fake(url, init);
  });
  env = { DB: await makeDb(), BOT_TOKEN: 't', WEBHOOK_SECRET: 's', TG_API: 'http://tg', PUBLIC_URL: 'https://dzv.test' };
});
afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('getMe failure (first thing in this isolate)', () => {
  it('is not cached as "bot" and never gives a t.me/bot link; the next try works', async () => {
    const T = 90;
    getMeFails = true;
    await tutor(T);
    let out = texts(await msg('Марк, пн 12:00, 450', T), T);
    expect(out).toMatch(/Додав: <b>Марк<\/b>/);
    expect(out).not.toMatch(/t\.me\/bot\?/);
    expect(out).toMatch(/Посилання для учня зараз не вийшло зробити/);
    getMeFails = false;
    out = texts(await msg('Оля, пн 14:00, 450', T), T);
    expect(out).toMatch(/https:\/\/t\.me\/dzv_test_bot\?start=\w+/);
  });
});

describe('money', () => {
  const T = 10, KID = 1100;
  beforeAll(async () => {
    await tutor(T);
    await msg('Марк, вт 16:00, 450', T);
    await msg('Ліза, ср 16:00, 450', T);
  });
  it('«Марк заплатив 4 000» is 4000 грн, offered as whole lessons with the rest said, never +4', async () => {
    for (const text of ['Марк заплатив 4 000', 'Марк заплатив 4 000 грн', 'Марк заплатив 4 000', 'Марк заплатив 4к', 'Марк заплатив 4 тис']) {
      const cs = await msg(text, T);
      expect(texts(cs, T), text).toMatch(/4000 грн за ціною 450 грн це <b>8 уроків<\/b>\. Залишок 400 грн не зараховано/);
      expect(buttons(cs).map((x) => x.callback_data)).toContain(`payc:${await sid('Марк', T)}:8`);
    }
    expect(await bal('Марк', T)).toBe(0);
    expect(texts(await msg('Марк заплатив 20 грн', T), T)).toMatch(/20 грн менше за ціну одного уроку \(450 грн\)/);
    expect(await bal('Марк', T)).toBe(0);
  });
  it('700 at 450 offers 1 lesson and says 250 грн are not counted; an exact sum has no rest', async () => {
    const cs = await msg('Марк заплатив 700', T);
    expect(texts(cs, T)).toMatch(/700 грн за ціною 450 грн це <b>1 урок<\/b>\. Залишок 250 грн не зараховано/);
    expect(buttons(cs)[0]).toMatchObject({ text: 'Так, +1 ур.' });
    expect(texts(await msg('Марк заплатив 3600', T), T)).toMatch(/це <b>8 уроків<\/b>\. Записати 8 ур\.\?/);
  });
  it('«Так, +k ур.» tapped twice credits once and removes the buttons', async () => {
    const data = buttons(await msg('Марк заплатив 1800', T))[0].callback_data, m = ++mid;
    let cs = await tap(data, T, m);
    const edit = cs.find((c) => c.method === 'editMessageText')!;
    expect(edit.body.text).toMatch(/Записав: Марк \+4 ур\. Тепер оплачено наперед: 4/);
    expect(edit.body.reply_markup).toBeUndefined();
    cs = await tap(data, T, m);
    expect(answers(cs)).toMatch(/вже записано/);
    expect(await bal('Марк', T)).toBe(4);
  });
  it('card buttons +1/+4/+8: one payment per card, the buttons go away; a fresh card pays again', async () => {
    const card = await tap(`st:${await sid('Марк', T)}`, T);
    const markup = card.find((c) => c.body.reply_markup)!.body.reply_markup;
    const plus4 = markup.inline_keyboard[0][1].callback_data, m = ++mid;
    let cs = await tap(plus4, T, m, markup);
    expect(texts(cs, T)).toMatch(/Записав: Марк \+4 ур\. Тепер оплачено наперед: 8/);
    const left = cs.find((c) => c.method === 'editMessageReplyMarkup')!.body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
    expect(left.some((d: string) => d.startsWith('pay:'))).toBe(false);
    expect(left.some((d: string) => d.startsWith('nt:'))).toBe(true);
    cs = await tap(plus4, T, m, markup);
    expect(answers(cs)).toMatch(/вже записано/);
    expect(await bal('Марк', T)).toBe(8);
    await tap(plus4, T, ++mid, markup);
    expect(await bal('Марк', T)).toBe(12);
  });
  it('Mini App pay: the same tap id twice records once, a new tap records again; an old app without ids gets a 3 s guard', async () => {
    const id = await sid('Ліза', T);
    expect((await act(T, { a: 'pay', id, n: 4, rid: 'tap0001' })).msg).toMatch(/\+4 ур/);
    expect((await act(T, { a: 'pay', id, n: 4, rid: 'tap0001' })).msg).toMatch(/вже записано/);
    expect(await bal('Ліза', T)).toBe(4);
    await act(T, { a: 'pay', id, n: 4, rid: 'tap0002' });
    expect(await bal('Ліза', T)).toBe(8);
    await act(T, { a: 'pay', id, n: 1 });
    await act(T, { a: 'pay', id, n: 1 });
    expect(await bal('Ліза', T)).toBe(9);
    vi.setSystemTime(Date.now() + 4000);
    await act(T, { a: 'pay', id, n: 1 });
    expect(await bal('Ліза', T)).toBe(10);
  });
  it('«баланс N» and «плюс/мінус» leave correction rows, so the history adds up; the family sees «Виправлення»', async () => {
    const id = await sid('Марк', T);
    await q('INSERT INTO contacts(tg_id, student_id) VALUES(?, ?)', KID, id);
    expect(texts(await msg('Марк баланс 5', T), T)).toMatch(/оплачено наперед: 5/);
    expect(texts(await msg('Марк плюс 2', T), T)).toMatch(/оплачено наперед: 7/);
    const rows = await q('SELECT n, kind FROM payments WHERE student_id = ? ORDER BY id', id);
    expect(rows.slice(-2)).toEqual([{ n: -7, kind: 'fix' }, { n: 2, kind: 'fix' }]);
    expect(rows.reduce((a, r) => a + r.n, 0)).toBe(7);
    const hist = (await state(KID)).students[0].history.filter((h: any) => h.kind === 'pay').map((h: any) => h.text.split(',')[0]);
    expect(hist.filter((x: string) => x === 'Виправлення')).toHaveLength(2);
  });
  it('works on a database without payments.kind (before the migration)', async () => {
    const T2 = 11;
    await tutor(T2);
    await msg('Іра, чт 16:00, 450', T2);
    env.DB.exec('ALTER TABLE payments RENAME TO payments_new; CREATE TABLE payments(id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL, n INTEGER NOT NULL, ts INTEGER NOT NULL);');
    try {
      expect(texts(await msg('Іра баланс 3', T2), T2)).toMatch(/оплачено наперед: 3/);
      expect(texts(await msg('Іра мінус 1', T2), T2)).toMatch(/оплачено наперед: 2/);
      expect(texts(await msg('Іра заплатив 4', T2), T2)).toMatch(/оплачено наперед: 6/);
      expect((await q('SELECT n FROM payments')).map((r) => r.n)).toEqual([3, -1, 4]);
    } finally { env.DB.exec('DROP TABLE payments; ALTER TABLE payments_new RENAME TO payments;'); }
  });
});

describe('media from families', () => {
  const T = 20, KID = 2100, STRANGER = 2199;
  beforeAll(async () => {
    await tutor(T);
    const code = /start=(\w+)/.exec(texts(await msg('Соня, пт 16:00, 450', T), T))![1];
    await msg(`/start ${code}`, KID);
  });
  it('a voice note, a photo with a caption, a sticker and a location reach the tutor under a line; the sender is told', async () => {
    for (const [m, what] of [[{ voice: { file_id: 'v' } }, 'голосове повідомлення'], [{ photo: [{ file_id: 'p' }], caption: 'домашка' }, 'фото'], [{ sticker: { file_id: 's' } }, 'стікер'], [{ location: { latitude: 1, longitude: 2 } }, 'геолокацію'], [{ document: { file_id: 'd' } }, 'файл']] as const) {
      const cs = await media(m, KID);
      expect(texts(cs, T)).toMatch(new RegExp(`<b>Соня</b> надсилає ${what}:`));
      const copy = cs.find((c) => c.method === 'copyMessage')!;
      expect(copy.body).toMatchObject({ chat_id: T, from_chat_id: KID, message_id: mid });
      expect(texts(cs, KID)).toMatch(/Передав\./);
    }
  });
  it('the tutor sending a photo is told text only; a stranger is told how to start', async () => {
    expect(texts(await media({ photo: [{ file_id: 'p' }] }, T), T)).toMatch(/розумію лише текст/);
    expect(texts(await media({ voice: { file_id: 'v' } }, STRANGER), STRANGER)).toMatch(/Натисни \/start/);
  });
});

describe('long import preview', () => {
  it('40 students and 12 bad lines go as several messages, each under the limit, tags whole, buttons on the last', async () => {
    const T = 30;
    await tutor(T);
    const names = Array.from({ length: 40 }, (_, i) => `${['Олександра', 'Максиміліан', 'Анастасія', 'Святослав'][i % 4]} Коваленко${String.fromCharCode(1072 + (i % 26))}${String.fromCharCode(1072 + Math.floor(i / 26))}`);
    const lines = names.map((n, i) => `${['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'][i % 7]} ${['Ср', 'Чт', 'Пт', 'Сб', 'Нд', 'Пн', 'Вт'][i % 7]} ${['Пт', 'Сб', 'Нд', 'Пн', 'Вт', 'Ср', 'Чт'][i % 7]} ${8 + Math.floor(i / 7) * 2}:${i % 2 ? '30' : '00'} ${n}`);
    for (let i = 0; i < 12; i++) lines.push(`купити крейду і ще щось довге, щоб рядок займав місце номер ${i}`);
    const cs = (await msg(lines.join('\n'), T)).filter((c) => c.method === 'sendMessage');
    expect(cs.length).toBeGreaterThan(1);
    for (const c of cs) {
      expect(c.body.text.length).toBeLessThanOrEqual(4096);
      expect((c.body.text.match(/<b>/g) ?? []).length).toBe((c.body.text.match(/<\/b>/g) ?? []).length);
      expect((c.body.text.match(/<code>/g) ?? []).length).toBe((c.body.text.match(/<\/code>/g) ?? []).length);
    }
    expect(cs.slice(0, -1).every((c) => !c.body.reply_markup)).toBe(true);
    expect(buttons(cs.slice(-1)).map((b) => b.callback_data)).toContain('imp:n');
  });
  it('splitText never cuts inside a tag', () => {
    const text = Array.from({ length: 300 }, (_, i) => `${i}. <b>Учень ${i}</b>: пн 10:00 · <code>450 грн</code>`).join('\n');
    const parts = splitText(text, 1000);
    expect(parts.join('\n')).toBe(text);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(1000);
    expect(parts.every((p) => !/<[^>]*$/.test(p))).toBe(true);
  });
  it('«Допомога» fits Telegram: every message is at most 4096 visible characters', async () => {
    const cs = (await msg('Допомога', 30)).filter((c) => c.method === 'sendMessage');
    for (const c of cs) expect(c.body.text.replace(/<[^>]+>/g, '').length).toBeLessThanOrEqual(4096);
    expect(cs.map((c) => c.body.text).join('\n')).toMatch(/Як працює Дзвоник[\s\S]*Екран «Дзвоник»/);
  });
});

describe('«Помітка» waiting state', () => {
  const T = 40;
  beforeAll(async () => { await tutor(T); await msg('Петро, пн 18:00, 400', T); });
  it('a command after «Помітка» stays a command', async () => {
    await tap(`nt:${await sid('Петро', T)}`, T);
    expect(texts(await msg('Петро заплатив 2', T), T)).toMatch(/Записав: Петро \+2 ур/);
    expect((await q('SELECT note FROM students WHERE name = ?', 'Петро'))[0].note).toBe('');
  });
  it('expires after 10 minutes', async () => {
    await tap(`nt:${await sid('Петро', T)}`, T);
    vi.setSystemTime(Date.now() + 11 * 60000);
    expect(texts(await msg('7 клас мама Ірина', T), T)).toMatch(/Не зрозумів/);
    expect((await q('SELECT note FROM students WHERE name = ?', 'Петро'))[0].note).toBe('');
  });
  it('still saves a note typed in time', async () => {
    await tap(`nt:${await sid('Петро', T)}`, T);
    expect(texts(await msg('7 клас, мама Ірина', T), T)).toMatch(/Помітку для Петро збережено/);
    expect((await q('SELECT note FROM students WHERE name = ?', 'Петро'))[0].note).toBe('7 клас, мама Ірина');
  });
});

describe('students with the same name', () => {
  const T = 50;
  beforeAll(async () => {
    await tutor(T);
    await msg('Марк, пн 10:00, 400', T);
    await msg('Марія К, пн 11:00, 400', T);
    await msg('Марія П, пн 12:00, 400', T);
    await msg('Марк Петренко, пн 13:00, 400', T);
  });
  it('an exact duplicate is refused with a hint, in one line and in a many-line message', async () => {
    // One line for an existing name asks «разовий чи постійний» instead (see one-off.test.ts); many lines keep the hint.
    expect(texts(await msg('Марк, вт 12:00, 300', T), T)).toMatch(/<b>Марк<\/b> уже є .*разовий, лише цього разу, чи постійний щовівторка\?/);
    const out = texts(await msg('марія к, ср 12:00, 300\nДіана, ср 13:00, 300', T), T);
    expect(out).toMatch(/марія к<\/b> не додав\. Учень «марія к» уже є/);
    expect(out).toMatch(/Додав: <b>Діана/);
    expect((await q("SELECT COUNT(*) n FROM students WHERE tutor_id = ? AND name = 'Марк'", T))[0].n).toBe(1);
  });
  it('commands take several words of a name', async () => {
    expect(texts(await msg('Марія К заплатила 3', T), T)).toMatch(/Записав: Марія К \+3 ур/);
    expect(texts(await msg('Марк Петренко ціна 500', T), T)).toMatch(/Нова ціна уроку Марк Петренко: <b>500 грн/);
    expect(texts(await msg('Марк заплатив 1', T), T)).toMatch(/Записав: Марк \+1 ур/);
  });
  it('an ambiguous name asks which one, and the answer runs the command for that one', async () => {
    let cs = await msg('Марія заплатила 2', T);
    expect(texts(cs, T)).toMatch(/«марія» підходить кільком учням/);
    const opts = buttons(cs).filter((b) => b.callback_data.startsWith('who:'));
    expect(opts.map((b) => b.text)).toEqual([expect.stringMatching(/^Марія К пн 11:00/), expect.stringMatching(/^Марія П пн 12:00/)]);
    cs = await tap(opts[1].callback_data, T);
    expect(texts(cs, T)).toMatch(/Записав: Марія П \+2 ур/);
    expect(await bal('Марія П', T)).toBe(2);
    expect(await bal('Марія К', T)).toBe(3);
    expect(answers(await tap(opts[1].callback_data, T))).toMatch(/неактуальне/);
    // «Марка» fits Марк and Марк Петренко: asked, not guessed.
    cs = await msg('перенеси Марка на середу о 15', T);
    expect(texts(cs, T)).toMatch(/підходить кільком/);
  });
});

describe('a parent who first tapped «Я репетитор»', () => {
  it('loses the tutor keyboard on joining, and its taps are not sent to the tutor', async () => {
    const T = 60, P = 6100;
    await tutor(T);
    const code = /start=(\w+)/.exec(texts(await msg('Оксана, сб 10:00, 400', T), T))![1];
    await tutor(P);
    let cs = await msg(`/start ${code}`, P);
    expect(cs.find((c) => +c.body.chat_id === P && /Тут розклад уроків/.test(c.body.text ?? ''))!.body.reply_markup).toEqual({ remove_keyboard: true });
    expect(texts(cs, T)).toMatch(/Оксана<\/b>: посилання відкрито/);
    cs = await msg(`/start ${code}`, P);
    expect(texts(cs, T)).toBe('');
    cs = await msg('Гроші', P);
    expect(texts(cs, T)).toBe('');
    expect(cs.some((c) => c.body.reply_markup?.remove_keyboard)).toBe(true);
    expect(texts(cs, P)).toMatch(/Оксана<\/b>, найближчі уроки/);
  });
});

describe('small ones', () => {
  it('the first digest of a tutor who joined in the afternoon is not «Доброго ранку»', async () => {
    const T = 70;
    vi.setSystemTime(at(15, 13, 0));
    await tutor(T);
    await msg('Ганна, вт 18:00, 400', T);
    vi.setSystemTime(at(15, 13, 10));
    const out = texts(await (async () => { const n = calls.length; await cron(env, Date.now()); return calls.slice(n); })(), T);
    expect(out).toMatch(/Добрий день!/);
    expect(out).not.toMatch(/Доброго ранку/);
  });
  it('the hour reminder says «через 20 хв» for a lesson 20 minutes away', async () => {
    const T = 71, KID = 7100;
    vi.setSystemTime(at(16, 9, 0));
    await tutor(T);
    const code = /start=(\w+)/.exec(texts(await msg('Яна, ср 9:20, 400', T), T))![1];
    await msg(`/start ${code}`, KID);
    const n = calls.length;
    await cron(env, Date.now());
    expect(texts(calls.slice(n), KID)).toMatch(/<b>Яна<\/b>: через 20 хв урок, ср 16\.12 09:20/);
  });
  it('«мене не буде» with no free hours sends no empty keyboard; a new schedule keeps the away mark; a late cancel there asks nothing', async () => {
    const T = 72, KID = 7200;
    vi.setSystemTime(at(14, 9, 0));
    await tutor(T);
    const code = /start=(\w+)/.exec(texts(await msg('Віра, ср 16:00, 400', T), T))![1];
    await msg(`/start ${code}`, KID);
    // Only Wednesday 16-17 is a working hour: nothing else is free.
    await q("UPDATE tutors SET hours = ? WHERE id = ?", JSON.stringify({ 1: null, 2: null, 3: [960, 1020], 4: null, 5: null, 6: null, 7: null }), T);
    let cs = await tap(`ab:${at(16, 0) / 60000}`, T);
    const toKid = cs.find((c) => +c.body.chat_id === KID)!;
    expect(toKid.body.text).toMatch(/Вільних годин найближчим часом нема/);
    expect(toKid.body.reply_markup).toBeUndefined();
    expect(texts(await msg('Віра тепер ср 17:00', T), T)).toMatch(/Новий постійний розклад/);
    const [l] = await q("SELECT id, absent FROM lessons WHERE tutor_id = ? AND status = 'planned' AND start_ts = ?", T, at(16, 17));
    expect(l.absent).toBe(1);
    vi.setSystemTime(at(16, 10, 0));
    cs = await tap(`cy:${l.id}`, KID);
    expect(texts(cs, T)).toMatch(/скасування уроку/);
    expect(texts(cs, T)).not.toMatch(/Рахувати/);
  });
  it('an expired move request is closed and whoever asked is told', async () => {
    const T = 73, KID = 7300;
    vi.setSystemTime(at(14, 9, 0));
    await tutor(T);
    const code = /start=(\w+)/.exec(texts(await msg('Тая, чт 16:00, 400', T), T))![1];
    await msg(`/start ${code}`, KID);
    const [l] = await q("SELECT id FROM lessons WHERE tutor_id = ? AND status = 'planned' ORDER BY start_ts LIMIT 1", T);
    await tap(`ms:${l.id}:${at(15, 17) / 60000}`, KID);
    expect((await q("SELECT status FROM moves WHERE lesson_id = ?", l.id))[0].status).toBe('pending');
    vi.setSystemTime(at(15, 17, 10));
    const n = calls.length;
    await cron(env, Date.now());
    expect((await q("SELECT status FROM moves WHERE lesson_id = ?", l.id))[0].status).toBe('declined');
    expect(texts(calls.slice(n), KID)).toMatch(/запит перенести урок чт 17\.12 16:00 на вт 15\.12 17:00 закрито: відповіді не було вчасно/);
  });
  it('«вт/чт 16:00 Марк» is a timetable line', async () => {
    const T = 74;
    await tutor(T);
    expect(texts(await msg('вт/чт 16:00 Марк 450\nпт 10:00 Оля 400', T), T)).toMatch(/<b>Марк<\/b>: вт 16:00, чт 16:00 · 450 грн/);
  });
});
