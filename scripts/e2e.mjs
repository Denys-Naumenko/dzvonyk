// End-to-end check on a local worker with a fake Telegram: `node scripts/e2e.mjs`.
import { spawn, execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { writeFileSync, rmSync } from 'node:fs';
import assert from 'node:assert/strict';

const TOKEN = 'test-token', SECRET = 'test-secret', STUB = 8799, PORT = 8798;
const sent = [];
createServer((req, res) => {
  let body = '';
  req.on('data', (d) => (body += d));
  req.on('end', () => {
    const method = req.url.split('/').pop();
    if (method !== 'getMe') { const b = JSON.parse(body || '{}'); sent.push({ method, ...b, text: b.text ?? b.caption }); }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ ok: true, result: method === 'getMe' ? { username: 'dzv_test_bot' } : { message_id: 1 } }));
  });
}).listen(STUB);

writeFileSync('.dev.vars', `BOT_TOKEN=${TOKEN}\nWEBHOOK_SECRET=${SECRET}\nTG_API=http://127.0.0.1:${STUB}\nPUBLIC_URL=http://127.0.0.1:${PORT}\n`);
rmSync('.wrangler/state', { recursive: true, force: true });
execSync('npx wrangler d1 execute dzvonyk --local --file=schema.sql', { stdio: 'ignore' });
const dev = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--test-scheduled'], { stdio: 'ignore' });
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let uid = 100;
async function post(update) {
  const before = sent.length;
  const r = await fetch(`${base}/tg`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': SECRET }, body: JSON.stringify({ update_id: uid++, ...update }) });
  assert.equal(r.status, 200);
  for (let i = 0; i < 40 && sent.length === before; i++) await sleep(100);
  await sleep(250);
  return sent.slice(before);
}
const msg = (from, text) => post({ message: { text, from: { id: from, first_name: 'T' }, chat: { id: from, type: 'private' } } });
const tap = (from, data) => post({ callback_query: { id: 'q', data, from: { id: from }, message: { message_id: 5, chat: { id: from } } } });
const textOf = (calls, chat) => calls.filter((c) => c.chat_id === chat && c.text).map((c) => c.text).join('\n');
function initData(id) {
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id }) });
  const str = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const key = createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  p.set('hash', createHmac('sha256', key).update(str).digest('hex'));
  return p.toString();
}
const state = async (id) => (await fetch(`${base}/api/state`, { headers: { 'x-init-data': initData(id) } })).json();

try {
  for (let i = 0; i < 60; i++) { try { await fetch(base); break; } catch { await sleep(500); } }
  const TUTOR = 1, KID = 2, KID2 = 3;
  const wd = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'][new Date(Date.now() + 3 * 86400000).getDay()];

  assert.equal((await fetch(`${base}/tg`, { method: 'POST', body: '{}' })).status, 403, 'webhook rejects a wrong secret');
  assert.equal((await fetch(`${base}/api/state`)).status, 401, 'api rejects unsigned calls');

  assert.match(textOf(await msg(TUTOR, '/start'), TUTOR), /Хто ти\?/, 'a new person is asked for their role');
  assert.match(textOf(await tap(TUTOR, 'role:t'), TUTOR), /Почни з першого учня/);
  let out = textOf(await msg(TUTOR, `Марк, ${wd} 16:00, 450`), TUTOR);
  assert.match(out, /Додав: <b>Марк<\/b>/);
  const code = /start=(\w+)/.exec(out)[1];

  assert.match(textOf(await msg(TUTOR, `Оля, ${wd} 16:30, 500`), TUTOR), /уже стоїть Марк/, 'two students cannot share an hour');
  out = textOf(await msg(TUTOR, `Оля, ${wd} 17:00, 500`), TUTOR);
  const code2 = /start=(\w+)/.exec(out)[1];

  let calls = await msg(KID, `/start ${code}`);
  assert.match(textOf(calls, TUTOR), /Марк<\/b> підключився/);
  assert.match(textOf(calls, KID), /16:00/);
  await msg(KID2, `/start ${code2}`);

  let st = await state(TUTOR);
  assert.equal(st.role, 'tutor');
  const lessons = st.days.flatMap((d) => d.items).filter((i) => i.kind === 'lesson');
  assert.ok(lessons.length >= 2, 'lessons were created from the weekly schedule');
  const mark = lessons.find((l) => l.name === 'Марк'), olya = lessons.find((l) => l.name === 'Оля');
  assert.ok(!st.days.flatMap((d) => d.items).some((i) => i.kind === 'free' && (i.ts === mark.ts || i.ts === olya.ts)), 'busy hours are not shown as free');

  // Student asks to move; the offered hours never include another lesson.
  calls = await tap(KID2, `mv:${mark.id}`);
  assert.ok(!calls.some((c) => c.reply_markup?.inline_keyboard), 'a stranger cannot open the move menu of a foreign lesson');
  calls = await tap(KID2, `ok:${mark.id}`);
  assert.match(calls.find((c) => c.method === 'answerCallbackQuery').text, /вже нема/, 'a stranger cannot confirm a foreign lesson');
  calls = await tap(KID, `mv:${mark.id}`);
  const days = calls.find((c) => c.reply_markup?.inline_keyboard).reply_markup.inline_keyboard.flat();
  assert.match(days[0].callback_data, /^dd:/, 'the student first picks a day');
  calls = await tap(KID, days[0].callback_data);
  const slots = calls.find((c) => c.reply_markup?.inline_keyboard).reply_markup.inline_keyboard.flat().filter((s) => s.callback_data.startsWith('ms:'));
  assert.ok(slots.length > 0);
  assert.ok(!slots.some((s) => s.callback_data === `ms:${mark.id}:${olya.ts / 60000}`), "Olya's hour is not offered to Mark");

  // A direct attempt to take Olya's hour is refused.
  calls = await tap(KID, `ms:${mark.id}:${olya.ts / 60000}`);
  assert.match(calls.find((c) => c.method === 'answerCallbackQuery').text, /уже зайнято/);
  calls = await tap(KID, `ms:${mark.id}:${Math.floor(Date.now() / 60000) + 3 * 1440 + 7}`);
  assert.match(calls.find((c) => c.method === 'answerCallbackQuery').text, /недоступний|зайнято/, 'a student cannot invent an hour');
  calls = await tap(KID2, slots[0].callback_data);
  assert.match(calls.find((c) => c.method === 'answerCallbackQuery').text, /вже нема/, 'a stranger cannot move a foreign lesson');

  calls = await tap(KID, slots[0].callback_data);
  const ask = calls.find((c) => c.chat_id === TUTOR);
  assert.match(ask.text, /Марк<\/b> хоче перенести/);
  const moveId = ask.reply_markup.inline_keyboard[0][0].callback_data.split(':')[1];

  // While the request is pending the hour is held: Olya cannot take it either.
  calls = await tap(KID2, `ms:${olya.id}:${slots[0].callback_data.split(':')[2]}`);
  assert.match(calls.find((c) => c.method === 'answerCallbackQuery').text, /уже зайнято|недоступний/, 'a pending hour is held');

  // The student cannot approve their own request.
  calls = await tap(KID, `ma:${moveId}`);
  assert.match(calls.find((c) => c.method === 'editMessageText').text, /інша сторона/);
  st = await state(TUTOR);
  assert.ok(st.days.flatMap((d) => d.items).some((i) => i.kind === 'lesson' && i.id === mark.id && i.ts === mark.ts), 'old time stays until approval');

  calls = await tap(TUTOR, `ma:${moveId}`);
  assert.match(textOf(calls, KID), /перенесено/);
  st = await state(KID);
  assert.equal(st.role, 'student');
  assert.equal(st.students[0].lessons[0].moved, true);

  // Tutor moves by plain text; student says yes.
  calls = await msg(TUTOR, `перенеси Олю на ${wd} о 19`);
  const offer = calls.find((c) => c.chat_id === KID2);
  assert.match(offer.text, /пропонує перенести/);
  calls = await tap(KID2, offer.reply_markup.inline_keyboard[0][0].callback_data);
  assert.match(textOf(calls, TUTOR), /перенесено/);

  assert.match(textOf(await msg(TUTOR, 'Марк заплатив 4'), TUTOR), /оплачено наперед: 4/);
  calls = await msg(TUTOR, 'Марк заплатив 3600');
  assert.match(textOf(calls, TUTOR), /3600 грн за ціною 450 грн це <b>8 ур/, 'money is not taken for a number of lessons');
  assert.match(textOf(await tap(TUTOR, calls.find((c) => c.reply_markup?.inline_keyboard).reply_markup.inline_keyboard[0][0].callback_data), TUTOR), /оплачено наперед: 12/);
  assert.match(textOf(await msg(TUTOR, 'Марк мінус 2'), TUTOR), /оплачено наперед: 10/);
  assert.match(textOf(await msg(TUTOR, 'Марк баланс 4'), TUTOR), /оплачено наперед: 4/);
  assert.match(textOf(await msg(TUTOR, 'Марк ціна 500'), TUTOR), /Нова ціна уроку Марк: <b>500 грн/);
  assert.match(textOf(await msg(TUTOR, 'Марка нема у вівторок'), TUTOR), /Не зрозумів/, 'talk about a student is not read as tutor absence');
  calls = await msg(KID, 'я захворів, не прийду');
  assert.match(textOf(calls, TUTOR), /Марк<\/b> пише:\nя захворів/, "a student's message is passed to the tutor");
  assert.match(textOf(await msg(TUTOR, 'Гроші'), TUTOR), /Боргів нема/);
  assert.match(textOf(await msg(TUTOR, 'Налаштування'), TUTOR), /12 год/);
  calls = await tap(TUTOR, 'set:deadline_h:24');
  assert.match(calls.find((c) => c.method === 'editMessageText').text, /24 год/);

  // Student cancels in the Mini App.
  const r = await (await fetch(`${base}/api/act`, { method: 'POST', headers: { 'x-init-data': initData(KID2), 'content-type': 'application/json' }, body: JSON.stringify({ a: 'cancel', id: olya.id }) })).json();
  assert.equal(r.ok, true);
  const foreign = await (await fetch(`${base}/api/act`, { method: 'POST', headers: { 'x-init-data': initData(KID2), 'content-type': 'application/json' }, body: JSON.stringify({ a: 'cancel', id: mark.id }) })).json();
  assert.equal(foreign.ok, false, "a student cannot cancel someone else's lesson");

  assert.equal((await fetch(`${base}/__scheduled?cron=*`)).status, 200, 'cron runs');
  assert.equal((await fetch(`${base}/app/`)).status, 200, 'mini app is served');
  assert.ok(sent.some((c) => c.method === 'sendPhoto' && /kadet/.test(c.photo)), 'greeting comes with Kadet');
  assert.ok(sent.some((c) => c.method === 'sendPhoto' && /kytsia/.test(c.photo)), 'move request comes with Kytsia');
  assert.equal((await fetch(`${base}/cats/kadet.png`)).status, 200, 'cat pictures are served');
  // Several students in one message, different hours on different days.
  let bulk = textOf(await msg(TUTOR, `Іра, ${wd} 09:00 нд 10:30, 400\nЛев, ${wd} 10:00, 300\nабракадабра`), TUTOR);
  await sleep(1200);
  bulk = sent.filter((c) => c.chat_id === TUTOR && c.text).slice(-3).map((c) => c.text).join('\n');
  assert.match(bulk, /Додав: <b>Іра<\/b>, .*09:00, нд 10:30/, 'different hours per day are kept');
  assert.match(bulk, /Додав: <b>Лев<\/b>/);
  assert.match(bulk, /Не зрозумів рядок: «абракадабра»/);
  assert.match(textOf(await msg(TUTOR, `Лев тепер ${wd} 09:00`), TUTOR), /уже стоїть Іра/, 'a new schedule cannot land on a taken hour');
  assert.match(textOf(await msg(TUTOR, `Лев тепер ${wd} 11:00`), TUTOR), /Новий постійний розклад Лев: <b>.*11:00/);
  assert.match(textOf(await msg(TUTOR, `додай Леву урок у ${wd} о 9`), TUTOR), /уже зайнято/, 'an extra lesson cannot land on a taken hour');
  assert.match(textOf(await msg(TUTOR, `додай Леву урок у ${wd} о 13`), TUTOR), /Додав разовий урок: Лев/);

  assert.match(textOf(await msg(TUTOR, 'Марк помітка: 7 клас, НМТ'), TUTOR), /бачиш лише ти/);
  assert.equal((await state(TUTOR)).students.find((s) => s.name === 'Марк').note, '7 клас, НМТ');
  assert.equal(JSON.stringify(await state(KID)).includes('НМТ'), false, 'the student never sees the note');

  // Tutor is away: asked first, then students are told and the lessons are not charged.
  calls = await msg(TUTOR, `у ${wd} мене не буде`);
  assert.match(textOf(calls, TUTOR), /Написати учням, що тебе не буде\?/);
  assert.ok(!calls.some((c) => c.chat_id === KID), 'students hear nothing before the tutor confirms');
  const abs = calls.find((c) => c.reply_markup?.inline_keyboard).reply_markup.inline_keyboard[0][0].callback_data;
  calls = await tap(TUTOR, abs);
  assert.match(calls.find((c) => c.method === 'editMessageText').text, /в оплату не підуть/);
  assert.match(calls.find((c) => c.method === 'editMessageText').text, /Не підключені до бота, попередь сам: .*Іра/);
  assert.match(textOf(await msg(TUTOR, 'Тиждень'), TUTOR), /\(тебе не буде\)/);

  // Removing a student asks first.
  calls = await msg(TUTOR, 'Учні');
  const lev = calls.find((c) => c.reply_markup?.inline_keyboard).reply_markup.inline_keyboard.flat().find((x) => x.text.startsWith('Лев')).callback_data.split(':')[1];
  assert.match((await tap(TUTOR, `del:${lev}`)).find((c) => c.method === 'editMessageText').text, /Прибрати учня <b>Лев<\/b>\?/);
  assert.match(textOf(await msg(TUTOR, 'Учні'), TUTOR), /Учні/);
  assert.match((await tap(TUTOR, `delok:${lev}`)).find((c) => c.method === 'editMessageText').text, /Прибрав учня Лев/);
  assert.match((await tap(TUTOR, 'set:dur:0')).find((c) => c.method === 'answerCallbackQuery').text ?? '', /^$/, 'settings accept only the offered values');
  assert.match(textOf(await msg(TUTOR, 'Не відбувся'), TUTOR), /проведених уроків нема/);

  // A parent who pressed "tutor" by mistake still gets the student side.
  const PARENT = 7;
  await msg(PARENT, '/start');
  await tap(PARENT, 'role:t');
  await msg(PARENT, `/start ${code}`);
  assert.match(textOf(await msg(PARENT, 'коли урок?'), PARENT), /найближчі уроки/);
  assert.equal((await state(PARENT)).role, 'student');

  const week = textOf(await msg(TUTOR, 'Тиждень'), TUTOR);
  assert.match(week, /Тиждень: уроків \d+/);
  assert.match(week, /\(сьогодні\)/);
  assert.match(week, /\d\d:\d\d Іра/, 'the week lists lessons by name');

  // Everything the Mini App does without the chat.
  const actAs = async (id, body) => (await fetch(`${base}/api/act`, { method: 'POST', headers: { 'x-init-data': initData(id), 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  assert.equal((await actAs(KID, { a: 'add', name: 'Хак', slots: [{ day: 1, time: 600 }], price: 1 })).ok, false, 'a student cannot add students');
  let r2 = await actAs(TUTOR, { a: 'add', name: 'Зоя', slots: [{ day: 1, time: 480 }, { day: 3, time: 510 }], price: 600, note: 'мама Ірина' });
  assert.equal(r2.ok, true);
  st = await state(TUTOR);
  const zoya = st.students.find((s) => s.name === 'Зоя');
  assert.equal(zoya.note, 'мама Ірина');
  assert.equal(zoya.slots.length, 2);
  assert.match(zoya.link, /start=\w+/);
  assert.equal((await actAs(TUTOR, { a: 'add', name: 'Дубль', slots: [{ day: 1, time: 500 }], price: 1 })).ok, false, 'the form cannot double-book');
  assert.equal((await actAs(TUTOR, { a: 'edit', id: zoya.id, name: 'Зоя К', price: 650, note: '', slots: [{ day: 2, time: 480 }] })).ok, true);
  st = await state(TUTOR);
  assert.equal(st.students.find((s) => s.id === zoya.id).sched, 'вт 08:00');
  assert.equal((await actAs(TUTOR, { a: 'pay', id: zoya.id, n: 4 })).paid, true);
  assert.equal((await actAs(TUTOR, { a: 'set', key: 'dur', val: 7 })).ok, false);
  assert.equal((await actAs(TUTOR, { a: 'set', key: 'remind_day', val: 0 })).ok, true);
  assert.equal((await actAs(TUTOR, { a: 'del', id: zoya.id })).ok, true);
  assert.equal((await actAs(KID, { a: 'say', text: 'запізнюсь на 5 хв' })).ok, true);
  assert.ok(sent.some((c) => c.chat_id === TUTOR && /запізнюсь/.test(c.text ?? '')), 'a message from the Mini App reaches the tutor');
  const mon = await (await fetch(`${base}/api/month?off=0`, { headers: { 'x-init-data': initData(TUTOR) } })).json();
  assert.ok(mon.days.length >= 28 && mon.days.some((d) => d.today), 'the month has every day and marks today');
  assert.equal((await fetch(`${base}/api/month`, { headers: { 'x-init-data': initData(KID) } })).status, 403);
  st = await state(KID);
  assert.ok(Array.isArray(st.students[0].history) && st.students[0].history.some((h) => h.n > 0), 'the student sees payments history');
  assert.ok(st.money === undefined && !JSON.stringify(st).includes('НМТ'));

  // ---- New features, on a second tutor so the flow above stays untouched. ----
  const sql = (q) => JSON.parse(execSync(`npx wrangler d1 execute dzvonyk --local --json --command ${JSON.stringify(q)}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[0].results;
  const T2 = 11, LIZA_KID = 12, MIN = 60000;
  const kyivWd = (ts) => ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 })[new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kiev', weekday: 'short' }).format(ts)];
  const short = (n) => ['', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд'][kyivWd(Date.now() + n * 86400000)];
  const dB = short(3), dC = short(4), dD = short(5), wdC = kyivWd(Date.now() + 4 * 86400000);
  await msg(T2, '/start');
  await tap(T2, 'role:t');

  // 1. Per-student lesson length.
  out = textOf(await msg(T2, `Ліза, ${dB} 10:00, 500, 90 хв`), T2);
  assert.match(out, /Додав: <b>Ліза<\/b>.*500 грн за урок, 90 хв/, 'a length can be given when adding');
  const lizaCode = /start=(\w+)/.exec(out)[1];
  assert.match(textOf(await msg(T2, `Петро, ${dB} 11:00, 400`), T2), /уже стоїть Ліза/, 'a 90-minute lesson blocks the next hour');
  assert.match(textOf(await msg(T2, `Петро, ${dB} 11:30, 400`), T2), /Додав: <b>Петро<\/b>/, 'back to back after a 90-minute lesson is fine');
  st = await state(T2);
  const liza = st.students.find((s) => s.name === 'Ліза'), petro = st.students.find((s) => s.name === 'Петро');
  assert.equal(liza.dur, 90);
  assert.equal(petro.dur, 60, 'without a length the student follows the default');
  const lizaL = st.days[3].items.find((i) => i.kind === 'lesson' && i.name === 'Ліза');
  const petroL = st.days[3].items.find((i) => i.kind === 'lesson' && i.name === 'Петро');
  assert.equal(lizaL.dur, 90, 'the lesson carries its own length');
  assert.ok(!st.days[3].items.some((i) => i.kind === 'free' && i.ts > lizaL.ts - 60 * MIN && i.ts < lizaL.ts + 90 * MIN), 'no free hour overlaps the 90-minute lesson');
  assert.ok(!st.days[3].items.some((i) => i.kind === 'free' && i.ts > petroL.ts - 60 * MIN && i.ts < petroL.ts + 60 * MIN));
  assert.match(textOf(await msg(T2, 'Ліза тривалість 120'), T2), /Не можу/, 'a longer lesson cannot run into the next one');
  assert.match(textOf(await msg(T2, 'Ліза тривалість 50'), T2), /30, 45, 60, 90 або 120/, 'only the offered lengths');
  assert.match(textOf(await msg(T2, 'Петро тривалість 120'), T2), /Тепер урок Петро триває <b>120 хв/);
  assert.equal((await state(T2)).days[3].items.find((i) => i.id === petroL.id).dur, 120, 'lessons ahead take the new length');
  assert.equal((await actAs(T2, { a: 'edit', id: petro.id, dur: 45 })).ok, true, 'the form changes the length');
  assert.equal((await actAs(T2, { a: 'edit', id: petro.id, dur: 50 })).ok, false);
  st = await state(T2);
  assert.equal(st.students.find((s) => s.id === petro.id).dur, 45);
  assert.match(textOf(await msg(T2, 'Тиждень'), T2), /11:30 Петро \(45 хв\)/, 'the week shows a length that differs from the default');
  assert.equal((await actAs(T2, { a: 'add', name: 'Ян', slots: [{ day: 7, time: 600 }], price: 300, dur: 30, icon: '🚀' })).ok, true);
  assert.equal((await actAs(T2, { a: 'add', name: 'Ян2', slots: [{ day: 7, time: 700 }], price: 300, dur: 50 })).ok, false, 'the form takes only the offered lengths');
  assert.equal((await actAs(T2, { a: 'add', name: 'Ян3', slots: [{ day: 7, time: 700 }], price: 300, icon: '<b>' })).ok, false, 'the form takes only the offered icons');
  st = await state(T2);
  assert.deepEqual([st.students.find((s) => s.name === 'Ян').dur, st.students.find((s) => s.name === 'Ян').icon], [30, '🚀']);
  await msg(LIZA_KID, `/start ${lizaCode}`);
  let sl = (await actAs(LIZA_KID, { a: 'slots', id: lizaL.id })).slots;
  assert.ok(sl.length > 0);
  assert.ok(!sl.some((x) => x.ts < petroL.ts + 45 * MIN && petroL.ts < x.ts + 90 * MIN), "the student's picker leaves room for the whole 90 minutes");
  assert.equal((await state(LIZA_KID)).students[0].lessons[0].dur, 90);
  sl = (await actAs(T2, { a: 'slots', sid: petro.id })).slots;
  assert.ok(sl.length > 0 && !sl.some((x) => x.ts < lizaL.ts + 90 * MIN && lizaL.ts < x.ts + 45 * MIN), 'one-off lesson hours use the student length');

  // 2. Working hours per weekday.
  const hrs = {}; for (let d = 1; d <= 7; d++) hrs[d] = [480, 1200];
  hrs[wdC] = null;
  assert.equal((await actAs(T2, { a: 'set', key: 'hours', val: { ...hrs, 1: [300, 1200] } })).ok, false, 'hours before 07:00 are refused');
  assert.equal((await actAs(T2, { a: 'set', key: 'hours', val: { ...hrs, 1: [900, 600] } })).ok, false, 'start after end is refused');
  assert.equal((await actAs(LIZA_KID, { a: 'set', key: "hours", val: hrs })).ok, false, 'a student cannot change hours');
  assert.equal((await actAs(T2, { a: 'set', key: "hours", val: hrs })).ok, true);
  st = await state(T2);
  assert.equal(st.settings.hours[wdC], null);
  assert.deepEqual(st.settings.hours[kyivWd(Date.now() + 3 * 86400000)], [480, 1200]);
  assert.equal(Object.keys(st.settings.hours).length, 7, 'hours always come for all seven days');
  assert.ok(st.days[4].off && !st.days[4].items.some((i) => i.kind === 'free'), 'a day off has no free hours');
  const freeB = st.days[3].items.filter((i) => i.kind === 'free');
  assert.ok(freeB[0].t === '08:00' && freeB.every((i) => i.t <= '19:00'), 'free hours follow the hours of that day');
  sl = (await actAs(LIZA_KID, { a: 'slots', id: lizaL.id })).slots;
  assert.ok(sl.length && !sl.some((x) => kyivWd(x.ts) === wdC), 'the student cannot pick a day off');
  assert.match(textOf(await msg(T2, `перенеси Лізу на ${dC} о 12`), T2), /вихідний/, 'a move onto a day off is refused');
  assert.match(textOf(await msg(T2, `перенеси Лізу на ${dD} о 19`), T2), /поза твоїми робочими годинами \(\S+ 08:00–20:00\)/, 'a 90-minute lesson at 19:00 runs past 20:00');
  out = textOf(await msg(T2, 'Налаштування'), T2);
  assert.match(out, /різні по днях: .*вихідний/);
  assert.match(out, /екрані «Дзвоник»/, 'the chat points to the Mini App for per-day hours');
  await tap(T2, 'set:work_start:540');
  st = await state(T2);
  assert.deepEqual(st.settings.hours[wdC], [540, 1200], 'the chat buttons set the same hours for every day');

  // 4. Student icon.
  assert.equal((await actAs(LIZA_KID, { a: 'icon', id: liza.id, icon: '🦊' })).ok, true, 'a student picks an icon');
  assert.equal((await actAs(LIZA_KID, { a: 'icon', id: liza.id, icon: '💩' })).ok, false, 'only icons from the set');
  assert.equal((await actAs(LIZA_KID, { a: 'icon', id: petro.id, icon: '🐱' })).ok, false, "a student cannot set someone else's icon");
  assert.equal((await actAs(KID, { a: 'icon', id: liza.id, icon: '🐱' })).ok, false, "another tutor's student cannot either");
  assert.equal((await actAs(TUTOR, { a: 'icon', id: liza.id, icon: '🐱' })).ok, false, 'another tutor cannot either');
  assert.equal((await actAs(T2, { a: 'edit', id: petro.id, icon: '⚽' })).ok, true, 'the tutor sets an icon in the form');
  st = await state(LIZA_KID);
  assert.equal(st.students[0].icon, '🦊');
  assert.ok(st.students[0].icons.includes('🦊') && st.students[0].icons.length >= 20);
  st = await state(T2);
  assert.equal(st.students.find((s) => s.id === liza.id).icon, '🦊');
  assert.equal(st.days[3].items.find((i) => i.id === lizaL.id).icon, '🦊');
  assert.ok(st.students.find((s) => s.id === petro.id).icon === '⚽');
  calls = await msg(T2, 'Учні');
  assert.ok(calls.find((c) => c.reply_markup?.inline_keyboard).reply_markup.inline_keyboard.flat().some((x) => x.text.startsWith('🦊 Ліза')), 'the students list shows the icon');
  assert.match(textOf(await msg(T2, 'Тиждень'), T2), /10:00 🦊 Ліза \(90 хв\)/, 'the week shows the icon');

  // 3. No-show: a held lesson stays charged and the family is told why.
  sql(`UPDATE lessons SET start_ts = ${Date.now() - 3 * 3600000} WHERE id = ${lizaL.id}`);
  sql(`UPDATE lessons SET start_ts = ${Date.now() - 10 * MIN} WHERE id = ${petroL.id}`);
  assert.match(textOf(await msg(T2, 'Сьогодні'), T2), /⚽ Петро, 45 хв/, 'today shows the icon of a lesson in progress');
  assert.equal((await fetch(`${base}/__scheduled?cron=*`)).status, 200);
  await sleep(1500);
  assert.equal(sql(`SELECT status FROM lessons WHERE id = ${lizaL.id}`)[0].status, 'done', 'the 90-minute lesson is over after 90 minutes');
  assert.equal(sql(`SELECT status FROM lessons WHERE id = ${petroL.id}`)[0].status, 'planned', 'a 45-minute lesson that started 10 minutes ago is not over');
  assert.equal((await state(T2)).students.find((s) => s.id === liza.id).balance, -1);
  calls = await msg(T2, 'Не відбувся');
  const pick = calls.find((c) => c.reply_markup?.inline_keyboard).reply_markup.inline_keyboard.flat();
  assert.ok(pick.some((x) => /Петро/.test(x.text)), 'a lesson in progress can be marked too');
  calls = await tap(T2, pick.find((x) => /Ліза/.test(x.text)).callback_data);
  const both = calls.find((c) => c.method === 'editMessageText').reply_markup.inline_keyboard.flat().map((x) => x.text);
  assert.ok(both.includes('Не відбувся, повернути урок') && both.includes('Учня не було, зарахувати'), 'both outcomes are offered');
  assert.equal((await actAs(TUTOR, { a: 'noshow', id: lizaL.id })).ok, false, "another tutor cannot mark someone else's lesson");
  assert.equal((await actAs(LIZA_KID, { a: 'noshow', id: lizaL.id })).ok, false, 'a student cannot mark a no-show');
  calls = await tap(T2, `ns:${lizaL.id}`);
  assert.match(calls.find((c) => c.method === 'editMessageText').text, /учня не було, урок зараховано/);
  const told = textOf(calls, LIZA_KID);
  assert.match(told, /<b>Ліза<\/b>: на уроці \S+ \d\d\.\d\d \d\d:\d\d учня не було\. Урок зараховано в оплату, бо ніхто не попередив щонайменше за 12 год\./, 'the family hears the student, the time and why');
  assert.equal(sql(`SELECT status FROM lessons WHERE id = ${lizaL.id}`)[0].status, 'noshow');
  st = await state(T2);
  assert.equal(st.students.find((s) => s.id === liza.id).balance, -1, 'a no-show stays charged, once');
  assert.equal(st.recent.find((r) => r.id === lizaL.id).status, 'noshow');
  const kyivMonth = (ts) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kiev', month: 'numeric' }).format(ts);
  const off = kyivMonth(Date.now() - 3 * 3600000) === kyivMonth(Date.now()) ? 0 : -1;
  if (off === 0) assert.equal(st.money.done, 1, 'a no-show counts in the month money');
  const mon2 = await (await fetch(`${base}/api/month?off=${off}`, { headers: { 'x-init-data': initData(T2) } })).json();
  assert.ok(mon2.days.flatMap((d) => d.items).some((x) => x.st === 'noshow' && x.name === 'Ліза' && x.icon === '🦊'), 'the month view shows the no-show');
  assert.equal((await state(LIZA_KID)).students[0].history.find((h) => h.kind === 'noshow')?.n, -1, "the student's history shows the no-show");
  assert.equal((await actAs(T2, { a: 'noshow', id: lizaL.id })).ok, false, 'a no-show is not charged twice');
  // A lesson in progress is charged right away, and the cron does not charge it again.
  assert.equal((await actAs(T2, { a: 'noshow', id: petroL.id })).ok, true);
  assert.equal((await fetch(`${base}/__scheduled?cron=*`)).status, 200);
  await sleep(1000);
  assert.equal((await state(T2)).students.find((s) => s.id === petro.id).balance, -1);
  // The other outcome still works: the lesson is given back.
  assert.equal((await actAs(T2, { a: 'undo', id: lizaL.id })).ok, true);
  assert.equal((await state(T2)).students.find((s) => s.id === liza.id).balance, 0, 'giving a no-show back returns the lesson');
  // History keeps its length.
  assert.equal((await msg(T2, 'Ліза тривалість 60')).length > 0, true);
  assert.equal(sql(`SELECT dur FROM lessons WHERE id = ${lizaL.id}`)[0].dur, 90, 'a past lesson keeps its length');
  assert.equal((await state(T2)).students.find((s) => s.id === liza.id).dur, 60);
  assert.match(textOf(await msg(T2, '/help'), T2), /Марк тривалість 90/, 'help explains the length');

  // Statistics: the tutor sees hours, peaks and every student; a student sees only their own level and numbers.
  const statsOf = async (id) => (await fetch(`${base}/api/stats`, { headers: { 'x-init-data': initData(id) } })).json();
  assert.equal((await fetch(`${base}/api/stats`)).status, 401, 'stats need a signed call');
  assert.equal((await statsOf(999)).role, 'none', 'a stranger gets no stats');
  const DAYMS = 86400000, past = [1, 2, 3, 4, 5, 6].map((k) => Date.now() - k * 7 * DAYMS - 2 * 3600000);
  sql(`INSERT INTO lessons(tutor_id, student_id, origin_ts, start_ts, status, dur) VALUES ${past.map((ts) => `(${T2}, ${liza.id}, ${ts}, ${ts}, 'done', 90)`).join(', ')}`);
  let sts = await statsOf(T2);
  assert.equal(sts.role, 'tutor');
  assert.equal(sts.weeks.length, 8, 'eight weeks of bars');
  assert.ok(sts.heat.length === 7 && sts.heat.every((r) => r.length === 24), 'a weekday x hour grid');
  assert.equal(sts.heat.flat().reduce((a, b) => a + b, 0), 6 + 1, 'the grid counts held lessons: six of Liza, the no-show of Petro');
  assert.equal(Math.round(sts.weeks.reduce((a, w) => a + w.held, 0) * 10) / 10, 9.8, '6 x 90 min + 45 min = 9.75 h');
  assert.ok(sts.weeks.every((w, i) => w.now === (i === 7) && (w.now || w.planned === 0)), 'planned hours only for the current week');
  assert.equal(sts.hours, 9.8);
  assert.equal(sts.lessons, 7);
  assert.equal(sts.level.name, sts.ranks[0][0], 'under 20 hours the tutor is still a kitten');
  const lz = sts.students.find((x) => x.id === liza.id), pt = sts.students.find((x) => x.id === petro.id);
  assert.deepEqual([lz.done, lz.noshow, lz.att, lz.level.i, lz.tag], [6, 0, 100, 1, '']);
  assert.equal(lz.level.name, sts.ranks[1][0], 'five held lessons make the second rank');
  assert.deepEqual([pt.done, pt.noshow, pt.att], [0, 1, 0], 'a no-show counts against attendance');
  assert.equal(sts.students[0].id, liza.id, 'most lessons first');
  const sk = await statsOf(LIZA_KID);
  assert.equal(sk.role, 'student');
  assert.equal(sk.students.length, 1);
  assert.deepEqual([sk.students[0].id, sk.students[0].done, sk.students[0].streak.now, sk.students[0].level.i], [liza.id, 6, 6, 1]);
  assert.equal(sk.students[0].months.reduce((a, m) => a + m.n, 0), 6, 'lessons per month add up');
  assert.ok(sk.students[0].days >= 42, 'studying for six weeks');
  assert.deepEqual(Object.keys(sk).sort(), ['now', 'ranks', 'role', 'students'], 'no tutor-only fields for a student');
  assert.deepEqual(Object.keys(sk.students[0]).sort(), ['days', 'done', 'first', 'icon', 'id', 'level', 'months', 'name', 'noshow', 'streak', 'tutor']);
  assert.ok(!/Петро|price|balance|earned|heat|weeks|hours/.test(JSON.stringify(sk)), 'a student sees neither other students nor money');

  const from = sent.length;
  await msg(TUTOR, 'Котики');
  await sleep(1500);
  assert.equal(sent.slice(from).filter((c) => c.method === 'sendPhoto').length, 6, 'all six cats are introduced');
  console.log('E2E OK');
} catch (e) {
  console.error('E2E FAILED\n', e);
  process.exitCode = 1;
} finally {
  if (process.env.KEEP) { console.log(`TUTOR ${base}/app/#tgWebAppData=${encodeURIComponent(initData(1))}\nKID ${base}/app/#tgWebAppData=${encodeURIComponent(initData(2))}\nTUTOR2 ${base}/app/#tgWebAppData=${encodeURIComponent(initData(11))}\nKID2 ${base}/app/#tgWebAppData=${encodeURIComponent(initData(12))}`); await sleep(+process.env.KEEP * 1000); }
  dev.kill();
  rmSync('.dev.vars', { force: true });
  setTimeout(() => process.exit(), 500);
}
