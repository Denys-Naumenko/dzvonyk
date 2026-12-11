import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { handleUpdate } from '../src/bot';
import { cron } from '../src/core';
import { localToUtc } from '../src/time';
import { Call, fakeTelegram, makeDb } from './d1-shim';

const TUTOR = 1, KID = 500;
const calls: Call[] = [];
let env: any;
const at = (d: number, h: number, mi = 0) => localToUtc(2026, 12, d, h * 60 + mi); // 2026-12-14 is a Monday
const q = async (sql: string, ...a: unknown[]) => (await env.DB.prepare(sql).bind(...a).all()).results as any[];
async function msg(text: string, from = TUTOR) {
  const n = calls.length;
  await handleUpdate(env, { message: { text, from: { id: from, first_name: 'T' }, chat: { id: from, type: 'private' } } });
  return calls.slice(n);
}
async function tap(data: string, from = TUTOR) {
  const n = calls.length;
  await handleUpdate(env, { callback_query: { id: 'q', data, from: { id: from }, message: { message_id: 7, chat: { id: from } } } });
  return calls.slice(n);
}
const texts = (cs: Call[], chat = TUTOR) => cs.filter((c) => c.body.chat_id === chat && (c.body.text || c.body.caption)).map((c) => c.body.text ?? c.body.caption).join('\n');
const buttons = (cs: Call[]) => cs.flatMap((c) => c.body.reply_markup?.inline_keyboard?.flat() ?? []);

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at(14, 7));
  vi.stubGlobal('fetch', fakeTelegram(calls));
  env = { DB: await makeDb(), BOT_TOKEN: 't', WEBHOOK_SECRET: 's', TG_API: 'http://tg', PUBLIC_URL: 'https://dzv.test' };
  await tap('role:t');
});
afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('timetable import in the chat', () => {
  it('shows a preview, asks for missing prices, saves nothing yet', async () => {
    const out = texts(await msg('Пн: 9:00 Марк, 10:30 Оля (500), 16 Соня\nВт: 15:00 Лев 90хв\nСб 10-11 Іра\nкупити крейду'));
    expect(out).toMatch(/Розпізнав 5 учнів/);
    expect(out).toMatch(/<b>Оля<\/b>: пн 10:30 · 500 грн/);
    expect(out).toMatch(/<b>Лев<\/b>: вт 15:00 · ціни нема · 90 хв/);
    expect(out).toMatch(/Не зрозумів рядки:[\s\S]*купити крейду/);
    expect(out).toMatch(/Ціни нема: Марк, Соня, Лев, Іра/);
    expect(await q('SELECT * FROM students')).toHaveLength(0);
  });
  it('a price reply fills the gaps and brings the confirm button', async () => {
    const cs = await msg('450');
    expect(texts(cs)).not.toMatch(/Ціни нема/);
    expect(texts(cs)).toMatch(/<b>Марк<\/b>: пн 09:00 · 450 грн/);
    expect(texts(cs)).toMatch(/<b>Оля<\/b>: пн 10:30 · 500 грн/);
    expect(buttons(cs).map((x: any) => x.text)).toContain('Так, додати всіх');
  });
  it('saves everyone after «Так, додати всіх», once', async () => {
    const cs = await tap('imp:y');
    expect(texts(cs)).toMatch(/Готово: додав 5 з 5/);
    expect(texts(cs).match(/start=\w+/g)).toHaveLength(5);
    const st = await q('SELECT name, price, dur FROM students ORDER BY id');
    expect(st).toEqual([
      { name: 'Марк', price: 450, dur: null }, { name: 'Оля', price: 500, dur: null }, { name: 'Соня', price: 450, dur: null },
      { name: 'Лев', price: 450, dur: 90 }, { name: 'Іра', price: 450, dur: null },
    ]);
    expect((await q('SELECT * FROM regular'))).toHaveLength(5);
    expect((await q("SELECT * FROM lessons WHERE status = 'planned'")).length).toBeGreaterThanOrEqual(5);
    expect(texts(await tap('imp:y'))).toBe('');
    expect(await q('SELECT * FROM students')).toHaveLength(5);
  });
  it('a clash skips only that student; known names are skipped', async () => {
    let cs = await msg('Ср 18:00 Тарас 400\nПн 9:30 Дана 400\nпн 16:00 Соня');
    expect(texts(cs)).toMatch(/Уже є в «Учні», пропущу: Соня/);
    cs = await tap('imp:y');
    expect(texts(cs)).toMatch(/Готово: додав 1 з 2/);
    expect(texts(cs)).toMatch(/Дана<\/b> не додав. На пн 09:30 уже стоїть Марк/);
    expect((await q("SELECT name FROM students WHERE name IN ('Тарас', 'Дана')")).map((x) => x.name)).toEqual(['Тарас']);
  });
  it('cancel leaves no trace', async () => {
    await msg('Чт 12:00 Віка 300\nЧт 13:00 Ліна 300');
    expect(texts(await tap('imp:n'))).toMatch(/нікого не додав/);
    expect(await q("SELECT * FROM kv WHERE k = 'imp:1'")).toHaveLength(0);
    expect(await q("SELECT * FROM students WHERE name = 'Віка'")).toHaveLength(0);
  });
  it('the old one-line and many-line add work as before', async () => {
    expect(texts(await msg('Ніна, нд 12:00, 450'))).toMatch(/Додав: <b>Ніна<\/b>, нд 12:00, 450 грн/);
    const out = texts(await msg('Петро, нд 14:00, 400\nЗоя, нд 15:00, 400'));
    expect(out).toMatch(/Додав: <b>Петро/);
    expect(out).toMatch(/Додав: <b>Зоя/);
    expect(out).not.toMatch(/Розпізнав/);
  });
});

describe('morning digest', () => {
  it('lists today and what needs attention, with the Mini App button, once', async () => {
    const [mark] = await q("SELECT id FROM students WHERE name = 'Марк'");
    const [olya] = await q("SELECT id FROM students WHERE name = 'Оля'");
    await q('UPDATE students SET balance = -2 WHERE id = ?', mark.id);
    await q('INSERT INTO contacts(tg_id, student_id) VALUES(?, ?)', KID, olya.id);
    const [sonya] = await q("SELECT l.id FROM lessons l JOIN students s ON s.id = l.student_id WHERE s.name = 'Соня' ORDER BY start_ts LIMIT 1");
    await q("INSERT INTO moves(lesson_id, new_ts, by, created) VALUES(?, ?, 'student', ?)", sonya.id, at(15, 18), at(14, 7));
    await q("UPDATE tutors SET last_digest = NULL");
    await q("UPDATE students SET bday = '12-14' WHERE id = ?", mark.id);
    await q("UPDATE students SET bday = '2015-12-15' WHERE id = ?", olya.id);
    vi.setSystemTime(at(14, 8, 5));
    const n = calls.length;
    await cron(env, Date.now());
    const d = calls.slice(n).filter((c) => c.body.chat_id === TUTOR);
    expect(d).toHaveLength(1);
    const text = d[0].body.text;
    expect(text).toMatch(/Сьогодні уроків: 3/);
    expect(text).toMatch(/09:00 Марк\n10:30 Оля\n16:00 Соня, просить перенести/);
    expect(text).toMatch(/Запити на перенос чекають твоєї відповіді: 1/);
    expect(text).toMatch(/Борг і урок сьогодні: Марк \(2 ур\., 900 грн\)/);
    expect(text).toMatch(/Ще не підтвердили урок: Оля 10:30/);
    expect(text).toMatch(/Сьогодні день народження: Марк 🎂/);
    expect(text).toMatch(/Завтра день народження: Оля/);
    expect(calls.slice(n).some((c) => c.body.chat_id === KID && /народження/.test(c.body.text ?? ''))).toBe(false);
    expect(d[0].body.reply_markup.inline_keyboard[0][0].web_app.url).toBe('https://dzv.test/app/');
    await q('UPDATE students SET bday = NULL');
    const m = calls.length;
    vi.setSystemTime(at(14, 8, 15));
    await cron(env, Date.now());
    expect(calls.slice(m).filter((c) => c.body.chat_id === TUTOR && /Доброго ранку/.test(c.body.text ?? ''))).toHaveLength(0);
  });
});

describe('evening wrap-up', () => {
  it('after 20:30 lists the lessons of the day with a button each, once', async () => {
    vi.setSystemTime(at(14, 20, 20));
    let n = calls.length;
    await cron(env, Date.now());
    expect(texts(calls.slice(n))).not.toMatch(/проведено/);
    vi.setSystemTime(at(14, 20, 35));
    n = calls.length;
    await cron(env, Date.now());
    const w = calls.slice(n).filter((c) => c.body.chat_id === TUTOR && /проведено/.test(c.body.text ?? ''));
    expect(w).toHaveLength(1);
    expect(w[0].body.text).toMatch(/Сьогодні проведено 3 уроки:<\/b>\n09:00 Марк\n10:30 Оля\n16:00 Соня/);
    const keys = w[0].body.reply_markup.inline_keyboard.flat();
    expect(keys.map((k: any) => k.callback_data)).toEqual([expect.stringMatching(/^wx:\d+$/), expect.stringMatching(/^wx:\d+$/), expect.stringMatching(/^wx:\d+$/), 'wok']);
    n = calls.length;
    vi.setSystemTime(at(14, 20, 45));
    await cron(env, Date.now());
    expect(texts(calls.slice(n))).not.toMatch(/проведено/);

    // Tapping a lesson opens the usual choice in a new message; «не відбувся» gives the lesson back.
    const [before] = await q("SELECT balance FROM students WHERE name = 'Оля'");
    const cs = await tap(keys[1].callback_data);
    expect(cs.find((c) => c.method === 'sendMessage')!.body.text).toMatch(/Урок <b>Оля<\/b>/);
    const un = buttons(cs).find((x: any) => x.callback_data.startsWith('un:'));
    await tap(un.callback_data);
    const [after] = await q("SELECT balance FROM students WHERE name = 'Оля'");
    expect(after.balance).toBe(before.balance + 1);
    expect(texts(await tap(keys[1].callback_data))).toMatch(/уже позначено: не відбувся/);
    expect((await tap('wok')).some((c) => c.method === 'editMessageReplyMarkup')).toBe(true);
  });
  it('a day without lessons gets no wrap-up and no digest unless something waits', async () => {
    await q("DELETE FROM moves");
    vi.setSystemTime(at(16, 8, 5)); // Wednesday: only Тарас at 18:00
    let n = calls.length;
    await cron(env, Date.now());
    expect(texts(calls.slice(n))).toMatch(/18:00 Тарас/);
    await q("DELETE FROM regular WHERE student_id IN (SELECT id FROM students WHERE name = 'Тарас')");
    await q("UPDATE lessons SET status = 'cancelled' WHERE student_id IN (SELECT id FROM students WHERE name = 'Тарас')");
    vi.setSystemTime(at(17, 8, 5)); // Thursday: nothing at all
    n = calls.length;
    await cron(env, Date.now());
    vi.setSystemTime(at(17, 21, 0));
    await cron(env, Date.now());
    expect(texts(calls.slice(n))).toBe('');
  });
});

describe('export', () => {
  it('sends two CSV documents with a BOM, own data only', async () => {
    await q("INSERT INTO tutors(id, name) VALUES(2, 'other')");
    await q("INSERT INTO students(tutor_id, name, price, code) VALUES(2, 'Чужий', 100, 'zzz')");
    await q("UPDATE students SET note = 'НМТ; мама \"Ірина\"' WHERE name = 'Марк'");
    const cs = (await msg('Експорт')).filter((c) => c.method === 'sendDocument');
    expect(cs).toHaveLength(2);
    const [st, ls] = cs.map((c) => c.file!);
    expect(st.name).toMatch(/^dzvonyk-uchni-\d{4}-\d{2}-\d{2}\.csv$/);
    expect([...st.bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(st.text).toMatch(/^﻿Ім'я;Розклад;Ціна, грн;Тривалість, хв;Баланс, уроків;Помітка;Пара;День народження\r\n/);
    expect(st.text).toMatch(/Марк;пн 09:00;450;60;-3;"НМТ; мама ""Ірина"""/);
    expect(st.text).not.toMatch(/Чужий/);
    expect(ls.text).toMatch(/^﻿Дата;Час;Учень;Тривалість, хв;Статус;У парі з\r\n/);
    expect(ls.text).toMatch(/2026-12-14;10:30;Оля;60;не відбувся/);
    expect(ls.text).toMatch(/2026-12-14;09:00;Марк;60;проведено/);
    expect(cs[0].body.chat_id).toBe(String(TUTOR));
    expect((await msg('/export')).filter((c) => c.method === 'sendDocument')).toHaveLength(2);
  });
});
