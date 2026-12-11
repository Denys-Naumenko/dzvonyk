// «Репетиторка» / «репетитор» in every message about the tutor, and one-off lessons made obvious (free-range sheet, existing-name question, labels).
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { handleApi } from '../src/api';
import { handleUpdate } from '../src/bot';
import { cron, getTutor, todayText, weekText } from '../src/core';
import { localToUtc } from '../src/time';
import { Call, countQueries, fakeTelegram, makeDb } from './d1-shim';

const at = (d: number, h: number, mi = 0) => localToUtc(2026, 12, d, h * 60 + mi); // 2026-12-14 is a Monday
const calls: Call[] = [];
function initData(id: number) {
  const user = JSON.stringify({ id, first_name: 'T' }), auth = String(Math.floor(Date.now() / 1000));
  const key = createHmac('sha256', 'WebAppData').update('t').digest();
  const hash = createHmac('sha256', key).update([`auth_date=${auth}`, `user=${user}`].sort().join('\n')).digest('hex');
  return new URLSearchParams({ auth_date: auth, user, hash }).toString();
}
const texts = (cs: Call[], chat: number) => cs.filter((c) => +c.body.chat_id === chat && (c.body.text || c.body.caption)).map((c) => c.body.text ?? c.body.caption).join('\n');
const keys = (cs: Call[]) => cs.flatMap((c) => c.body.reply_markup?.inline_keyboard?.flat() ?? []).map((x: any) => x.callback_data as string).filter(Boolean);

/** One isolated bot with its own database. */
async function world() {
  const env: any = { DB: await makeDb(), BOT_TOKEN: 't', WEBHOOK_SECRET: 's', TG_API: 'http://tg', PUBLIC_URL: 'https://dzv.test' };
  const q = async (sql: string, ...a: unknown[]) => (await env.DB.prepare(sql).bind(...a).all()).results as any[];
  const msg = async (text: string, from: number) => { const n = calls.length; await handleUpdate(env, { message: { message_id: 1, text, from: { id: from, first_name: 'T' }, chat: { id: from, type: 'private' } } }); return calls.slice(n); };
  const tap = async (data: string, from: number) => { const n = calls.length; await handleUpdate(env, { callback_query: { id: 'q', data, from: { id: from }, message: { message_id: 7, chat: { id: from } } } }); return calls.slice(n); };
  const api = async (uid: number, path: string, body?: unknown) => (await handleApi(env, new Request(`https://x${path}`, body ? { method: 'POST', headers: { 'x-init-data': initData(uid) }, body: JSON.stringify(body) } : { headers: { 'x-init-data': initData(uid) } }), path)).json() as Promise<any>;
  const act = (uid: number, body: unknown) => api(uid, '/api/act', body);
  const sid = async (name: string) => (await q('SELECT id FROM students WHERE name = ? AND active = 1', name))[0].id as number;
  const code = async (name: string) => (await q('SELECT code FROM students WHERE name = ?', name))[0].code as string;
  return { env, q, msg, tap, api, act, sid, code };
}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubGlobal('fetch', fakeTelegram(calls));
});
afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

// What the family reads, in each form and before the tutor chose. Ten representative messages.
const EXPECT: Record<'f' | 'm' | 'n', RegExp[]> = {
  f: [/репетиторка пропонує перенести урок/, /разовий урок <b>[^<]+<\/b>, репетиторка підтвердила/, /репетиторка не підтвердила урок/, /Передав репетиторці\./,
    /щось сказати репетиторці/, /скасовано репетиторкою\./, /репетиторки не буде/, /коли репетиторка підтвердить/, /репетиторка завершила заняття/, /^репетиторка$/],
  m: [/репетитор пропонує перенести урок/, /разовий урок <b>[^<]+<\/b>, репетитор підтвердив/, /репетитор не підтвердив урок/, /Передав репетитору\./,
    /щось сказати репетитору/, /скасовано репетитором\./, /репетитора не буде/, /коли репетитор підтвердить/, /репетитор завершив заняття/, /^репетитор$/],
  n: [/урок пропонують перенести/, /разовий урок <b>[^<]+<\/b>, урок підтверджено/, /урок не підтверджено:/, /Передав\./,
    /щось сказати, просто/, /скасовано\. В оплату/, /уроку не буде/, /після підтвердження/, /заняття в цьому боті завершено/, /^репетитор\(ка\)$/],
};

describe.each(['f', 'm', 'n'] as const)('form %s: what families read', (form) => {
  const T = 10, MARK_KID = 11, OLIA_KID = 12;
  it('ten messages about the tutor follow the form', async () => {
    vi.setSystemTime(at(14, 7));
    const w = await world();
    await w.tap(form === 'n' ? 'role:t' : `role:t:${form}`, T);
    expect((await w.q('SELECT form FROM tutors WHERE id = ?', T))[0].form).toBe(form === 'n' ? null : form);
    await w.msg('Марк, вт 16:00, 450', T);
    await w.msg('Оля, 400', T);
    await w.msg(`/start ${await w.code('Марк')}`, MARK_KID);
    await w.msg(`/start ${await w.code('Оля')}`, OLIA_KID);
    const mark = await w.sid('Марк'), olia = await w.sid('Оля');
    const got: string[] = [];
    got.push(texts(await w.msg('перенеси Марка на четвер о 17', T), MARK_KID));
    const slots = (await w.act(OLIA_KID, { a: 'bookslots', sid: olia })).slots;
    await w.act(OLIA_KID, { a: 'book', sid: olia, ts: slots[0].ts });
    await w.act(OLIA_KID, { a: 'book', sid: olia, ts: slots[slots.length - 1].ts });
    const bk = (await w.api(T, '/api/state')).bookings;
    let n = calls.length;
    await w.act(T, { a: 'offer', id: bk[0].id, yes: true });
    got.push(texts(calls.slice(n), OLIA_KID));
    n = calls.length;
    await w.act(T, { a: 'offer', id: bk[1].id, yes: false });
    got.push(texts(calls.slice(n), OLIA_KID));
    got.push(texts(await w.msg('привіт, ми трохи запізнимось', MARK_KID), MARK_KID));
    got.push(texts(await w.msg('/help', MARK_KID), MARK_KID));
    const [ml] = await w.q("SELECT id FROM lessons WHERE student_id = ? AND status = 'planned' ORDER BY start_ts LIMIT 1", mark);
    n = calls.length;
    await w.act(T, { a: 'cancel', id: ml.id });
    got.push(texts(calls.slice(n), MARK_KID));
    n = calls.length;
    await w.act(T, { a: 'absent', ds: localToUtc(2026, 12, 14, 0) + Math.floor((slots[0].ts - localToUtc(2026, 12, 14, 0)) / 86400000) * 86400000 });
    got.push(texts(calls.slice(n), OLIA_KID));
    got.push((await w.act(OLIA_KID, { a: 'bookslots', sid: olia })).rule);
    n = calls.length;
    await w.act(T, { a: 'del', id: mark });
    got.push(texts(calls.slice(n), MARK_KID));
    got.push((await w.api(OLIA_KID, '/api/state')).students[0].tn.nom);
    EXPECT[form].forEach((re, i) => expect(got[i], `message ${i + 1}`).toMatch(re));
    // Nothing else new about the tutor reaches the family screen.
    expect(Object.keys((await w.api(OLIA_KID, '/api/state')).students[0].tn)).toEqual(['nom', 'gen', 'dat']);
    if (form !== 'n') for (const t of got.slice(0, 9)) expect(t).not.toMatch(/\(ка\)|\(ла\)/);
  });
});

describe('choosing the form', () => {
  const T = 20, T2 = 21, KID = 22;
  let w: Awaited<ReturnType<typeof world>>;
  beforeAll(async () => { vi.setSystemTime(at(14, 7)); w = await world(); });
  it('/start offers «Я репетиторка» and «Я репетитор»; the choice is saved and never asked again', async () => {
    expect(keys(await w.msg('/start', T))).toEqual(expect.arrayContaining(['role:t:f', 'role:t:m', 'role:s']));
    const cs = await w.tap('role:t:f', T);
    expect(texts(cs, T)).toMatch(/Чудово, ти репетиторка\./);
    expect(keys(cs)).not.toContain('fm:f');
    expect(keys(await w.msg('Сьогодні', T))).not.toContain('fm:f');
  });
  it('an existing tutor without a form is asked once, after the next answer; then never again', async () => {
    await w.q("INSERT INTO tutors(id, name) VALUES(?, 'Ірина')", T2);
    let cs = await w.msg('Сьогодні', T2);
    expect(texts(cs, T2)).toMatch(/Сьогодні уроків більше нема\.\nОдне питання: як мені писати про тебе/);
    expect(keys(cs)).toEqual(['fm:f', 'fm:m']);
    expect(keys(await w.msg('Тиждень', T2))).not.toContain('fm:f');
    cs = await w.tap('fm:f', T2);
    expect(texts(cs, T2)).toMatch(/Записав: учні й батьки читатимуть «репетиторка підтвердила»/);
    expect((await getTutor(w.env, T2))!.form).toBe('f');
  });
  it('«Налаштування» in the chat and the Mini App change it', async () => {
    const cs = await w.msg('Налаштування', T2);
    expect(texts(cs, T2)).toMatch(/6\. Учням я пишу про тебе: <b>репетиторка<\/b>/);
    expect(keys(cs)).toEqual(expect.arrayContaining(['fs:f', 'fs:m']));
    expect(texts(await w.tap('fs:m', T2), T2)).toMatch(/6\. Учням я пишу про тебе: <b>репетитор<\/b>/);
    expect((await w.act(T2, { a: 'set', key: 'form', val: 'f' })).ok).toBe(true);
    expect((await w.api(T2, '/api/state')).settings.form).toBe('f');
    expect((await w.act(T2, { a: 'set', key: 'form', val: 'x' })).ok).toBe(false);
    expect((await w.act(KID, { a: 'set', key: 'form', val: 'm' })).ok).toBe(false);
  });
  it('the morning digest carries the question once for a tutor who has not chosen', async () => {
    const T3 = 23;
    await w.q("INSERT INTO tutors(id, name) VALUES(?, 'Оксана')", T3);
    await w.msg('Ліза, вт 16:00, 400', T3);
    await w.q('DELETE FROM kv WHERE k = ?', `fq:${T3}`); // as if she had been here before this version
    vi.setSystemTime(at(15, 8, 5));
    let n = calls.length;
    await cron(w.env, Date.now());
    const d = calls.slice(n).find((c) => +c.body.chat_id === T3 && /уроків/.test(c.body.text ?? ''))!;
    expect(d.body.text).toMatch(/Одне питання/);
    expect(keys([d])).toEqual(['fm:f', 'fm:m']);
    await w.q('UPDATE tutors SET last_digest = NULL');
    vi.setSystemTime(at(16, 8, 5));
    n = calls.length;
    await cron(w.env, Date.now());
    expect(texts(calls.slice(n), T3)).not.toMatch(/Одне питання/);
  });
});

describe('before the migration (no tutors.form column)', () => {
  const T = 30, KID = 31;
  it('works, stays neutral, never asks, and the setting says it is not ready yet', async () => {
    vi.setSystemTime(at(14, 7));
    const w = await world();
    await w.q('ALTER TABLE tutors DROP COLUMN form');
    let cs = await w.msg('/start', T);
    cs = await w.tap('role:t:f', T);
    expect(texts(cs, T)).toMatch(/Почни з першого учня/);
    expect(texts(await w.msg('Марк, вт 16:00, 450', T), T)).toMatch(/Додав/);
    expect(keys(await w.msg('Сьогодні', T))).not.toContain('fm:f');
    await w.msg(`/start ${await w.code('Марк')}`, KID);
    expect(texts(await w.msg('привіт', KID), KID)).toMatch(/^Передав\./m);
    expect((await w.act(T, { a: 'set', key: 'form', val: 'f' })).msg).toMatch(/ще не ввімкнене/);
    expect((await w.api(KID, '/api/state')).students[0].tn.nom).toBe('репетитор(ка)');
    expect((await w.api(T, '/api/state')).settings.form).toBeNull();
  });
});

describe('one-off lessons', () => {
  const T = 40, KID = 41;
  let w: Awaited<ReturnType<typeof world>>;
  beforeAll(async () => {
    vi.setSystemTime(at(14, 7));
    w = await world();
    await w.tap('role:t:f', T);
    await w.msg('Марк, вт 16:00, 450', T);
    await w.msg('Ліза, 400, 45 хв', T);
    await w.msg(`/start ${await w.code('Марк')}`, KID);
  });
  it('chat: «Марк, сб 12:00» for an existing name asks «разовий чи постійний» instead of a duplicate error', async () => {
    let cs = await w.msg('Марк, сб 12:00', T);
    expect(texts(cs, T)).toMatch(/<b>Марк<\/b> уже є \(вт 16:00\)\. Урок <b>сб 19\.12 12:00<\/b>: разовий, лише цього разу, чи постійний щосуботи\?/);
    const k = keys(cs);
    expect(k).toEqual([`xo:${await w.sid('Марк')}:${at(19, 12) / 60000}`, `xr:${await w.sid('Марк')}:6:720`, 'no']);
    expect(k.every((x) => new TextEncoder().encode(x).length < 64)).toBe(true);
    expect(cs.flatMap((c) => c.body.reply_markup?.inline_keyboard?.flat() ?? []).map((x: any) => x.text)).toEqual(['Разовий урок сб 12:00', 'Зробити постійним щосуботи', 'Ні']);
    cs = await w.tap(k[0], T);
    expect(texts(cs, T)).toMatch(/Додав разовий урок: Марк, <b>сб 19\.12 12:00<\/b>/);
    expect(texts(cs, KID)).toMatch(/разовий урок <b>сб 19\.12 12:00<\/b>/);
    expect((await w.q('SELECT extra FROM lessons WHERE student_id = ? AND start_ts = ?', await w.sid('Марк'), at(19, 12)))[0].extra).toBe(1);
    // With a price too; «Зробити постійним» adds the weekday to the weekly hours.
    cs = await w.msg('Марк, пт 12:00, 450', T);
    cs = await w.tap(keys(cs)[1], T);
    expect(texts(cs, T)).toMatch(/Новий постійний розклад Марк: <b>вт 16:00, пт 12:00<\/b>/);
    expect(texts(await w.msg('Ні', T), T)).not.toMatch(/уже є/);
  });
  it('HELP names the one-off command near the top; the reply after adding a student names it too', async () => {
    const help = texts(await w.msg('Допомога', T), T);
    expect(help.indexOf('додай Марку урок у суботу о 12')).toBeLessThan(help.indexOf('<b>2. Далі я працюю сам</b>'));
    expect(texts(await w.msg('Тарас, ср 18:00, 400', T), T)).toMatch(/Разовий урок \(лише цього разу, не щотижня\): <code>додай Тарасу урок у суботу о 12<\/code>/);
  });
  it('the free-range sheet: 15-minute starts for a 45-minute student inside one free range, then a one-off lesson at the chosen time', async () => {
    const liza = await w.sid('Ліза');
    const r = await w.act(T, { a: 'slots', sid: liza, from: at(17, 9), to: at(17, 12) });
    const starts = r.slots.map((x: any) => x.ts);
    expect(starts[0]).toBe(at(17, 9));
    expect(starts).toContain(at(17, 9, 15));
    // The range runs on to the next lesson or the end of the working day (21:00), not only to the grid end.
    expect(starts[starts.length - 1]).toBe(at(17, 20, 15));
    // A 60-minute student gets 30-minute steps.
    expect((await w.act(T, { a: 'slots', sid: await w.sid('Марк'), from: at(17, 9), to: at(17, 11) })).slots.map((x: any) => x.ts).slice(0, 3)).toEqual([at(17, 9), at(17, 9, 30), at(17, 10)]);
    expect((await w.act(T, { a: 'extra', id: liza, ts: at(17, 9, 15) })).ok).toBe(true);
    expect((await w.q('SELECT extra, dur FROM lessons WHERE student_id = ? AND start_ts = ?', liza, at(17, 9, 15)))[0]).toEqual({ extra: 1, dur: 45 });
    expect((await w.act(T, { a: 'extra', id: await w.sid('Марк'), ts: at(17, 9, 30) })).ok).toBe(false);
    expect((await w.act(T, { a: 'slots', sid: liza, from: at(17, 9), to: at(17, 12) })).slots.map((x: any) => x.ts)).not.toContain(at(17, 9, 30));
    expect((await w.act(KID, { a: 'slots', sid: liza, from: at(17, 9), to: at(17, 12) })).slots).toEqual([]);
  });
  it('one-off lessons are labelled «разовий» in the week, today, chat texts and the student screen', async () => {
    const st = await w.api(T, '/api/state');
    const item = st.days.flatMap((d: any) => d.items).find((i: any) => i.kind === 'lesson' && i.ts === at(17, 9, 15));
    expect(item.extra).toBe(true);
    const t = (await getTutor(w.env, T))!;
    expect(await weekText(w.env, t, Date.now())).toMatch(/09:15 Ліза \(45 хв\) \(разовий\)/);
    vi.setSystemTime(at(17, 7));
    expect(await todayText(w.env, t, Date.now())).toMatch(/09:15 Ліза, 45 хв, разовий/);
    vi.setSystemTime(at(14, 7, 30));
    const ks = await w.api(KID, '/api/state');
    expect(ks.students[0].lessons.find((l: any) => l.ts === at(19, 12)).extra).toBe(true);
    expect(texts(await w.msg('/start', KID), KID)).toMatch(/сб 19\.12 12:00 \(разовий\)/);
  });
  it('the student form: a first one-off lesson for a student without a weekly time', async () => {
    const r = await w.act(T, { a: 'add', name: 'Віра', price: 400, flex: true, first: { ds: localToUtc(2026, 12, 18, 0), time: 600 } });
    expect(r.ok).toBe(true);
    expect(r.msg).toMatch(/Перший разовий урок: пт 18\.12 10:00/);
    const vira = await w.sid('Віра');
    expect((await w.q('SELECT extra FROM lessons WHERE student_id = ? AND start_ts = ?', vira, at(18, 10)))[0].extra).toBe(1);
    expect((await w.act(T, { a: 'add', name: 'Зоя', price: 400, flex: true, first: { ds: localToUtc(2026, 12, 18, 0), time: 600 } })).ok).toBe(false);
    expect((await w.q("SELECT COUNT(*) n FROM students WHERE name = 'Зоя'"))[0].n).toBe(0);
    expect((await w.act(T, { a: 'edit', id: vira, name: 'Віра', price: 400, flex: true, first: { ds: localToUtc(2026, 12, 19, 0), time: 900 } })).msg).toMatch(/Разовий урок: сб 19\.12 15:00/);
  });
  it('stays inside the D1 budget', async () => {
    const n = await countQueries(w.env.DB, () => w.msg('Марк, нд 12:00', T));
    expect(n).toBeLessThanOrEqual(40);
    const m = await countQueries(w.env.DB, () => w.act(T, { a: 'slots', sid: 1, from: at(17, 9), to: at(17, 21) }));
    expect(m).toBeLessThanOrEqual(40);
  });
});

describe('«Що нового»', () => {
  const OLD = 50, OLD2 = 51, KID = 52, NEW = 53, KID2 = 54;
  it('each tutor who used the bot before gets the entry once: from a message, a button or the cron; never students, never new tutors', async () => {
    vi.setSystemTime(at(14, 10));
    const w = await world();
    // Two tutors from before this release: students, no news key yet. One chose the form already.
    for (const [id, form] of [[OLD, null], [OLD2, 'f']] as const) {
      await w.q('INSERT INTO tutors(id, name, form) VALUES(?, ?, ?)', id, 'T', form);
      await w.q("INSERT INTO kv(k, v) VALUES(?, '1')", `fq:${id}`);
    }
    await w.msg('Марк, вт 16:00, 450', OLD);
    await w.msg('Оля, ср 16:00, 450', OLD2);
    const start = calls.length;
    // OLD's first message above already carried it; the second one does not.
    expect(calls.filter((c) => +c.body.chat_id === OLD && /Що нового/.test(c.body.text ?? ''))).toHaveLength(1);
    const news = calls.find((c) => +c.body.chat_id === OLD && /Що нового/.test(c.body.text ?? ''))!;
    expect(news.body.text).toMatch(/Можна просто тут, кнопкою нижче/);
    expect(news.body.text).not.toMatch(/—/);
    expect(keys([news])).toEqual(['fm:f', 'fm:m']);
    expect(news.body.reply_markup.inline_keyboard[0][0].web_app.url).toBe('https://dzv.test/app/');
    await w.msg('Сьогодні', OLD);
    await w.tap(`st:${await w.sid('Марк')}`, OLD);
    // A new tutor starts on this release.
    await w.tap('role:t:m', NEW);
    await w.msg('Ліна, чт 16:00, 450', NEW);
    await w.msg(`/start ${await w.code('Марк')}`, KID);
    await w.msg('привіт', KID);
    await w.msg(`/start ${await w.code('Ліна')}`, KID2);
    await cron(w.env, Date.now());
    await cron(w.env, Date.now() + 600000);
    const got = calls.slice(start).filter((c) => /Що нового/.test(c.body.text ?? '')).map((c) => +c.body.chat_id);
    expect(got.filter((x) => x === OLD)).toHaveLength(0);
    expect(got.filter((x) => x === NEW || x === KID || x === KID2)).toHaveLength(0);
    // OLD2 already got it with her own first message; never again from the cron.
    expect(calls.filter((c) => +c.body.chat_id === OLD2 && /Що нового/.test(c.body.text ?? ''))).toHaveLength(1);
    const n2 = calls.find((c) => +c.body.chat_id === OLD2 && /Що нового/.test(c.body.text ?? ''))!;
    expect(n2.body.text).toMatch(/Зараз обрано: «репетиторка»/);
    expect(keys([n2])).toEqual([]);
  });
  it('the cron sends it to a tutor who did not write, once', async () => {
    vi.setSystemTime(at(14, 10));
    const w = await world();
    await w.q("INSERT INTO tutors(id, name) VALUES(?, 'T')", OLD);
    await w.q("INSERT INTO students(tutor_id, name, price, code) VALUES(?, 'Марк', 400, 'abc')", OLD);
    await w.q("INSERT INTO contacts(tg_id, student_id) VALUES(?, 1)", KID);
    const n = calls.length;
    await cron(w.env, Date.now());
    await cron(w.env, Date.now() + 600000);
    await w.msg('Сьогодні', OLD);
    const got = calls.slice(n).filter((c) => /Що нового/.test(c.body.text ?? '')).map((c) => +c.body.chat_id);
    expect(got).toEqual([OLD]);
    // The form buttons were inside the news, so the separate question is not asked after.
    expect(calls.slice(n).filter((c) => /Одне питання/.test(c.body.text ?? ''))).toHaveLength(0);
  });
});
