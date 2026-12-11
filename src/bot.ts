// The chat side: what the tutor and the students type and tap.
import * as c from './core';
import { checkHours, DURS, firstOverlap, ImportItem, matchName, okIcon, overlaps, parseAbsent, parseAdjust, parseDuration, parseExtra, parseImportPrices, parseMove, parseNote, parsePaid, parsePrice, parseReschedule, parseStudent, parseTimetable, plural, Slot, Timetable } from './logic';
import { atDay, DAY_SHORT, dayStart, hm, label, minutesOf, nextWeekday, parts } from './time';
import { b, botUsername, Cat, Env, esc, kb, send, sendCat, sendDocument, tg } from './tg';

const MENU = { keyboard: [[{ text: 'Сьогодні' }, { text: 'Тиждень' }], [{ text: 'Учні' }, { text: 'Гроші' }], [{ text: 'Налаштування' }, { text: 'Допомога' }], [{ text: 'Не відбувся' }, { text: 'Котики' }, { text: 'Демо' }]], resize_keyboard: true };
const demoButton = (env: Env) => (env.PUBLIC_URL ? { inline_keyboard: [[{ text: 'Відкрити демо', web_app: { url: `${env.PUBLIC_URL}/app/?demo` } }]] } : undefined);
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
Якщо урок цього учня довший чи коротший за звичайний, додай тривалість:
<code>Марк, вт чт 16:00, 450, 90 хв</code>
Кількох одразу: кожен учень з нового рядка в одному повідомленні.
Або встав увесь розклад з нотаток як є, наприклад:
<code>Пн: 9:00 Марк, 10:30 Оля (500)
Вт: 15:00 Лев 90хв
Сб 10-11 Іра</code>
Я покажу, кого розпізнав і які рядки не зрозумів, спитаю ціну, якої нема, і додам усіх лише після «Так, додати всіх».
Я дам посилання. Перешли його учневі або комусь із батьків. Хто відкрив посилання, той отримує нагадування.

<b>2. Далі я працюю сам</b>
Щоранку після 8:00 пишу тобі уроки на день і що потребує уваги: запити на перенос, борги тих, хто сьогодні прийде, непідтверджені уроки. Якщо уроків нема, пишу лише тоді, коли щось чекає на тебе.
Увечері після 20:30 надсилаю підсумок дня: кожен урок кнопкою. Якщо урок не відбувся чи учня не було, натисни на нього.
Учням нагадую за день і за годину. Після уроку сам знімаю один урок з рахунку учня.
Якщо урок не відбувся, натисни «Не відбувся» і обери урок. Далі два варіанти:
«Не відбувся, повернути урок»: урок не рахується, повертаю його на рахунок.
«Учня не було, зарахувати»: урок лишається в оплаті, а сім'ї я пишу, що про пропуск не попередили вчасно.
Якщо учень щось напише мені, я перешлю це тобі.

<b>3. Переноси</b>
Учень тисне «Перенести» і бачить лише твої вільні години. Ти відповідаєш «Так» або «Ні». Поки не відповіси, урок лишається на старому місці.
Можна й написати мені:
<code>перенеси Марка з вівторка на четвер о 17</code>
Якщо вже домовились по телефону, під моєю відповіддю є кнопка «перенести одразу».
Коли тебе не буде:
<code>завтра мене не буде</code>
<code>у п'ятницю мене не буде</code>
Я покажу уроки того дня і спитаю, чи писати учням. Ці уроки в оплату не підуть.
Змінити постійний розклад:
<code>Марк тепер вт 17:00 чт 18:00</code>
Разовий додатковий урок:
<code>додай Марку урок у суботу о 12</code>

<b>4. Оплата</b>
Рахунок ведеться в уроках. Заплатили за 8 уроків:
<code>Марк заплатив 8</code>
Виправити помилку: <code>Марк мінус 2</code> або <code>Марк баланс 5</code>
Змінити ціну: <code>Марк ціна 500</code>
Змінити тривалість уроку одного учня: <code>Марк тривалість 90</code> (30, 45, 60, 90 або 120 хв)
Мінус означає борг. «Гроші» показує боржників і вміє їм нагадати.

<b>5. Кнопки</b>
«Сьогодні»: уроки на сьогодні.
«Тиждень»: графік на сім днів уперед.
«Учні»: список, оплата, посилання, помітка, прибрати учня.
Помітка: коротка примітка про учня, яку бачиш лише ти. Зручно, коли є двоє з однаковим іменем. Кнопка «Помітка» в картці учня або <code>Марк помітка: 7 клас, НМТ</code>
Іконка: учень сам обирає собі значок на екрані «Дзвоник», або ти ставиш його в картці учня там само. Вона стоїть перед ім'ям у списках.
«Не відбувся»: урок, якого не було, або урок, на який учень не прийшов.
«Налаштування»: крайній термін переносу, тривалість уроку, робочі години, нагадування.
Робочі години для кожного дня окремо і вихідні дні задаються на екрані «Дзвоник», шестерня вгорі.
«Котики»: уся команда, яка тут працює.
«Демо»: Дзвоник із тестовими учнями й підказками, щоб спробувати без ризику.
<code>Експорт</code> або /export: два файли CSV для Excel чи Google Таблиць, учні з розкладом і оплатою та уроки за 90 днів.

<b>6. Екран «Дзвоник»</b>
Синя кнопка зліва внизу відкриває все те саме кнопками, без набору тексту. Вкладки: «Сьогодні» (цифри дня, найближчий урок, запити на перенос), «Тиждень», «Місяць», «Учні» (додати й змінити учня, оплата, помітка, разовий урок), «Гроші». Шестерня вгорі відкриває налаштування, там же години по днях і вихідні.
`;
const STUDENT_HELP = `<b>Як це працює</b>

Я нагадую про урок за день і за годину.
Щоб перенести чи скасувати урок, натисни кнопку під повідомленням або синю кнопку «Дзвоник» зліва внизу.
Якщо треба щось сказати репетитору, просто напиши сюди, я передам.
На екрані «Дзвоник» також є відлік до уроку, кнопка «Буду», стан запиту на перенос та історія уроків і оплат.
Новий час обираєш із вільних годин репетитора. Урок переїде, коли репетитор підтвердить.
Там же видно, скільки уроків оплачено, і можна обрати собі іконку.`;

const kidOnly = async (env: Env, t: c.Tutor | null, kids: c.Student[]) => !!t && kids.length > 0 && !(await c.studentsOf(env, t.id)).length;
const greet = (env: Env, uid: number) => sendCat(env, uid, 'kadet', `Привіт! Я <b>Дзвоник</b>. Тримаю розклад уроків замість тебе: нагадую учням, домовляюсь про переноси і рахую оплату.\n\nПочни з першого учня. Напиши ім'я, дні, час і ціну уроку:\n<code>Марк, вт чт 16:00, 450</code>\n\nМаєш розклад у нотатках? Встав його цілим повідомленням, я розберу.\n\nЯк усе працює, розкаже кнопка «Допомога».`, MENU);
const notFound = (env: Env, uid: number, name: string) => send(env, uid, `Не знайшов учня «${esc(name)}». Пиши ім'я так, як воно стоїть у списку «Учні».`);

export async function handleUpdate(env: Env, u: any) {
  const now = Date.now();
  if (u.callback_query) return onCallback(env, u.callback_query, now);
  const m = u.message;
  if (!m?.text || m.chat.type !== 'private') return;
  const uid: number = m.from.id, text: string = m.text.trim();

  if (text.startsWith('/start')) {
    const code = text.split(/\s+/)[1];
    if (code) return joinStudent(env, uid, code, now);
    const me = await c.getTutor(env, uid), mine = await c.studentsOfContact(env, uid);
    if (me && !(await kidOnly(env, me, mine))) return greet(env, uid);
    if (mine.length) return studentHome(env, uid, now);
    return send(env, uid, 'Привіт! Я <b>Дзвоник</b>, тримаю розклад уроків. Хто ти?', { inline_keyboard: [[b('Я репетитор', 'role:t')], [b('Я учень або хтось із батьків', 'role:s')], ...(demoButton(env)?.inline_keyboard ?? [])] });
  }

  if (text === 'Демо' || text === '/demo') return send(env, uid, 'Демо показує Дзвоник із тестовими учнями й веде за руку: спершу екран репетитора, потім екран учня. Нічого не зберігається, справжній розклад не зміниться.', demoButton(env));
  if (text === 'Котики' || text === '/cats') {
    for (const [cat, about] of CATS) await sendCat(env, uid, cat, about);
    return;
  }

  // The tutor pressed «Помітка» on a student card: the next message is that note.
  const kvs = (await env.DB.prepare('SELECT k, v FROM kv WHERE k IN (?, ?)').bind(`note:${uid}`, `imp:${uid}`).all<{ k: string; v: string }>()).results;
  const waitNote = kvs.find((x) => x.k === `note:${uid}`);
  if (waitNote) {
    await env.DB.prepare('DELETE FROM kv WHERE k = ?').bind(`note:${uid}`).run();
    const s = await c.getStudent(env, +waitNote.v);
    if (s && s.tutor_id === uid && !MENU.keyboard.flat().some((k) => k.text === text) && !text.startsWith('/')) {
      await env.DB.prepare('UPDATE students SET note = ? WHERE id = ?').bind(text.slice(0, 200), s.id).run();
      return send(env, uid, `Помітку для ${esc(s.name)} збережено. Її бачиш лише ти.`, MENU);
    }
  }

  // A timetable import waits for prices: a bare number or "Марк 450, Оля 500" answers it.
  const imp = pendingOf(kvs.find((x) => x.k === `imp:${uid}`)?.v, now);
  if (imp && imp.items.some((x) => x.price === undefined)) {
    const pr = parseImportPrices(text, imp.items.filter((x) => x.price === undefined).map((x) => x.name));
    const me = pr && (await c.getTutor(env, uid));
    if (pr && me) {
      for (const it of imp.items) if (it.price === undefined) it.price = pr.all ?? pr.each?.[it.name];
      await savePending(env, uid, imp);
      const v = await importView(env, me, imp);
      return send(env, uid, v.text, v.markup);
    }
  }

  const lines = text.split('\n').map((x) => x.trim()).filter(Boolean);
  const adding = lines.some((l) => parseStudent(l));
  let t = await c.getTutor(env, uid);
  const kids = await c.studentsOfContact(env, uid);
  // Someone who pressed "tutor" by mistake and then opened a student link is a student, until they add a student of their own.
  if (!adding && (await kidOnly(env, t, kids))) t = null;
  if (!t) {
    if (!kids.length) return send(env, uid, 'Натисни /start, щоб почати. Якщо ти учень, відкрий посилання від репетитора.');
    if (text === '/help') return send(env, uid, STUDENT_HELP);
    if (!text.startsWith('/')) {
      for (const tid of [...new Set(kids.map((s) => s.tutor_id))])
        await send(env, tid, `<b>${esc(kids.filter((s) => s.tutor_id === tid).map((s) => s.name).join(', '))}</b> пише:\n${esc(text.slice(0, 1000))}`);
      await send(env, uid, 'Передав репетитору. Перенести чи скасувати урок можна кнопками нижче.');
    }
    return studentHome(env, uid, now);
  }

  if (text === 'Сьогодні') return send(env, uid, await c.todayText(env, t, now), MENU);
  if (text === 'Тиждень' || text === '/week') return send(env, uid, await c.weekText(env, t, now), env.PUBLIC_URL ? { inline_keyboard: [[{ text: 'Відкрити тиждень на весь екран', web_app: { url: `${env.PUBLIC_URL}/app/` } }]] } : MENU);
  if (text === 'Учні') return studentsList(env, t);
  if (text === 'Гроші') return money(env, t, now);
  if (text === 'Налаштування') return settings(env, t);
  if (text === '/help' || text === 'Допомога') return send(env, uid, HELP, MENU);
  if (text === 'Експорт' || text === '/export') {
    const e = await c.exportCsv(env, t, now);
    // The BOM makes Excel read the file as UTF-8, so Cyrillic names are not garbled.
    await sendDocument(env, uid, `dzvonyk-uchni-${e.date}.csv`, '\uFEFF' + e.students, `Учні: ${e.nStudents}. Розклад, ціна, рахунок в уроках, помітка.`);
    await sendDocument(env, uid, `dzvonyk-uroky-${e.date}.csv`, '\uFEFF' + e.lessons, `Уроки за 90 днів: ${e.nLessons}.`);
    return;
  }
  if (text === 'Не відбувся') {
    const ls = [...(await c.startedPlanned(env, t.id, now)), ...(await c.recentDone(env, t.id, now))];
    if (!ls.length) return send(env, uid, 'За останні три дні проведених уроків нема.', MENU);
    return send(env, uid, 'Який урок? Далі обереш: повернути урок на рахунок чи зарахувати, бо учня не було.',
      kb(ls.map((l) => [b(`${label(l.start_ts)} ${c.withIcon(l.sname, l.icon)}${l.status === 'noshow' ? ' (учня не було)' : ''}`, `nx:${l.id}`)])));
  }

  if (lines.length > 1 && adding) {
    const out: string[] = [];
    for (const l of lines) {
      const one = parseStudent(l);
      out.push(one ? await addStudentCore(env, t, one, now) : `Не зрозумів рядок: «${esc(l)}»`);
    }
    for (let i = 0; i < out.length; i += 8) await send(env, uid, out.slice(i, i + 8).join('\n\n'));
    return send(env, uid, 'Готово. Перешли кожному учневі його посилання.', MENU);
  }

  // Not the old "Марк, вт 16:00, 450" lines: maybe a whole timetable pasted from notes.
  if (lines.length > 1 && !adding) {
    const tt = parseTimetable(text);
    if (tt) return importStart(env, t, tt, now);
  }

  const students = await c.studentsOf(env, t.id);

  const rs = parseReschedule(text);
  if (rs) {
    const s = matchName(students, rs.name);
    if (!s) return notFound(env, uid, rs.name);
    return send(env, uid, (await reschedule(env, t, s, rs.slots, now)).msg);
  }

  const ex = parseExtra(text);
  if (ex) {
    const s = matchName(students, ex.name);
    if (!s) return notFound(env, uid, ex.name);
    const ts = nextWeekday(now, ex.day, ex.time), dur = c.durOf(s, t);
    const busy = await c.busyOf(env, t.id, ts - 4 * 3600000, ts + 4 * 3600000);
    if (busy.some((x) => overlaps(x.ts, x.dur, ts, dur))) return send(env, uid, `На ${label(ts)} уже зайнято. Обери інший час.`);
    const near = ts - now < 24 * 3600000 ? 1 : 0;
    const ins = (origin: number) => env.DB.prepare('INSERT OR IGNORE INTO lessons(tutor_id, student_id, origin_ts, start_ts, extra, r24, dur) VALUES(?,?,?,?,1,?,?)').bind(t!.id, s.id, origin, ts, near, dur).run();
    // The same student may already have a cancelled or moved lesson that started at this very minute.
    if (!(await ins(ts)).meta.changes && !(await ins(ts + 1000)).meta.changes) return send(env, uid, 'Не вдалося додати цей урок. Спробуй інший час.');
    await c.notifyStudent(env, s.id, `<b>${esc(s.name)}</b>: додатковий урок <b>${label(ts)}</b>.`);
    return send(env, uid, `Додав разовий урок: ${esc(s.name)}, <b>${label(ts)}</b>. Постійний розклад не змінився.`);
  }

  const mv = parseMove(text);
  if (mv) {
    const s = matchName(students, mv.name);
    if (!s) return notFound(env, uid, mv.name);
    const ls = await c.lessonsOfStudent(env, s.id, now);
    const l = ls.find((x) => !mv.fromDay || parts(x.start_ts).wd === mv.fromDay);
    if (!l) return send(env, uid, `У ${esc(s.name)} нема такого уроку найближчим часом.`);
    const time = mv.time ?? minutesOf(l.start_ts);
    let newTs: number;
    if (mv.toOffset !== null) newTs = atDay(dayStart(now, mv.toOffset), time);
    else {
      // The target day is taken in the week of the lesson itself, not in the week of today.
      const shift = mv.toDay! - parts(l.start_ts).wd;
      newTs = atDay(dayStart(l.start_ts, shift), time);
      if (newTs <= now) newTs = atDay(dayStart(l.start_ts, shift + 7), time);
    }
    const wd = parts(newTs).wd, h = c.hoursOfTutor(t)[wd];
    if (!h) return send(env, uid, `${DAY_SHORT[wd]} у тебе вихідний. Якщо так і треба, зміни години на екрані «Дзвоник», шестерня вгорі.`);
    if (time < h[0] || time + l.dur > h[1]) return send(env, uid, `${hm(time)} поза твоїми робочими годинами (${DAY_SHORT[wd]} ${hm(h[0])}–${hm(h[1])}). Якщо так і треба, зміни години в «Налаштування».`);
    const r = await c.requestMove(env, l.id, newTs, 'tutor', now);
    return send(env, uid, r.msg, r.moveId ? kb([[b('Уже домовились, перенести одразу', `mf:${r.moveId}`)]]) : undefined);
  }

  const absent = parseAbsent(text);
  if (absent) {
    const ds = absent.offset !== undefined ? dayStart(now, absent.offset) : dayStart(nextWeekday(now, absent.wd!, 23 * 60 + 59), 0);
    const ls = await c.lessonsOfTutor(env, t.id, Math.max(ds, now), dayStart(ds, 1));
    if (!ls.length) return send(env, uid, `На ${label(ds).slice(0, 8)} уроків нема.`);
    return send(env, uid, `<b>${label(ds).slice(0, 8)}</b>, уроки:\n${ls.map((l) => `${hm(minutesOf(l.start_ts))} ${esc(l.sname)}`).join('\n')}\n\nНаписати учням, що тебе не буде? Ці уроки не підуть в оплату, кожен обере собі новий час.`,
      kb([[b('Так, написати', `ab:${ds / 60000}`), b('Ні', 'no')]]));
  }

  const paid = parsePaid(text);
  if (paid) {
    const s = matchName(students, paid.name);
    if (!s) return notFound(env, uid, paid.name);
    if (paid.n < 1) return send(env, uid, 'Скільки уроків оплачено?');
    if (paid.n > 30) {
      const k = s.price > 0 ? Math.round(paid.n / s.price) : 0;
      if (k < 1 || k > 40) return send(env, uid, `Рахунок я веду в уроках, а не в гривнях. Напиши, за скільки уроків заплатили, наприклад: <code>${esc(s.name.split(' ')[0])} заплатив 8</code>`);
      return send(env, uid, `Рахунок я веду в уроках. ${paid.n} грн за ціною ${s.price} грн це <b>${k} ур.</b> Записати?`, kb([[b(`Так, +${k} ур.`, `pay:${s.id}:${k}`), b('Ні', 'no')]]));
    }
    const upd = await c.pay(env, s.id, paid.n);
    return send(env, uid, `Записав: ${esc(s.name)} +${paid.n} ур. Тепер ${c.balanceText(upd)}.`);
  }

  const adj = parseAdjust(text);
  if (adj) {
    const s = matchName(students, adj.name);
    if (!s) return notFound(env, uid, adj.name);
    const n = Math.min(60, Math.abs(adj.n));
    if (adj.op === 'баланс') await env.DB.prepare('UPDATE students SET balance = ? WHERE id = ?').bind(Math.max(-60, Math.min(60, adj.n)), s.id).run();
    const upd = adj.op === 'баланс' ? (await c.getStudent(env, s.id))! : await c.pay(env, s.id, adj.op === 'мінус' ? -n : n);
    return send(env, uid, `Виправив рахунок ${esc(s.name)}. Тепер ${c.balanceText(upd)}.`);
  }

  const nt = parseNote(text);
  if (nt) {
    const s = matchName(students, nt.name);
    if (!s) return send(env, uid, `Не знайшов учня «${esc(nt.name)}». Якщо є учні з однаковим іменем, відкрий потрібного в «Учні» і натисни «Помітка».`);
    await env.DB.prepare('UPDATE students SET note = ? WHERE id = ?').bind(nt.note, s.id).run();
    return send(env, uid, nt.note ? `Помітку для ${esc(s.name)} збережено: «${esc(nt.note)}». Її бачиш лише ти.` : `Помітку для ${esc(s.name)} прибрав.`);
  }

  const du = parseDuration(text);
  if (du) {
    const s = matchName(students, du.name);
    if (!s) return notFound(env, uid, du.name);
    return send(env, uid, (await setStudentDur(env, t, s, du.dur, now)).msg);
  }

  const pr = parsePrice(text);
  if (pr) {
    const s = matchName(students, pr.name);
    if (!s) return notFound(env, uid, pr.name);
    await env.DB.prepare('UPDATE students SET price = ? WHERE id = ?').bind(pr.price, s.id).run();
    return send(env, uid, `Нова ціна уроку ${esc(s.name)}: <b>${pr.price} грн</b>. Рахунок в уроках не змінився, борг у гривнях тепер рахується за новою ціною.`);
  }

  const st = parseStudent(text);
  if (st) return addStudent(env, t, st, now);
  if (text.includes(',')) return send(env, uid, 'Схоже, ти додаєш учня, але я не розібрав рядок. Потрібні три частини через кому: ім\'я, дні з часом, ціна. Тривалість можна дописати четвертою.\n<code>Марк, вт чт 16:00, 450</code>\n<code>Оля, вт 16:00 чт 17:30, 500</code>\n<code>Ліза, пт 15:00, 600, 90 хв</code>\nДні пиши скорочено (пн вт ср чт пт сб нд), час як 16:00.', MENU);
  return send(env, uid, 'Не зрозумів. Ось приклади:\n<code>Марк, вт чт 16:00, 450</code>\n<code>перенеси Марка на четвер о 17</code>\n<code>Марк заплатив 8</code>\n<code>завтра мене не буде</code>\nПовна інструкція: кнопка «Допомога».', MENU);
}

/** Says who already has one of these weekly hours, or returns nothing when all are free. `dur` is the length of the new lessons. */
export async function clash(env: Env, t: c.Tutor, slots: Slot[], now: number, exceptStudent = 0, dur = t.dur): Promise<string | null> {
  const reg = (await env.DB.prepare(
    `SELECT s.name, r.weekday, r.time_min, COALESCE(s.dur, ?) dur FROM regular r JOIN students s ON s.id = r.student_id
     WHERE s.tutor_id = ? AND s.active = 1 AND s.id != ?`).bind(t.dur, t.id, exceptStudent).all<{ name: string; weekday: number; time_min: number; dur: number }>()).results;
  // Minutes from midnight are enough here: both sides fall on the same weekday.
  const hit = (aMin: number, aDur: number, x: Slot) => overlaps(aMin * 60000, aDur, x.time * 60000, dur);
  for (const x of slots) {
    const r = reg.find((r) => r.weekday === x.day && hit(r.time_min, r.dur, x));
    if (r) return `На ${DAY_SHORT[x.day]} ${hm(x.time)} уже стоїть ${esc(r.name)}. Обери інший час або день.`;
  }
  // Moved lessons, one-off lessons and hours already offered to someone live outside the weekly schedule.
  const oneOff = (await env.DB.prepare(
    `SELECT l.start_ts ts, s.name, COALESCE(l.dur, s.dur, ?) dur FROM lessons l JOIN students s ON s.id = l.student_id
      WHERE l.tutor_id = ? AND l.status = 'planned' AND l.start_ts > ? AND (l.start_ts != l.origin_ts OR l.extra = 1)
     UNION ALL
     SELECT m.new_ts ts, s.name, COALESCE(l.dur, s.dur, ?) dur FROM moves m JOIN lessons l ON l.id = m.lesson_id JOIN students s ON s.id = l.student_id
      WHERE l.tutor_id = ? AND l.status = 'planned' AND m.status = 'pending' AND m.new_ts > ?`).bind(t.dur, t.id, now, t.dur, t.id, now).all<{ ts: number; name: string; dur: number }>()).results;
  for (const o of oneOff) for (const x of slots)
    if (parts(o.ts).wd === x.day && hit(minutesOf(o.ts), o.dur, x))
      return `На ${label(o.ts)} уже стоїть разовий урок: ${esc(o.name)}. Обери інший час або спершу перенеси той урок.`;
  return null;
}

export const durError = `Тривалість уроку може бути ${DURS.slice(0, -1).join(', ')} або ${DURS[DURS.length - 1]} хв.`;
/** What goes into students.dur: null when it is the tutor's default, so the student follows later changes of the default. */
const storedDur = (t: c.Tutor, dur: number) => (dur === t.dur ? null : dur);

export async function addStudentCore(env: Env, t: c.Tutor, st: { name: string; slots: Slot[]; price: number; dur?: number; icon?: string }, now: number, materialize = true): Promise<string> {
  const dur = st.dur ?? t.dur;
  if (!DURS.includes(dur)) return `<b>${esc(st.name)}</b> не додав. ${durError}`;
  const busy = await clash(env, t, st.slots, now, 0, dur);
  if (busy) return `<b>${esc(st.name)}</b> не додав. ${busy}`;
  const code = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const r = await env.DB.prepare('INSERT INTO students(tutor_id, name, price, code, dur, icon) VALUES(?,?,?,?,?,?)').bind(t.id, st.name, st.price, code, storedDur(t, dur), okIcon(st.icon) ? st.icon : '').run();
  const id = r.meta.last_row_id;
  await env.DB.batch(st.slots.map((x) => env.DB.prepare('INSERT INTO regular(student_id, weekday, time_min) VALUES(?,?,?)').bind(id, x.day, x.time)));
  if (materialize) await c.materialize(env, now, t.id);
  return `Додав: <b>${esc(st.name)}</b>, ${await c.schedText(env, id)}, ${st.price} грн за урок${dur !== t.dur ? `, ${dur} хв` : ''}.\nПосилання для учня: https://t.me/${await botUsername(env)}?start=${code}`;
}

async function addStudent(env: Env, t: c.Tutor, st: { name: string; slots: Slot[]; price: number; dur?: number }, now: number) {
  const msg = await addStudentCore(env, t, st, now);
  return send(env, t.id, msg.startsWith('Додав') ? `${msg}\n\nПерешли його учневі або комусь із батьків, і я почну нагадувати.` : msg, MENU);
}

async function joinStudent(env: Env, uid: number, code: string, now: number) {
  const s = await env.DB.prepare('SELECT * FROM students WHERE code = ? AND active = 1').bind(code).first<c.Student>();
  if (!s) return send(env, uid, 'Це посилання вже не працює. Попроси в репетитора нове.');
  if (s.tutor_id === uid) return send(env, uid, 'Це посилання для учня. Перешли його учневі.');
  await env.DB.prepare('INSERT OR IGNORE INTO contacts(tg_id, student_id) VALUES(?,?)').bind(uid, s.id).run();
  await send(env, s.tutor_id, `<b>${esc(s.name)}</b> підключився до бота. Тепер нагадування йдуть напряму.`);
  await send(env, uid, `Привіт! Тут розклад уроків: <b>${esc(s.name)}</b>, ${await c.schedText(env, s.id)}.\n\nЯ нагадаю за день і за годину до уроку. Перенести чи скасувати урок можна кнопками під повідомленням або синьою кнопкою «Дзвоник» зліва внизу. Якщо щось напишеш сюди, я передам репетитору.`);
  return studentHome(env, uid, now);
}

async function studentHome(env: Env, uid: number, now: number) {
  for (const s of await c.studentsOfContact(env, uid)) {
    const ls = await c.lessonsOfStudent(env, s.id, now);
    await send(env, uid, `<b>${esc(s.name)}</b>, найближчі уроки:\n${ls.slice(0, 4).map((l) => label(l.start_ts)).join('\n') || 'поки нема'}\n\nОплата: ${c.balanceText(s)}.`,
      ls[0] ? kb([[b('Перенести найближчий', `mv:${ls[0].id}`), b('Скасувати його', `cx:${ls[0].id}`)]]) : undefined);
  }
}

async function studentsList(env: Env, t: c.Tutor) {
  const list = await c.studentsOf(env, t.id);
  if (!list.length) return send(env, t.id, 'Учнів ще нема. Напиши, наприклад:\n<code>Марк, вт чт 16:00, 450</code>');
  return send(env, t.id, '<b>Учні</b>. Тисни на учня, щоб записати оплату чи взяти посилання.', kb(list.map((s) => [b(`${c.withIcon(s.name, s.icon)}${s.note ? ` (${s.note.slice(0, 18)})` : ''} · ${c.balanceText(s)}`, `st:${s.id}`)])));
}

async function studentCard(env: Env, t: c.Tutor, id: number) {
  const s = await c.getStudent(env, id);
  if (!s || s.tutor_id !== t.id) return;
  const link = `https://t.me/${await botUsername(env)}?start=${s.code}`, first = esc(s.name.split(' ')[0]);
  const joined = await env.DB.prepare('SELECT COUNT(*) n FROM contacts WHERE student_id = ?').bind(s.id).first<{ n: number }>();
  return send(env, t.id, `<b>${esc(c.withIcon(s.name, s.icon))}</b>\n${s.note ? `Помітка (бачиш лише ти): <i>${esc(s.note)}</i>\n` : ''}${await c.schedText(env, s.id)} · ${s.price} грн · ${c.durOf(s, t)} хв\nОплата: ${c.balanceText(s)}\n${joined?.n ? `Підключено до бота: ${joined.n}` : 'До бота ще ніхто не підключився'}\n\nПосилання для учня:\n${link}\n\nМожна написати:\n<code>${first} помітка: текст</code>\n<code>${first} ціна 500</code>\n<code>${first} тривалість 90</code>\n<code>${first} баланс 5</code>\n<code>${first} тепер вт 17:00 чт 18:00</code>`,
    kb([[b('+1 урок', `pay:${s.id}:1`), b('+4', `pay:${s.id}:4`), b('+8', `pay:${s.id}:8`), b('−1', `pay:${s.id}:-1`)], [b(s.note ? 'Змінити помітку' : 'Помітка', `nt:${s.id}`), b('Прибрати учня', `del:${s.id}`)]]));
}

async function money(env: Env, t: c.Tutor, now: number) {
  const p = parts(now), from = dayStart(now, 1 - p.d);
  const done = await env.DB.prepare("SELECT COUNT(*) n FROM lessons WHERE tutor_id = ? AND status IN ('done', 'noshow') AND start_ts >= ?").bind(t.id, from).first<{ n: number }>();
  const debt = (await c.studentsOf(env, t.id)).filter((s) => s.balance < 0);
  const lines = debt.map((s) => `${esc(s.name)}, ${-s.balance} ур., ${-s.balance * s.price} грн`);
  return sendCat(env, t.id, 'bantyk', `<b>Цього місяця проведено уроків: ${done?.n ?? 0}</b>\n${debt.length ? 'Не оплачено:\n' + lines.join('\n') : 'Боргів нема.'}`,
    debt.length ? kb([[b('Нагадати боржникам', 'debt')]]) : undefined);
}

export const OPTS: Record<string, number[]> = { deadline_h: [6, 12, 24], dur: [45, 60, 90], work_start: [420, 480, 540, 600, 720, 840], work_end: [1080, 1200, 1260, 1320], remind_day: [1, 0] };
/** The hours of every day in one line, shown only when the tutor set them per day. */
function hoursText(t: c.Tutor) {
  if (!t.hours) return '';
  const h = c.hoursOfTutor(t);
  return '\nЗараз години різні по днях: ' + [1, 2, 3, 4, 5, 6, 7].map((d) => `${DAY_SHORT[d]} ${h[d] ? `${hm(h[d]![0])}–${hm(h[d]![1])}` : 'вихідний'}`).join(', ') + '.';
}
function settingsView(t: c.Tutor) {
  const opt = (key: string, cur: number, f: (v: number) => string) => OPTS[key].map((v) => b((v === cur ? '● ' : '') + f(v), `set:${key}:${v}`));
  const mark = t.hours ? -1 : 0;
  return {
    text: `<b>Налаштування</b>\nКнопки нижче йдуть у тому ж порядку.\n\n1. Учень сам переносить не пізніше ніж за <b>${t.deadline_h} год</b> до уроку.\n2. Урок триває <b>${t.dur} хв</b>. Окремому учню: <code>Марк тривалість 90</code>\n3. Початок робочого дня: <b>${hm(t.work_start)}</b>.\n4. Кінець робочого дня: <b>${hm(t.work_end)}</b>.\n5. Нагадування учню: <b>${t.remind_day ? 'за день і за годину' : 'лише за годину'}</b>.\n${hoursText(t)}\nКнопки 3 і 4 ставлять однакові години на всі дні. Окремі години для кожного дня і вихідні задаються на екрані «Дзвоник», шестерня вгорі.\n\nНагадування отримує кожен, хто відкрив посилання учня: сам учень, хтось із батьків або обоє.`,
    markup: kb([
      opt('deadline_h', t.deadline_h, (v) => `${v} год`),
      opt('dur', t.dur, (v) => `${v} хв`),
      opt('work_start', mark || t.work_start, (v) => `з ${v / 60}`),
      opt('work_end', mark || t.work_end, (v) => `до ${v / 60}`),
      opt('remind_day', t.remind_day, (v) => (v ? 'день + година' : 'лише година')),
    ]),
  };
}
const settings = (env: Env, t: c.Tutor) => { const v = settingsView(t); return send(env, t.id, v.text, v.markup); };

async function onCallback(env: Env, q: any, now: number) {
  const uid: number = q.from.id, [a, x, y] = String(q.data).split(':'), id = +x;
  const chat = q.message?.chat.id, mid = q.message?.message_id;
  const answer = (text = '', alert = false) => tg(env, 'answerCallbackQuery', { callback_query_id: q.id, text: text.replace(/<[^>]+>/g, '').slice(0, 190), show_alert: alert });
  const replace = (text: string, markup?: unknown) => q.message?.photo
    ? tg(env, 'editMessageCaption', { chat_id: chat, message_id: mid, caption: text, parse_mode: 'HTML', reply_markup: markup })
    : tg(env, 'editMessageText', { chat_id: chat, message_id: mid, text, parse_mode: 'HTML', reply_markup: markup });
  const t = await c.getTutor(env, uid);
  /** The lesson, if it exists and belongs to this person as its tutor or as a connected student or parent. */
  const mine = async () => {
    const l = Number.isInteger(id) ? await c.getLesson(env, id) : null;
    return l && (l.tutor_id === uid || (await c.isContact(env, uid, l.student_id))) ? l : null;
  };

  if (a === 'no') { await answer(); return replace('Гаразд, нічого не змінюю.'); }
  if (a === 'role') {
    await answer();
    if (x === 's') return replace('Тоді попроси в репетитора своє посилання і відкрий його. Я покажу твої уроки й нагадуватиму про них.');
    await env.DB.prepare('INSERT OR IGNORE INTO tutors(id, name) VALUES(?, ?)').bind(uid, q.from.first_name ?? '').run();
    await replace('Чудово, ти репетитор.');
    return greet(env, uid);
  }
  if (a === 'ok') {
    const l = await mine();
    if (!l || l.status !== 'planned') return answer('Цього уроку вже нема.');
    await env.DB.prepare('UPDATE lessons SET confirmed = 1 WHERE id = ?').bind(id).run();
    await answer('Чудово!');
    return replace(`<b>${esc(l.sname)}</b>: урок <b>${label(l.start_ts)}</b>. Чекаю!`);
  }
  if (a === 'mv' || a === 'dd') {
    const l = await mine();
    if (!l || l.status !== 'planned') return answer('Цього уроку вже нема.');
    const tutor = (await c.getTutor(env, l.tutor_id))!;
    if (uid !== l.tutor_id && !l.absent && l.start_ts - now < tutor.deadline_h * 3600000)
      return answer(`До уроку менше ніж ${tutor.deadline_h} год, самому переносити вже запізно. Напиши сюди повідомлення, я передам репетитору.`, true);
    const free = await c.freeFor(env, tutor, now, 10, l.id, l.absent ? dayStart(l.start_ts, 0) : 0);
    await answer();
    if (!free.length) return send(env, uid, 'Вільних годин найближчим часом нема. Напиши сюди повідомлення, я передам репетитору.');
    const head = `<b>${esc(l.sname)}</b>, урок ${label(l.start_ts)}.`;
    if (a === 'mv') return send(env, uid, `${head} На який день перенести?`, c.dayButtons(l.id, free));
    const ds = +y * 60000, day = free.filter((ts) => ts >= ds && ts < dayStart(ds, 1));
    const back = [b('Інший день', `mv:${l.id}`)];
    return replace(day.length ? `${head} Вільні години, ${label(ds).slice(0, 8)}:` : `${head} На цей день уже все зайнято.`, kb([...c.slotButtons(l.id, day).inline_keyboard, back]));
  }
  if (a === 'ms') {
    const l = await mine();
    if (!l) return answer('Цього уроку вже нема.');
    const r = await c.requestMove(env, id, +y * 60000, uid === l.tutor_id ? 'tutor' : 'student', now);
    if (!r.ok) return answer(r.msg, true);
    await answer();
    return replace(r.msg);
  }
  if (a === 'ma' || a === 'md') { const r = await c.resolveMove(env, id, a === 'ma', uid, now); await answer(); return replace(r.msg); }
  if (a === 'cx') {
    const l = await mine();
    if (!l || l.status !== 'planned') return answer('Цього уроку вже нема.');
    await answer();
    return send(env, uid, `Скасувати урок <b>${esc(l.sname)}</b> ${label(l.start_ts)}?`, kb([[b('Так, скасувати', `cy:${l.id}`), b('Ні', 'no')]]));
  }
  if (a === 'cy') { const r = await c.cancelLesson(env, id, uid, now); await answer(); return replace(r.msg); }

  if (!t) return answer();
  if (a === 'st') { await answer(); return studentCard(env, t, id); }
  if (a === 'pay') {
    const s = await c.getStudent(env, id), n = +y;
    if (!s || s.tutor_id !== t.id || !Number.isInteger(n) || n === 0 || n < -1 || n > 40) return answer();
    const upd = await c.pay(env, id, n);
    await answer(`${s.name}: ${n > 0 ? '+' : ''}${n}`);
    return send(env, uid, `Записав: ${esc(s.name)} ${n > 0 ? '+' : ''}${n} ур. Тепер ${c.balanceText(upd)}.`);
  }
  if (a === 'del' || a === 'delok') {
    const s = await c.getStudent(env, id);
    if (!s || s.tutor_id !== t.id) return answer();
    await answer();
    if (a === 'del') return replace(`Прибрати учня <b>${esc(s.name)}</b>? Його майбутні уроки зникнуть із розкладу, посилання перестане працювати.${s.balance ? `\nНа рахунку зараз: ${c.balanceText(s)}. Після цього я його не показуватиму.` : ''}`,
      kb([[b('Так, прибрати', `delok:${s.id}`), b('Ні, лишити', 'no')]]));
    return replace(await removeStudent(env, s));
  }
  if (a === 'late') {
    const l = await c.getLesson(env, id);
    if (!l || l.tutor_id !== t.id) return answer();
    await answer();
    if (y !== '1') return replace(`Урок ${esc(l.sname)} ${label(l.start_ts)} не рахую.`);
    // Counted once: the cancelled lesson becomes a held one.
    const upd = await env.DB.prepare("UPDATE lessons SET status = 'done' WHERE id = ? AND status = 'cancelled'").bind(l.id).run();
    if (upd.meta.changes) await c.pay(env, l.student_id, -1);
    return replace(`Урок ${esc(l.sname)} ${label(l.start_ts)} зараховано в оплату.`);
  }
  if (a === 'debt') {
    const r = await remindDebtors(env, t);
    await answer(`Нагадав: ${r.sent}`);
    return r.missed.length ? send(env, uid, `Не підключені до бота, нагадай сам: ${r.missed.map(esc).join(', ')}.`) : undefined;
  }
  if (a === 'set') {
    const r = await setOption(env, t, x, +y, now);
    if (!r.ok) return answer(r.msg, true);
    const v = settingsView((await c.getTutor(env, uid))!);
    await answer('Збережено');
    return replace(v.text, v.markup);
  }
  if (a === 'nt') {
    const s = await c.getStudent(env, id);
    if (!s || s.tutor_id !== t.id) return answer();
    await env.DB.prepare('INSERT OR REPLACE INTO kv(k, v) VALUES(?, ?)').bind(`note:${uid}`, String(s.id)).run();
    await answer();
    return send(env, uid, `Напиши помітку для <b>${esc(s.name)}</b> наступним повідомленням. Наприклад: «7 клас, готуємось до НМТ, мама Ірина». Її бачиш лише ти, учень і батьки її не бачать.`);
  }
  if (a === 'ab') { await answer(); return replace(await c.markAbsent(env, t, id * 60000, now)); }
  if (a === 'nx' || a === 'wx') {
    const l = await c.getLesson(env, id);
    if (!l || l.tutor_id !== t.id) return answer();
    await answer();
    if (l.status === 'cancelled') return a === 'wx' ? send(env, uid, `Урок ${esc(l.sname)} ${label(l.start_ts)} уже позначено: не відбувся.`) : replace('Цей урок уже виправлено.');
    const rows = [[b('Не відбувся, повернути урок', `un:${l.id}`)]];
    if (l.status !== 'noshow') rows.push([b('Учня не було, зарахувати', `ns:${l.id}`)]);
    rows.push([b('Нічого не міняти', 'no')]);
    const text = `Урок <b>${esc(l.sname)}</b> ${label(l.start_ts)}${l.status === 'noshow' ? ', позначено: учня не було' : ''}. Що сталося?\n\n«Не відбувся»: урок не рахується, повертаю його на рахунок.\n«Учня не було»: урок рахується, сім'ї пишу, що про пропуск не попередили щонайменше за ${t.deadline_h} год.`;
    // From the evening wrap-up the choice comes as a new message, so the list of the day stays in place.
    return a === 'wx' ? send(env, uid, text, kb(rows)) : replace(text, kb(rows));
  }
  if (a === 'wok') { await answer('Добре, день закрито.'); return tg(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: mid, reply_markup: { inline_keyboard: [] } }); }
  if (a === 'imp') return importConfirm(env, t, x, now, answer, replace);
  if (a === 'un') { const r = await c.undoLesson(env, id, t.id, now); await answer(); return replace(r.msg); }
  if (a === 'ns') { const r = await c.noShow(env, id, t.id, now); await answer(); return replace(r.msg); }
  if (a === 'mf') { const r = await c.forceMoveNotify(env, id, t.id, now); await answer(); return replace(r.msg); }
  return answer();
}

/** A new permanent weekly schedule for one student. One-off and already moved lessons stay where they are. */
export async function reschedule(env: Env, t: c.Tutor, s: c.Student, slots: Slot[], now: number, dur = c.durOf(s, t)): Promise<c.Result> {
  if (!DURS.includes(dur)) return { ok: false, msg: durError };
  const busy = await clash(env, t, slots, now, s.id, dur);
  if (busy) return { ok: false, msg: busy };
  if (dur !== c.durOf(s, t)) {
    // The lessons that stay (moved and one-off ones) must still fit with the new length.
    const r = await futureFit(env, t, s.id, dur, now, true);
    if (r) return { ok: false, msg: r };
  }
  await env.DB.batch([
    env.DB.prepare('UPDATE students SET dur = ? WHERE id = ?').bind(storedDur(t, dur), s.id),
    env.DB.prepare("UPDATE lessons SET dur = ? WHERE student_id = ? AND status = 'planned' AND start_ts > ?").bind(dur, s.id, now),
    env.DB.prepare('DELETE FROM regular WHERE student_id = ?').bind(s.id),
    ...slots.map((x) => env.DB.prepare('INSERT INTO regular(student_id, weekday, time_min) VALUES(?,?,?)').bind(s.id, x.day, x.time)),
    env.DB.prepare("UPDATE moves SET status = 'declined' WHERE status = 'pending' AND lesson_id IN (SELECT id FROM lessons WHERE student_id = ? AND status = 'planned' AND start_ts = origin_ts AND extra = 0 AND start_ts > ?)").bind(s.id, now),
    env.DB.prepare("DELETE FROM lessons WHERE student_id = ? AND status = 'planned' AND start_ts = origin_ts AND extra = 0 AND start_ts > ?").bind(s.id, now),
  ]);
  await c.materialize(env, now, t.id);
  const sched = await c.schedText(env, s.id);
  await c.notifyStudent(env, s.id, `<b>${esc(s.name)}</b>: новий постійний розклад, <b>${sched}</b>.`);
  return { ok: true, msg: `Новий постійний розклад ${esc(s.name)}: <b>${sched}</b>. Разові уроки й ті, що ви вже перенесли окремо, лишились на своїх місцях.` };
}

export async function removeStudent(env: Env, s: c.Student): Promise<string> {
  await c.notifyStudent(env, s.id, `<b>${esc(s.name)}</b>: репетитор завершив заняття в цьому боті. Майбутні уроки прибрано з розкладу.`);
  await env.DB.batch([
    env.DB.prepare('UPDATE students SET active = 0 WHERE id = ?').bind(s.id),
    env.DB.prepare("UPDATE moves SET status = 'declined' WHERE status = 'pending' AND lesson_id IN (SELECT id FROM lessons WHERE student_id = ?)").bind(s.id),
    env.DB.prepare("UPDATE lessons SET status = 'cancelled' WHERE student_id = ? AND status = 'planned'").bind(s.id),
  ]);
  return `Прибрав учня ${esc(s.name)} і його майбутні уроки.`;
}

export async function remindDebtors(env: Env, t: c.Tutor, onlyId = 0) {
  const debt = (await c.studentsOf(env, t.id)).filter((s) => s.balance < 0 && (!onlyId || s.id === onlyId));
  const missed: string[] = [];
  for (const s of debt)
    if (!(await c.notifyStudent(env, s.id, `<b>${esc(s.name)}</b>: нагадування про оплату. Не оплачено ${-s.balance} ур., ${-s.balance * s.price} грн.`))) missed.push(s.name);
  return { sent: debt.length - missed.length, missed };
}

/** Would the future lessons of one student still fit next to everyone else's if they lasted `dur` minutes? Returns the problem or null.
 *  `onlyKept` looks only at moved and one-off lessons (the weekly ones are about to be recreated). */
async function futureFit(env: Env, t: c.Tutor, studentId: number, dur: number, now: number, onlyKept = false): Promise<string | null> {
  const own = (await c.lessonsOfTutor(env, t.id, now, now + 15 * 86400000)).filter((l) => l.student_id === studentId && (!onlyKept || l.extra || l.start_ts !== l.origin_ts));
  for (const l of own) {
    const busy = await c.busyOf(env, t.id, l.start_ts - 4 * 3600000, l.start_ts + 4 * 3600000, l.id);
    const hit = busy.find((x) => overlaps(x.ts, x.dur, l.start_ts, dur));
    if (hit) return `Не можу: урок ${esc(l.sname)} ${label(l.start_ts)} на ${dur} хв зачепить інший урок о ${hm(minutesOf(hit.ts))}. Спершу перенеси один із них.`;
  }
  return null;
}

/** "Марк тривалість 90": a new lesson length for one student, for the weekly hours and the lessons ahead. Past lessons keep theirs. */
export async function setStudentDur(env: Env, t: c.Tutor, s: c.Student, dur: number, now: number): Promise<c.Result> {
  if (!DURS.includes(dur)) return { ok: false, msg: durError };
  if (dur === c.durOf(s, t)) {
    if (s.dur !== null && dur === t.dur) await env.DB.prepare('UPDATE students SET dur = NULL WHERE id = ?').bind(s.id).run();
    return { ok: true, msg: `Урок ${esc(s.name)} і так триває ${dur} хв.` };
  }
  const slots = (await c.regularOf(env, s.id)).map((r) => ({ day: r.weekday, time: r.time_min }));
  const busy = slots.length ? await clash(env, t, slots, now, s.id, dur) : null;
  if (busy) return { ok: false, msg: `Не можу зробити урок ${esc(s.name)} на ${dur} хв. ${busy}` };
  const r = await futureFit(env, t, s.id, dur, now);
  if (r) return { ok: false, msg: r };
  await env.DB.batch([
    env.DB.prepare('UPDATE students SET dur = ? WHERE id = ?').bind(storedDur(t, dur), s.id),
    env.DB.prepare("UPDATE lessons SET dur = ? WHERE student_id = ? AND status = 'planned' AND start_ts > ?").bind(dur, s.id, now),
  ]);
  return { ok: true, msg: `Тепер урок ${esc(s.name)} триває <b>${dur} хв</b>. Уже проведені уроки не змінились.` };
}

/** Settings take only the offered values; a longer lesson must not make existing lessons overlap. */
export async function setOption(env: Env, t: c.Tutor, key: string, val: number, now: number): Promise<c.Result> {
  if (!OPTS[key]?.includes(val)) return { ok: false, msg: '' };
  if (key === 'dur' && val !== t.dur) {
    // Only students without their own length follow the default.
    const own = new Map((await c.studentsOf(env, t.id)).map((s) => [s.id, s.dur]));
    const after = (sid: number, cur: number) => (own.has(sid) && own.get(sid) === null ? val : cur);
    const ls = await c.lessonsOfTutor(env, t.id, now, now + 15 * 86400000);
    const tight = firstOverlap(ls.map((l) => ({ ts: l.start_ts, dur: after(l.student_id, l.dur), l })));
    if (tight) return { ok: false, msg: `Не можу: урок ${tight.l.sname} ${label(tight.l.start_ts)} стоїть ближче ніж за ${val} хв до попереднього. Спершу розведи їх.` };
    const reg = (await env.DB.prepare('SELECT r.weekday, r.time_min, s.dur FROM regular r JOIN students s ON s.id = r.student_id WHERE s.tutor_id = ? AND s.active = 1').bind(t.id)
      .all<{ weekday: number; time_min: number; dur: number | null }>()).results;
    const wk = firstOverlap(reg.map((r) => ({ ts: (r.weekday * 1440 + r.time_min) * 60000, dur: r.dur ?? val, r })));
    if (wk) return { ok: false, msg: `Не можу: у постійному розкладі ${DAY_SHORT[wk.r.weekday]} ${hm(wk.r.time_min)} стоїть ближче ніж за ${val} хв до попереднього уроку. Спершу розведи їх.` };
    await env.DB.batch([
      env.DB.prepare('UPDATE tutors SET dur = ? WHERE id = ?').bind(val, t.id),
      // A student whose own length equals the new default goes back to following the default.
      env.DB.prepare('UPDATE students SET dur = NULL WHERE tutor_id = ? AND dur = ?').bind(t.id, val),
      env.DB.prepare("UPDATE lessons SET dur = ? WHERE tutor_id = ? AND status = 'planned' AND start_ts > ? AND student_id IN (SELECT id FROM students WHERE tutor_id = ? AND dur IS NULL)").bind(val, t.id, now, t.id),
    ]);
    return { ok: true, msg: 'Збережено.' };
  }
  // The global start and end set the same hours for every day.
  if (key === 'work_start' || key === 'work_end') {
    await env.DB.prepare(`UPDATE tutors SET ${key} = ?, hours = NULL WHERE id = ?`).bind(val, t.id).run();
    return { ok: true, msg: 'Збережено.' };
  }
  await env.DB.prepare(`UPDATE tutors SET ${key} = ? WHERE id = ?`).bind(val, t.id).run();
  return { ok: true, msg: 'Збережено.' };
}

/** Working hours per weekday from the Mini App. Lessons already in the schedule stay where they are. */
export async function setHours(env: Env, t: c.Tutor, val: unknown): Promise<c.Result> {
  const h = checkHours(val);
  if (!h) return { ok: false, msg: 'Години не збережено: кожен день або вихідний, або від 07:00 до 22:00, початок раніше за кінець. Хоча б один день робочий.' };
  const work = Object.values(h).filter(Boolean) as [number, number][];
  // The global start and end stay meaningful for the chat: the earliest start and the latest end.
  await env.DB.prepare('UPDATE tutors SET hours = ?, work_start = ?, work_end = ? WHERE id = ?')
    .bind(JSON.stringify(h), Math.min(...work.map((x) => x[0])), Math.max(...work.map((x) => x[1])), t.id).run();
  return { ok: true, msg: 'Робочі години збережено. Уроки, що вже стоять у розкладі, лишились на місці.' };
}

// ---------- Timetable import: preview first, save only after «Так, додати всіх» ----------

type Pending = { exp: number; items: ImportItem[]; bad: string[]; skipped: string[] };
const IMPORT_TTL = 30 * 60000, IMPORT_MAX = 40;
const pendingOf = (v: string | undefined, now: number): Pending | null => {
  if (!v) return null;
  try { const p = JSON.parse(v) as Pending; return p.exp > now && Array.isArray(p.items) ? p : null; } catch { return null; }
};
const savePending = (env: Env, uid: number, p: Pending) =>
  env.DB.prepare('INSERT OR REPLACE INTO kv(k, v) VALUES(?, ?)').bind(`imp:${uid}`, JSON.stringify(p)).run();
const slotText = (slots: Slot[]) => slots.map((x) => `${DAY_SHORT[x.day]} ${hm(x.time)}`).join(', ');

async function importStart(env: Env, t: c.Tutor, tt: Timetable, now: number) {
  if (tt.items.length > IMPORT_MAX) return send(env, t.id, `Тут ${tt.items.length} учнів, за раз я беру до ${IMPORT_MAX}. Розбий розклад на кілька повідомлень.`);
  const have = new Set((await c.studentsOf(env, t.id)).map((s) => s.name.toLowerCase()));
  const p: Pending = { exp: now + IMPORT_TTL, items: [], bad: [...tt.bad], skipped: [] };
  for (const it of tt.items) {
    if (have.has(it.name.toLowerCase())) p.skipped.push(it.name);
    else if (it.dur !== undefined && !DURS.includes(it.dur)) p.bad.push(`${it.name}: урок ${it.dur} хв, а можна ${DURS.join(', ')} хв`);
    else p.items.push(it);
  }
  if (!p.items.length) {
    return send(env, t.id, ['Не знайшов нових учнів, яких можна додати.',
      p.skipped.length ? `Уже є в «Учні»: ${esc(p.skipped.join(', '))}.` : '',
      p.bad.length ? `Не зрозумів:\n${p.bad.slice(0, 10).map((x) => `«${esc(x.slice(0, 80))}»`).join('\n')}` : ''].filter(Boolean).join('\n'), MENU);
  }
  await savePending(env, t.id, p);
  const v = await importView(env, t, p);
  return send(env, t.id, v.text, v.markup);
}

async function importView(_env: Env, t: c.Tutor, p: Pending) {
  const noPrice = p.items.filter((x) => x.price === undefined);
  const lines = p.items.map((x, i) => `${i + 1}. <b>${esc(x.name)}</b>: ${slotText(x.slots)} · ${x.price !== undefined ? `${x.price} грн` : 'ціни нема'}${x.dur && x.dur !== t.dur ? ` · ${x.dur} хв` : ''}`);
  const out = [`<b>Розпізнав ${plural(p.items.length, ['учня', 'учнів', 'учнів'])}:</b>`, ...lines];
  if (p.bad.length) out.push('', `<b>Не зрозумів рядки:</b>`, ...p.bad.slice(0, 10).map((x) => `«${esc(x.slice(0, 80))}»`), ...(p.bad.length > 10 ? [`і ще ${p.bad.length - 10}`] : []), 'Їх додай окремо, наприклад: <code>Марк, вт чт 16:00, 450</code>');
  if (p.skipped.length) out.push('', `Уже є в «Учні», пропущу: ${esc(p.skipped.join(', '))}.`);
  if (noPrice.length) {
    out.push('', `Ціни нема: ${esc(noPrice.map((x) => x.name).join(', '))}. Напиши одне число, і я поставлю його всім: <code>450</code>. Або кожному: <code>${esc(noPrice.slice(0, 2).map((x, i) => `${x.name.split(' ')[0]} ${i ? 500 : 450}`).join(', '))}</code>`);
    return { text: out.join('\n'), markup: kb([[b('Додати, ціну вкажу потім', 'imp:0')], [b('Скасувати', 'imp:n')]]) };
  }
  out.push('', 'Додаю всіх? Якщо чийсь час уже зайнятий, цього учня пропущу і скажу.');
  return { text: out.join('\n'), markup: kb([[b('Так, додати всіх', 'imp:y')], [b('Скасувати', 'imp:n')]]) };
}

async function importConfirm(env: Env, t: c.Tutor, x: string, now: number, answer: (text?: string, alert?: boolean) => Promise<any>, replace: (text: string, markup?: unknown) => Promise<any>) {
  const key = `imp:${t.id}`;
  if (x === 'n') {
    await env.DB.prepare('DELETE FROM kv WHERE k = ?').bind(key).run();
    await answer();
    return replace('Скасовано, нікого не додав.');
  }
  const row = await env.DB.prepare('SELECT v FROM kv WHERE k = ?').bind(key).first<{ v: string }>();
  const p = pendingOf(row?.v, now);
  if (!p) return answer('Цей список уже неактуальний. Надішли розклад ще раз.', true);
  if (x === 'y' && p.items.some((i) => i.price === undefined)) return answer('Спершу напиши ціну або натисни «Додати, ціну вкажу потім».', true);
  // Deleting first makes a double tap harmless: only one tap finds the row.
  const del = await env.DB.prepare('DELETE FROM kv WHERE k = ? AND v = ?').bind(key, row!.v).run();
  if (!del.meta.changes) return answer();
  await answer();
  await replace(`Додаю ${plural(p.items.length, ['учня', 'учнів', 'учнів'])}…`);
  const have = new Set((await c.studentsOf(env, t.id)).map((s) => s.name.toLowerCase()));
  const out: string[] = [], skipped: string[] = [];
  let added = 0;
  for (const it of p.items) {
    if (have.has(it.name.toLowerCase())) { skipped.push(`<b>${esc(it.name)}</b> уже є в «Учні», пропустив.`); continue; }
    const msg = await addStudentCore(env, t, { name: it.name, slots: it.slots, price: it.price ?? 0, dur: it.dur }, now, false);
    if (msg.startsWith('Додав')) { added++; have.add(it.name.toLowerCase()); out.push(msg); } else skipped.push(msg);
  }
  if (added) await c.materialize(env, now, t.id);
  for (let i = 0; i < out.length; i += 8) await send(env, t.id, out.slice(i, i + 8).join('\n\n'));
  const noPrice = p.items.filter((i) => i.price === undefined).length;
  return send(env, t.id, [
    `Готово: додав ${added} з ${p.items.length}.`,
    skipped.length ? `\nПропустив:\n${skipped.join('\n')}` : '',
    noPrice && added ? `\nЦіну постав пізніше так: <code>Марк ціна 450</code>` : '',
    added ? '\nПерешли кожному учневі його посилання.' : '',
  ].filter(Boolean).join('\n'), MENU);
}
