// End-to-end check of the chat features (timetable import, export, morning digest, evening wrap-up)
// on a local worker with a fake Telegram: `node scripts/e2e-chat.mjs`.
// Runs beside scripts/e2e.mjs without touching it: own ports (8788/8789), own state dir, own config and vars
// under .wrangler/e2e-chat (wrangler reads .dev.vars next to the config it is given, not the root one).
import { spawn, execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const TOKEN = 'chat-token', SECRET = 'chat-secret', STUB = 8789, PORT = 8788;
const ROOT = resolve(import.meta.dirname, '..');
const DIR = resolve(ROOT, '.wrangler/e2e-chat'), STATE = resolve(ROOT, '.wrangler/state-chat');
const sent = [];

createServer((req, res) => {
  const chunks = [];
  req.on('data', (d) => chunks.push(d));
  req.on('end', async () => {
    const method = req.url.split('/').pop(), buf = Buffer.concat(chunks), ct = req.headers['content-type'] ?? '';
    if (method !== 'getMe') {
      if (ct.startsWith('multipart/form-data')) {
        const fd = await new Response(buf, { headers: { 'content-type': ct } }).formData();
        const doc = fd.get('document'), bytes = new Uint8Array(await doc.arrayBuffer());
        sent.push({ method, chat_id: +fd.get('chat_id'), text: fd.get('caption'), file: { name: doc.name, bytes, text: new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes) } });
      } else {
        const b = JSON.parse(buf.toString() || '{}');
        sent.push({ method, ...b, text: b.text ?? b.caption });
      }
    }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ ok: true, result: method === 'getMe' ? { username: 'dzv_chat_bot' } : { message_id: 1 } }));
  });
}).listen(STUB);

// A copy of wrangler.toml with paths pointing back to the project, plus this script's own vars.
mkdirSync(DIR, { recursive: true });
const toml = readFileSync(resolve(ROOT, 'wrangler.toml'), 'utf8')
  .replace(/^main = .*$/m, `main = ${JSON.stringify(resolve(ROOT, 'src/index.ts'))}`)
  .replace(/^directory = .*$/m, `directory = ${JSON.stringify(resolve(ROOT, 'public'))}`)
  .replace(/^PUBLIC_URL = .*$/m, `PUBLIC_URL = "http://127.0.0.1:${PORT}"`)
  .replace(/\[triggers\][\s\S]*$/, '');
writeFileSync(resolve(DIR, 'wrangler.toml'), toml);
writeFileSync(resolve(DIR, '.dev.vars'), `BOT_TOKEN=${TOKEN}\nWEBHOOK_SECRET=${SECRET}\nTG_API=http://127.0.0.1:${STUB}\nPUBLIC_URL=http://127.0.0.1:${PORT}\n`);
rmSync(STATE, { recursive: true, force: true });
const cfg = ['--config', resolve(DIR, 'wrangler.toml')];
execSync(`npx wrangler d1 execute dzvonyk --local --persist-to ${JSON.stringify(STATE)} ${cfg.map((x) => JSON.stringify(x)).join(' ')} --file=${JSON.stringify(resolve(ROOT, 'schema.sql'))}`, { stdio: 'ignore', cwd: ROOT });
const dev = spawn('npx', ['wrangler', 'dev', ...cfg, '--port', String(PORT), '--persist-to', STATE, '--test-scheduled'], { stdio: 'ignore', cwd: ROOT });

const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let uid = 1000;
async function post(update) {
  const before = sent.length;
  const r = await fetch(`${base}/tg`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': SECRET }, body: JSON.stringify({ update_id: uid++, ...update }) });
  assert.equal(r.status, 200);
  for (let i = 0; i < 40 && sent.length === before; i++) await sleep(100);
  await sleep(400);
  return sent.slice(before);
}
const msg = (from, text) => post({ message: { text, from: { id: from, first_name: 'T' }, chat: { id: from, type: 'private' } } });
const tap = (from, data) => post({ callback_query: { id: 'q', data, from: { id: from }, message: { message_id: 5, chat: { id: from } } } });
const textOf = (calls, chat) => calls.filter((c) => c.chat_id === chat && c.text).map((c) => c.text).join('\n');
const keysOf = (calls) => calls.flatMap((c) => c.reply_markup?.inline_keyboard?.flat() ?? []);
async function cron() {
  const before = sent.length;
  assert.equal((await fetch(`${base}/__scheduled?cron=*`)).status, 200, 'cron runs');
  await sleep(1500);
  return sent.slice(before);
}
const kyiv = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kiev', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value])); return { h: +p.hour, mi: +p.minute, wd: ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday) }; };
const DAY = ['', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд'];
const notes = [];
let passed = 0;
const step = (name) => { passed++; console.log(`ok ${passed} ${name}`); };

try {
  for (let i = 0; i < 60; i++) { try { await fetch(base); break; } catch { await sleep(500); } }
  const TUTOR = 11, KID = 12;
  const now = kyiv(), today = now.wd, other = (today % 7) + 1, third = ((today + 2) % 7) + 1;
  // A lesson later today (when the clock allows) so the digest has something to show.
  const lateHour = Math.min(23, Math.max(6, now.h + 1));

  assert.match(textOf(await msg(TUTOR, '/start'), TUTOR), /Хто ти\?/);
  assert.match(textOf(await tap(TUTOR, 'role:t'), TUTOR), /Встав його цілим повідомленням/);
  step('a new tutor is told about pasting a timetable');

  // 1. Import: preview first, nothing saved, missing prices asked.
  const timetable = `${DAY[today].toUpperCase()}: ${lateHour}:00 Марк, ${DAY[other]} 10:30 Оля (500)\n${DAY[other]}: 16 Соня 90хв\nЛев ${DAY[third]} 17:30 600\nкупити крейду`;
  let calls = await msg(TUTOR, timetable);
  let out = textOf(calls, TUTOR);
  assert.match(out, /Розпізнав 4 учнів/);
  assert.match(out, /<b>Оля<\/b>: \S+ 10:30 · 500 грн/);
  assert.match(out, /<b>Соня<\/b>: \S+ 16:00 · ціни нема · 90 хв/);
  assert.match(out, /Не зрозумів рядки:[\s\S]*купити крейду/);
  assert.match(out, /Ціни нема: Марк, Соня/);
  assert.ok(!keysOf(calls).some((k) => k.callback_data === 'imp:y'), 'no confirm button while prices are missing');
  assert.match(textOf(await msg(TUTOR, 'Учні'), TUTOR), /Учнів ще нема/, 'nothing is saved before the yes');
  step('timetable preview: 4 students, a line not understood, prices asked, nothing saved');

  calls = await msg(TUTOR, 'Марк 450, Соня 400');
  out = textOf(calls, TUTOR);
  assert.match(out, /<b>Марк<\/b>: .* · 450 грн/);
  assert.match(out, /<b>Соня<\/b>: .* · 400 грн/);
  assert.ok(keysOf(calls).some((k) => k.text === 'Так, додати всіх' && k.callback_data === 'imp:y'));
  step('per-student price reply fills the gaps and brings «Так, додати всіх»');

  calls = await tap(TUTOR, 'imp:y');
  out = textOf(calls, TUTOR);
  assert.match(out, /Готово: додав 4 з 4/);
  const codes = [...out.matchAll(/start=(\w+)/g)].map((m) => m[1]);
  assert.equal(codes.length, 4);
  const list = keysOf(await msg(TUTOR, 'Учні')).map((k) => k.text).join('\n');
  for (const n of ['Марк', 'Оля', 'Соня', 'Лев']) assert.match(list, new RegExp(n), `${n} is in the list`);
  assert.equal(textOf(await tap(TUTOR, 'imp:y'), TUTOR), '', 'a second tap adds nobody');
  step('after the yes all 4 students exist; a double tap is harmless');

  calls = await msg(TUTOR, `${DAY[other]} 10:30 Діма 300\n${DAY[third]} 12:00 Ліна 300`);
  calls = await tap(TUTOR, 'imp:y');
  out = textOf(calls, TUTOR);
  assert.match(out, /Готово: додав 1 з 2/);
  assert.match(out, /Діма<\/b> не додав\. На \S+ 10:30 уже стоїть Оля/);
  step('a clash skips only that student');

  assert.match(textOf(await msg(TUTOR, `Ніна, ${DAY[third]} 19:00, 450`), TUTOR), /Додав: <b>Ніна<\/b>/);
  assert.match(textOf(await msg(TUTOR, 'Марк заплатив 4'), TUTOR), /оплачено наперед: 4/);
  step('the old one-line add and other commands still work');

  // Pairs from a timetable are offered, never created silently.
  calls = await msg(TUTOR, `${DAY[third]} 15:00 Тая+Віра 300\n${DAY[third]} 20:00 Зоя 300`);
  out = textOf(calls, TUTOR);
  assert.match(out, /Тая і Віра<\/b> \(пара\?\)/);
  assert.ok(['imp:ye', 'imp:ys', 'imp:y1'].every((d) => keysOf(calls).some((k) => k.callback_data === d)), 'the yes says how the pair pays');
  assert.ok(!keysOf(calls).some((k) => k.callback_data === 'imp:y'));
  out = textOf(await tap(TUTOR, 'imp:ys'), TUTOR);
  assert.match(out, /Тая і Віра<\/b> тепер пара, один рахунок на пару/);
  assert.match(out, /Готово: додав 2 з 2/);
  const ul = keysOf(await msg(TUTOR, 'Учні')).map((k) => k.text).join('\n');
  assert.match(ul, /Тая 👥 · .*\(пара\)/);
  assert.match(ul, /Віра 👥 · рахунок пари/);
  step('timetable «Тая+Віра» offers a pair; one account chosen by button');

  // Birthday by chat, a cake in the list on the day.
  const kd = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kiev', day: '2-digit', month: '2-digit' }).format(new Date());
  assert.match(textOf(await msg(TUTOR, `Ніна день народження ${kd.replace('/', '.')}`), TUTOR), /Ніна/);
  assert.match(keysOf(await msg(TUTOR, 'Учні')).map((k) => k.text).join('\n'), /🎂 Ніна/);
  step('birthday set by chat, cake on the student row today');

  // Mark connects, so his lesson today can be "not confirmed yet".
  await msg(KID, `/start ${codes[0]}`);

  // 2. Export.
  calls = (await msg(TUTOR, 'Експорт')).filter((c) => c.method === 'sendDocument');
  for (let i = 0; i < 20 && calls.length < 2; i++) { await sleep(200); calls = sent.filter((c) => c.method === 'sendDocument'); }
  assert.equal(calls.length, 2, 'two documents');
  const [st, ls] = calls.map((c) => c.file);
  assert.equal(calls[0].chat_id, TUTOR);
  assert.match(st.name, /^dzvonyk-uchni-\d{4}-\d{2}-\d{2}\.csv$/);
  assert.match(ls.name, /^dzvonyk-uroky-\d{4}-\d{2}-\d{2}\.csv$/);
  assert.deepEqual([...st.bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], 'UTF-8 BOM');
  assert.deepEqual([...ls.bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], 'UTF-8 BOM');
  assert.match(st.text, /^﻿Ім'я;Розклад;Ціна, грн;Тривалість, хв;Баланс, уроків;Помітка;Пара;День народження\r\n/);
  assert.match(st.text, new RegExp(`Марк;${DAY[today]} ${String(lateHour).padStart(2, '0')}:00;450;60;4;`));
  assert.match(st.text, /Соня;\S+ 16:00;400;90;0;/);
  assert.match(st.text, /\r\nТая;[^\r\n]*;Віра, один рахунок на пару;/);
  assert.match(ls.text, /^﻿Дата;Час;Учень;Тривалість, хв;Статус;У парі з\r\n/);
  assert.match(calls[1].text, /Уроки за 90 днів: \d+/);
  step('export sends two CSV documents with a BOM: students and lessons');

  // 3. Morning digest and 4. evening wrap-up depend on the real Kyiv clock of this run.
  calls = await cron();
  out = textOf(calls, TUTOR);
  // The greeting follows the hour: «Доброго ранку!» before 12:00, «Добрий день!» or «Добрий вечір!» for a tutor who joined later.
  const HELLO = /Доброго ранку|Добрий день|Добрий вечір/;
  if (now.h >= 8) {
    assert.match(out, HELLO);
    if (now.h >= 6 && now.h < 23) {
      assert.match(out, /Сьогодні уроків: 1/);
      assert.match(out, new RegExp(`${String(lateHour).padStart(2, '0')}:00 Марк`));
      assert.match(out, /Ще не підтвердили урок: Марк/);
      assert.match(out, /Сьогодні день народження: Ніна 🎂/);
    }
    const d = calls.find((c) => c.chat_id === TUTOR && HELLO.test(c.text));
    assert.equal(d.reply_markup.inline_keyboard[0][0].web_app.url, `${base}/app/`);
    assert.doesNotMatch(textOf(await cron(), TUTOR), HELLO, 'once a day');
    step('morning digest: lessons today, unconfirmed lesson, Mini App button, sent once');
  } else {
    assert.doesNotMatch(out, HELLO, 'no digest before 08:00 Kyiv');
    notes.push(`digest content not checked here: Kyiv time ${now.h}:${String(now.mi).padStart(2, '0')} is before 08:00 (test/chat.test.ts checks it at a fixed time)`);
    step('no morning digest before 08:00 Kyiv');
  }
  if (now.h * 60 + now.mi >= 20 * 60 + 30) {
    notes.push('evening wrap-up ran on the real clock: lessons imported in this run start later today, so it only checks there is no crash');
  } else {
    assert.doesNotMatch(out, /проведено/, 'no wrap-up before 20:30 Kyiv');
    step('no evening wrap-up before 20:30 Kyiv');
  }

  // 5. A student without a weekly time: added in chat, books by buttons and /book, the tutor confirms in chat.
  const FLEX_KID = 905;
  out = textOf(await msg(TUTOR, 'Гліб, 300'), TUTOR);
  assert.match(out, /Додав: <b>Гліб<\/b>, без постійного часу, 300 грн/);
  await msg(FLEX_KID, `/start ${/start=(\w+)/.exec(out)[1]}`);
  const btn = (cs, re) => cs.flatMap((c) => c.reply_markup?.inline_keyboard?.flat() ?? []).map((x) => x.callback_data).find((d) => d && re.test(d));
  calls = await msg(FLEX_KID, '/book');
  assert.match(textOf(calls, FLEX_KID), /обери день уроку/);
  calls = await tap(FLEX_KID, btn(calls, /^bd:/));
  const hour = btn(calls, /^bs:/);
  assert.ok(hour, 'free hours of the day');
  calls = await tap(FLEX_KID, hour);
  assert.match(textOf(calls, FLEX_KID), /Запит на урок .*надіслано/);
  assert.match(textOf(calls, TUTOR), /<b>Гліб<\/b> хоче урок/);
  calls = await tap(TUTOR, btn(calls, /^wy:/));
  assert.match(textOf(calls, FLEX_KID), /записав тебе на разовий урок/);
  assert.match(textOf(calls, TUTOR), /Записав: Гліб/);
  calls = await msg(TUTOR, 'Учні');
  assert.ok(calls.flatMap((c) => c.reply_markup?.inline_keyboard?.flat() ?? []).some((x) => /Гліб 🔀/.test(x.text)), 'marked in the list');
  assert.match(textOf(await msg(TUTOR, 'Марк без розкладу'), TUTOR), /Марк тепер без постійного часу/);
  step('flexible student: added in one line, books with /book, the tutor confirms, the list marks him; «без розкладу» switches');

  // 6. «Репетиторка» chosen from the one-time question; an existing name in the «new student» shape asks «разовий чи постійний».
  calls = await tap(TUTOR, 'fm:f');
  assert.match(textOf(calls, TUTOR), /читатимуть «репетиторка підтвердила»/);
  assert.match(textOf(await msg(FLEX_KID, 'дякую'), FLEX_KID), /Передав репетиторці\./);
  calls = await msg(TUTOR, 'Гліб, сб 19:15');
  assert.match(textOf(calls, TUTOR), /<b>Гліб<\/b> уже є .*разовий, лише цього разу, чи постійний щосуботи\?/);
  assert.deepEqual(keysOf(calls).map((k) => k.text), ['Разовий урок сб 19:15', 'Зробити постійним щосуботи', 'Ні']);
  calls = await tap(TUTOR, btn(calls, /^xo:/));
  assert.match(textOf(calls, TUTOR), /Додав разовий урок: Гліб/);
  assert.match(textOf(calls, FLEX_KID), /разовий урок <b>сб \S+ 19:15<\/b>/);
  assert.match(textOf(await msg(TUTOR, 'Тиждень'), TUTOR), /19:15 Гліб \(разовий\)/);
  assert.match(textOf(await msg(TUTOR, 'Допомога'), TUTOR), /Разовий урок \(лише цього разу, не щотижня\)/);
  step('form «репетиторка» from the question; «Гліб, сб 19:15» asks разовий/постійний and makes a one-off lesson, labelled in «Тиждень»');

  console.log(`\nE2E-CHAT PASSED: ${passed} steps`);
  for (const n of notes) console.log(`note: ${n}`);
} catch (e) {
  console.error('E2E-CHAT FAILED:', e.message);
  process.exitCode = 1;
} finally {
  dev.kill();
  process.exit();
}
