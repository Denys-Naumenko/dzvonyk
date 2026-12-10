// The chat side: what the tutor and the students type and tap.
import * as c from './core';
import { matchName, overlaps, parseAbsent, parseExtra, parseMove, parsePaid, parseReschedule, parseStudent, Slot } from './logic';
import { DAY_SHORT, dayStart, hm, label, minutesOf, nextWeekday, parts } from './time';
import { b, botUsername, Cat, Env, esc, kb, send, sendCat, tg } from './tg';

const MENU = { keyboard: [[{ text: 'Сьогодні' }, { text: 'Тиждень' }], [{ text: 'Учні' }, { text: 'Гроші' }], [{ text: 'Налаштування' }, { text: 'Допомога' }], [{ text: 'Котики' }]], resize_keyboard: true };
const CATS: [Cat, string][] = [
  ['kytsia', '<b>Киця.</b> Старша з переносів. Чекає на твоє «так» з обличчям «я все бачу». Хабарі бере лише тунцем.'],
  ['bilyi', '<b>Білий.</b> Відділ нагадувань. Підходить впритул і дихає в камеру, поки учень не згадає про урок.'],
  ['kadet', '<b>Кадет.</b> Зустрічає новеньких і віддає честь після кожної команди. Зарплату просить смаколиками.'],
  ['bantyk', '<b>Пан Бантик.</b> Головний бухгалтер. Знає, хто кому винен, і дивиться так, ніби це ти.'],
  ['spliukh', '<b>Сплюх.</b> Відповідає за дні без уроків. Працює лежачи, з роботою справляється блискуче.'],
  ['shpyhun', '<b>Шпигун.</b> Стежить за розкладом з-за краю екрана. Офіційно його там нема.'],
];
const HELP = `<b>Як працює Дзвоник</b>

<b>1. Додай учнів</b>
Напиши ім'я, дні, час і ціну уроку:
<code>Марк, вт чт 16:00, 450</code>
Різний час у різні дні:
<code>Оля, вт 16:00 чт 17:30, 500</code>
Кількох одразу: кожен учень з нового рядка в одному повідомленні.
Я дам посилання. Перешли його учневі або комусь із батьків. Хто відкрив посилання, той отримує нагадування.

<b>2. Далі я працюю сам</b>
Щоранку пишу тобі уроки на день. Учням нагадую за день і за годину. Після уроку сам знімаю один урок з рахунку учня.

<b>3. Переноси</b>
Учень тисне «Перенести» і бачить лише твої вільні години. Ти відповідаєш «Так» або «Ні». Поки не відповіси, урок лишається на старому місці.
Можна й написати мені:
<code>перенеси Марка з вівторка на четвер о 17</code>
<code>у п'ятницю мене не буде</code>
Змінити постійний розклад:
<code>Марк тепер вт 17:00 чт 18:00</code>
Разовий додатковий урок:
<code>додай Марку урок у суботу о 12</code>

<b>4. Оплата</b>
Рахунок ведеться в уроках. Заплатили за 8 уроків:
<code>Марк заплатив 8</code>
Мінус означає борг. «Гроші» показує боржників і вміє їм нагадати.

<b>5. Кнопки</b>
«Сьогодні»: уроки на сьогодні.
«Тиждень»: графік на сім днів уперед.
«Учні»: список, оплата, посилання, прибрати учня.
«Налаштування»: крайній термін переносу, тривалість уроку, робочі години.
«Котики»: уся команда, яка тут працює.
Синя кнопка «Дзвоник» зліва внизу: увесь тиждень на одному екрані.`;
const STUDENT_HELP = `<b>Як це працює</b>

Я нагадую про урок за день і за годину.
Щоб перенести чи скасувати урок, натисни синю кнопку «Дзвоник» зліва внизу або «Перенести» під нагадуванням.
Новий час обираєш із вільних годин репетитора. Урок переїде, коли репетитор підтвердить.
Там же видно, скільки уроків оплачено.`;

export async function handleUpdate(env: Env, u: any) {
  const now = Date.now();
  if (u.callback_query) return onCallback(env, u.callback_query, now);
  const m = u.message;
  if (!m?.text || m.chat.type !== 'private') return;
  const uid: number = m.from.id, text: string = m.text.trim();

  if (text.startsWith('/start')) {
    const code = text.split(/\s+/)[1];
    if (code) return joinStudent(env, uid, code, now);
    if (!(await c.getTutor(env, uid)) && (await c.studentsOfContact(env, uid)).length) return studentHome(env, uid, now);
    await env.DB.prepare('INSERT OR IGNORE INTO tutors(id, name) VALUES(?, ?)').bind(uid, m.from.first_name ?? '').run();
    return sendCat(env, uid, 'kadet', `Привіт! Я <b>Дзвоник</b>. Тримаю розклад уроків замість тебе: нагадую учням, домовляюсь про переноси і рахую оплату.\n\nПочни з першого учня. Напиши ім'я, дні, час і ціну уроку:\n<code>Марк, вт чт 16:00, 450</code>\n\nЯк усе працює, розкаже кнопка «Допомога».`, MENU);
  }

  if (text === 'Котики' || text === '/cats') {
    for (const [cat, about] of CATS) await sendCat(env, uid, cat, about);
    return;
  }

  const t = await c.getTutor(env, uid);
  if (!t) {
    if ((await c.studentsOfContact(env, uid)).length) { if (text === '/help') await send(env, uid, STUDENT_HELP); return studentHome(env, uid, now); }
    return send(env, uid, 'Щоб вести свій розклад, натисни /start. Якщо ти учень, відкрий посилання від репетитора.');
  }

  if (text === 'Сьогодні') return send(env, uid, await c.todayText(env, t, now), MENU);
  if (text === 'Тиждень' || text === '/week') return send(env, uid, await c.weekText(env, t, now), env.PUBLIC_URL ? { inline_keyboard: [[{ text: 'Відкрити тиждень на весь екран', web_app: { url: `${env.PUBLIC_URL}/app/` } }]] } : MENU);
  if (text === 'Учні') return studentsList(env, t);
  if (text === 'Гроші') return money(env, t, now);
  if (text === 'Налаштування') return settings(env, t);
  if (text === '/help' || text === 'Допомога') return send(env, uid, HELP, MENU);

  const lines = text.split('\n').map((x) => x.trim()).filter(Boolean);
  if (lines.length > 1 && lines.some((l) => parseStudent(l))) {
    const out: string[] = [];
    for (const l of lines) {
      const one = parseStudent(l);
      out.push(one ? await addStudentCore(env, t, one, now) : `Не зрозумів рядок: «${esc(l)}»`);
    }
    for (let i = 0; i < out.length; i += 8) await send(env, uid, out.slice(i, i + 8).join('\n\n'));
    return send(env, uid, 'Готово. Перешли кожному учневі його посилання.');
  }

  const students = await c.studentsOf(env, t.id);

  const rs = parseReschedule(text);
  if (rs) {
    const s = matchName(students, rs.name);
    if (!s) return send(env, uid, `Не знайшов учня «${esc(rs.name)}». Список є в «Учні».`);
    const busy = await clash(env, t, rs.slots, s.id);
    if (busy) return send(env, uid, busy);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM regular WHERE student_id = ?').bind(s.id),
      ...rs.slots.map((x) => env.DB.prepare('INSERT INTO regular(student_id, weekday, time_min) VALUES(?,?,?)').bind(s.id, x.day, x.time)),
      env.DB.prepare("UPDATE moves SET status = 'declined' WHERE status = 'pending' AND lesson_id IN (SELECT id FROM lessons WHERE student_id = ? AND status = 'planned' AND start_ts = origin_ts AND start_ts > ?)").bind(s.id, now),
      env.DB.prepare("DELETE FROM lessons WHERE student_id = ? AND status = 'planned' AND start_ts = origin_ts AND start_ts > ?").bind(s.id, now),
    ]);
    await c.materialize(env, now, t.id);
    const sched = await c.schedText(env, s.id);
    await c.notifyStudent(env, s.id, `Новий постійний розклад: <b>${sched}</b>.`);
    return send(env, uid, `Новий постійний розклад ${esc(s.name)}: <b>${sched}</b>. Уроки, які ви вже перенесли окремо, лишились на своїх місцях.`);
  }

  const ex = parseExtra(text);
  if (ex) {
    const s = matchName(students, ex.name);
    if (!s) return send(env, uid, `Не знайшов учня «${esc(ex.name)}». Список є в «Учні».`);
    const ts = nextWeekday(now, ex.day, ex.time);
    const busy = await c.busyOf(env, t.id, ts - 4 * 3600000, ts + 4 * 3600000);
    if (busy.some((x) => overlaps(x, ts, t.dur))) return send(env, uid, `На ${label(ts)} уже зайнято. Обери інший час.`);
    await env.DB.prepare('INSERT OR IGNORE INTO lessons(tutor_id, student_id, origin_ts, start_ts) VALUES(?,?,?,?)').bind(t.id, s.id, ts, ts).run();
    await c.notifyStudent(env, s.id, `Додатковий урок: <b>${label(ts)}</b>.`);
    return send(env, uid, `Додав разовий урок: ${esc(s.name)}, <b>${label(ts)}</b>. Постійний розклад не змінився.`);
  }

  const mv = parseMove(text);
  if (mv) {
    const s = matchName(students, mv.name);
    if (!s) return send(env, uid, `Не знайшов учня «${esc(mv.name)}». Список є в «Учні».`);
    const ls = await c.lessonsOfStudent(env, s.id, now);
    const l = ls.find((x) => !mv.fromDay || parts(x.start_ts).wd === mv.fromDay);
    if (!l) return send(env, uid, `У ${esc(s.name)} нема такого уроку найближчим часом.`);
    const newTs = nextWeekday(now, mv.toDay, mv.time ?? minutesOf(l.start_ts));
    return send(env, uid, (await c.requestMove(env, l.id, newTs, 'tutor', now)).msg);
  }

  const absent = parseAbsent(text);
  if (absent) {
    const ds = dayStart(nextWeekday(now, absent, 23 * 60 + 59), 0);
    const ls = await c.lessonsOfTutor(env, t.id, Math.max(ds, now), ds + 24 * 3600000);
    if (!ls.length) return send(env, uid, 'На цей день уроків нема.');
    for (const l of ls) {
      const free = await c.freeFor(env, t, now, 10, l.id, ds);
      await c.notifyStudent(env, l.student_id, `Репетитора не буде ${label(l.start_ts)}. Обери інший час для цього уроку:`, c.slotButtons(l.id, free));
    }
    return send(env, uid, `Написав учням: ${ls.map((l) => esc(l.sname)).join(', ')}. Кожен обере новий час, а ти підтвердиш. Хто не обере, того урок лишиться в розкладі: скасуй його в «Тиждень».`);
  }

  const paid = parsePaid(text);
  if (paid) {
    const s = matchName(students, paid.name);
    if (!s) return send(env, uid, `Не знайшов учня «${esc(paid.name)}».`);
    const upd = await c.pay(env, s.id, paid.n);
    return send(env, uid, `Записав: ${esc(s.name)} +${paid.n} ур. Тепер ${c.balanceText(upd)}.`);
  }

  const st = parseStudent(text);
  if (st) return addStudent(env, t, st, now);
  return send(env, uid, 'Не зрозумів. Ось приклади:\n<code>Марк, вт чт 16:00, 450</code>\n<code>перенеси Марка на четвер о 17</code>\n<code>Марк заплатив 8</code>\nПовна інструкція: кнопка «Допомога».', MENU);
}

/** Says who already has one of these weekly hours, or returns nothing when all are free. */
async function clash(env: Env, t: c.Tutor, slots: Slot[], exceptStudent = 0): Promise<string | null> {
  for (const x of slots) {
    const hit = await env.DB.prepare(
      `SELECT s.name FROM regular r JOIN students s ON s.id = r.student_id
       WHERE s.tutor_id = ? AND s.active = 1 AND s.id != ? AND r.weekday = ? AND ABS(r.time_min - ?) < ?`).bind(t.id, exceptStudent, x.day, x.time, t.dur).first<{ name: string }>();
    if (hit) return `На ${DAY_SHORT[x.day]} ${hm(x.time)} уже стоїть ${esc(hit.name)}. Обери інший час або день.`;
  }
  return null;
}

async function addStudentCore(env: Env, t: c.Tutor, st: { name: string; slots: Slot[]; price: number }, now: number): Promise<string> {
  const busy = await clash(env, t, st.slots);
  if (busy) return `<b>${esc(st.name)}</b> не додав. ${busy}`;
  const code = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const r = await env.DB.prepare('INSERT INTO students(tutor_id, name, price, code) VALUES(?,?,?,?)').bind(t.id, st.name, st.price, code).run();
  const id = r.meta.last_row_id;
  await env.DB.batch(st.slots.map((x) => env.DB.prepare('INSERT INTO regular(student_id, weekday, time_min) VALUES(?,?,?)').bind(id, x.day, x.time)));
  await c.materialize(env, now, t.id);
  return `Додав: <b>${esc(st.name)}</b>, ${await c.schedText(env, id)}, ${st.price} грн за урок.\nПосилання для учня: https://t.me/${await botUsername(env)}?start=${code}`;
}

async function addStudent(env: Env, t: c.Tutor, st: { name: string; slots: Slot[]; price: number }, now: number) {
  const msg = await addStudentCore(env, t, st, now);
  return send(env, t.id, msg.startsWith('Додав') ? `${msg}\n\nПерешли його учневі або комусь із батьків, і я почну нагадувати.` : msg);
}

async function joinStudent(env: Env, uid: number, code: string, now: number) {
  const s = await env.DB.prepare('SELECT * FROM students WHERE code = ? AND active = 1').bind(code).first<c.Student>();
  if (!s) return send(env, uid, 'Це посилання вже не працює. Попроси в репетитора нове.');
  if (s.tutor_id === uid) return send(env, uid, 'Це посилання для учня. Перешли його учневі.');
  await env.DB.prepare('INSERT OR IGNORE INTO contacts(tg_id, student_id) VALUES(?,?)').bind(uid, s.id).run();
  await send(env, s.tutor_id, `<b>${esc(s.name)}</b> підключився до бота. Тепер нагадування йдуть напряму.`);
  await send(env, uid, `Привіт! Тут розклад уроків: <b>${esc(s.name)}</b>, ${await c.schedText(env, s.id)}.\n\nЯ нагадаю за день і за годину до уроку. Перенести чи скасувати урок можна кнопкою «Дзвоник» зліва внизу.`);
  return studentHome(env, uid, now);
}

async function studentHome(env: Env, uid: number, now: number) {
  for (const s of await c.studentsOfContact(env, uid)) {
    const ls = await c.lessonsOfStudent(env, s.id, now);
    await send(env, uid, `<b>${esc(s.name)}</b>, найближчі уроки:\n${ls.slice(0, 4).map((l) => label(l.start_ts)).join('\n') || 'поки нема'}\n\nОплата: ${c.balanceText(s)}.`,
      ls[0] ? kb([[b('Перенести найближчий', `mv:${ls[0].id}`)]]) : undefined);
  }
}

async function studentsList(env: Env, t: c.Tutor) {
  const list = await c.studentsOf(env, t.id);
  if (!list.length) return send(env, t.id, 'Учнів ще нема. Напиши, наприклад:\n<code>Марк, вт чт 16:00, 450</code>');
  return send(env, t.id, '<b>Учні</b>. Тисни на учня, щоб записати оплату чи взяти посилання.', kb(list.map((s) => [b(`${s.name} · ${c.balanceText(s)}`, `st:${s.id}`)])));
}

async function studentCard(env: Env, t: c.Tutor, id: number) {
  const s = await c.getStudent(env, id);
  if (!s || s.tutor_id !== t.id) return;
  const link = `https://t.me/${await botUsername(env)}?start=${s.code}`;
  return send(env, t.id, `<b>${esc(s.name)}</b>\n${await c.schedText(env, s.id)} · ${s.price} грн\nОплата: ${c.balanceText(s)}\n\nПосилання для учня:\n${link}`,
    kb([[b('+1 урок', `pay:${s.id}:1`), b('+4', `pay:${s.id}:4`), b('+8', `pay:${s.id}:8`)], [b('Прибрати учня', `del:${s.id}`)]]));
}

async function money(env: Env, t: c.Tutor, now: number) {
  const p = parts(now), from = dayStart(now, 1 - p.d);
  const done = await env.DB.prepare("SELECT COUNT(*) n FROM lessons WHERE tutor_id = ? AND status = 'done' AND start_ts >= ?").bind(t.id, from).first<{ n: number }>();
  const debt = (await c.studentsOf(env, t.id)).filter((s) => s.balance < 0);
  const lines = debt.map((s) => `${esc(s.name)}, ${-s.balance} ур., ${-s.balance * s.price} грн`);
  return sendCat(env, t.id, 'bantyk', `<b>Цього місяця проведено уроків: ${done?.n ?? 0}</b>\n${debt.length ? 'Не оплачено:\n' + lines.join('\n') : 'Боргів нема.'}`,
    debt.length ? kb([[b('Нагадати боржникам', 'debt')]]) : undefined);
}

function settingsView(t: c.Tutor) {
  const opt = (key: string, cur: number, vals: number[], f: (v: number) => string) => vals.map((v) => b((v === cur ? '● ' : '') + f(v), `set:${key}:${v}`));
  return {
    text: `<b>Налаштування</b>\nКнопки нижче йдуть у тому ж порядку.\n\n1. Учень сам переносить не пізніше ніж за <b>${t.deadline_h} год</b> до уроку.\n2. Урок триває <b>${t.dur} хв</b>.\n3. Початок робочого дня: <b>${hm(t.work_start)}</b>.\n4. Кінець робочого дня: <b>${hm(t.work_end)}</b>.\n5. Нагадування учню: <b>${t.remind_day ? 'за день і за годину' : 'лише за годину'}</b>.\n\nНагадування отримує кожен, хто відкрив посилання учня: сам учень, хтось із батьків або обоє.`,
    markup: kb([
      opt('deadline_h', t.deadline_h, [6, 12, 24], (v) => `${v} год`),
      opt('dur', t.dur, [45, 60, 90], (v) => `${v} хв`),
      opt('work_start', t.work_start, [480, 540, 600, 720, 840], (v) => `з ${v / 60}`),
      opt('work_end', t.work_end, [1080, 1200, 1260, 1320], (v) => `до ${v / 60}`),
      opt('remind_day', t.remind_day, [1, 0], (v) => (v ? 'день + година' : 'лише година')),
    ]),
  };
}
const settings = (env: Env, t: c.Tutor) => { const v = settingsView(t); return send(env, t.id, v.text, v.markup); };
const SETTABLE = ['deadline_h', 'dur', 'work_start', 'work_end', 'remind_day'];

async function onCallback(env: Env, q: any, now: number) {
  const uid: number = q.from.id, [a, x, y] = String(q.data).split(':'), id = +x;
  const chat = q.message?.chat.id, mid = q.message?.message_id;
  const answer = (text = '') => tg(env, 'answerCallbackQuery', { callback_query_id: q.id, text: text.replace(/<[^>]+>/g, '').slice(0, 190) });
  const replace = (text: string, markup?: unknown) => q.message?.photo
    ? tg(env, 'editMessageCaption', { chat_id: chat, message_id: mid, caption: text, parse_mode: 'HTML', reply_markup: markup })
    : tg(env, 'editMessageText', { chat_id: chat, message_id: mid, text, parse_mode: 'HTML', reply_markup: markup });
  const t = await c.getTutor(env, uid);

  if (a === 'ok') {
    const l = await c.getLesson(env, id);
    if (l) await env.DB.prepare('UPDATE lessons SET confirmed = 1 WHERE id = ?').bind(id).run();
    await answer('Чудово!');
    return l ? replace(`Урок <b>${label(l.start_ts)}</b>. Чекаю!`) : undefined;
  }
  if (a === 'mv') {
    const l = await c.getLesson(env, id);
    if (!l || l.status !== 'planned') return answer('Цього уроку вже нема.');
    const tutor = (await c.getTutor(env, l.tutor_id))!;
    if (l.start_ts - now < tutor.deadline_h * 3600000) { await answer(); return send(env, uid, `До уроку менше ніж ${tutor.deadline_h} год, самому переносити вже запізно. Напиши репетитору напряму.`); }
    const free = await c.freeFor(env, tutor, now, 7, l.id);
    await answer();
    return send(env, uid, free.length ? `Урок ${label(l.start_ts)}. Коли зручно?` : 'Вільних годин на найближчий тиждень нема. Напиши репетитору напряму.', free.length ? c.slotButtons(l.id, free) : undefined);
  }
  if (a === 'ms') {
    const l = await c.getLesson(env, id);
    const by = l && uid === l.tutor_id ? 'tutor' : 'student';
    const r = await c.requestMove(env, id, +y * 60000, by, now);
    await answer();
    return replace(r.msg);
  }
  if (a === 'ma' || a === 'md') { const r = await c.resolveMove(env, id, a === 'ma', uid, now); await answer(); return replace(r.msg); }

  if (!t) return answer();
  if (a === 'st') { await answer(); return studentCard(env, t, id); }
  if (a === 'pay') {
    const s = await c.getStudent(env, id);
    if (!s || s.tutor_id !== t.id) return answer();
    const upd = await c.pay(env, id, +y);
    await answer(`${s.name}: +${y}`);
    return send(env, uid, `Записав: ${esc(s.name)} +${y} ур. Тепер ${c.balanceText(upd)}.`);
  }
  if (a === 'del') {
    const s = await c.getStudent(env, id);
    if (!s || s.tutor_id !== t.id) return answer();
    await env.DB.batch([
      env.DB.prepare('UPDATE students SET active = 0 WHERE id = ?').bind(id),
      env.DB.prepare("UPDATE lessons SET status = 'cancelled' WHERE student_id = ? AND status = 'planned'").bind(id),
    ]);
    await answer();
    return replace(`Прибрав учня ${esc(s.name)} і його майбутні уроки.`);
  }
  if (a === 'late') {
    const l = await c.getLesson(env, id);
    if (!l || l.tutor_id !== t.id) return answer();
    if (y === '1') await c.pay(env, l.student_id, -1);
    await answer();
    return replace(y === '1' ? `Урок ${esc(l.sname)} ${label(l.start_ts)} зараховано в оплату.` : `Урок ${esc(l.sname)} ${label(l.start_ts)} не рахую.`);
  }
  if (a === 'debt') {
    const debt = (await c.studentsOf(env, t.id)).filter((s) => s.balance < 0);
    for (const s of debt) await c.notifyStudent(env, s.id, `Нагадування про оплату: не оплачено ${-s.balance} ур., ${-s.balance * s.price} грн.`);
    return answer(`Нагадав: ${debt.length}`);
  }
  if (a === 'set' && SETTABLE.includes(x)) {
    await env.DB.prepare(`UPDATE tutors SET ${x} = ? WHERE id = ?`).bind(+y, t.id).run();
    const v = settingsView((await c.getTutor(env, uid))!);
    await answer('Збережено');
    return replace(v.text, v.markup);
  }
  return answer();
}
