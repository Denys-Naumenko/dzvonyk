// The chat side: what the tutor and the students type and tap.
import * as c from './core';
import { bdayText, checkHours, DURS, firstOverlap, ImportItem, isBday, matchNames, okIcon, overlaps, pairNames, parseAbsent, parseAdjust, parseBirthday, parseDuration, parseExtra, parseFlex, parseImportPrices, parseMove, parseNote, parsePair, parsePaid, parsePrice, parseReschedule, parseSlots, parseStudent, parseTimetable, parseUnpair, parseWindow, plural, Slot, Timetable } from './logic';
import { atDay, DAY_SHORT, dayStart, hm, label, minutesOf, nextWeekday, parts } from './time';
import { b, botUsername, Btn, Cat, Env, esc, kb, send, sendCat, sendDocument, tg } from './tg';
import { Form, FORM_ASK, FORM_TEXT, formKb, formOf, g, T } from './form';
import { NEWS_V, newsOnce } from './news';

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
Разовий урок (лише цього разу, не щотижня) учневі, який уже є:
<code>додай Марку урок у суботу о 12</code>
або <code>Марк, сб 12:00</code>, і я спитаю: разовий чи постійний. На екрані «Дзвоник» кнопка «+ Разовий урок» на «Сьогодні» й «Тиждень», або тисни на вільний час у тижні.
Учень без постійного часу (щотижня домовляєтесь заново): лише ім'я і ціна:
<code>Марк, 450</code>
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
Якщо учень або батьки щось напишуть чи надішлють мені (текст, голосове, фото, файл), я перешлю це тобі.

<b>3. Переноси</b>
Учень тисне «Перенести» і бачить лише твої вільні години. Ти відповідаєш «Так» або «Ні». Поки не відповіси, урок лишається на старому місці.
Можна й написати мені:
<code>перенеси Марка з вівторка на четвер о 17</code>
Якщо вже домовились по телефону, під моєю відповіддю є кнопка «перенести одразу».
Коли тебе не буде:
<code>завтра мене не буде</code>
<code>у п'ятницю мене не буде</code>
<code>завтра я не буду</code>
Я покажу уроки того дня і спитаю, чи писати учням. Ці уроки в оплату не підуть.
Змінити постійний розклад:
<code>Марк тепер вт 17:00 чт 18:00</code>
Разовий додатковий урок:
<code>додай Марку урок у суботу о 12</code>
Учень без постійного часу сам обирає урок: тисне «Обрати час уроку» в чаті чи на екрані «Дзвоник» і бачить лише твої вільні години, не раніше ніж за стільки годин, скільки ти дозволяєш для переносу, і не далі ніж на 14 днів. Ти відповідаєш «Так» або «Ні», а поки не відповіси, цей час тримається за ним. Після «Так» це звичайний урок: нагадування, «Буду», перенос, оплата.
Зробити учня таким: <code>Марк без розкладу</code> (уроки за розкладом попереду зникнуть, разові й перенесені лишаться). Повернути постійний час: <code>Марк тепер вт 16:00</code>
Вільне вікно: коли урок скасовано, я запропоную розіслати цей час іншим. Або напиши:
<code>вікно ср 17:00</code>
Обираєш, кому надіслати: всім підключеним чи окремим учням. Хто перший натисне «Беру додатковий» чи «Перенести мій урок сюди», того й вікно, а ти підтверджуєш одним натиском. Решта бачить «вже зайнято».

<b>Пари</b>
Двоє учнів на одному уроці:
<code>пара Марк і Оля</code>
Обираєш, як платять: «кожен за себе» (у кожного своя ціна, рахунок і посилання) або «один рахунок на пару» (одна ціна і один рахунок на двох, нагадування отримують обидві сім'ї). Розклад пари береться в першого названого.
Новенька пара одразу: <code>Марк і Оля, вт 16:00, 450</code>, я спитаю, як платять.
Учень у парі сам урок не переносить і не скасовує, лише тисне «Не зможу». Тоді ти обираєш: «Провести з одним» чи «Перенести обох».
Розірвати пару: <code>розпарувати Марк</code> (Марк лишається на своєму часі, другому задаси новий).

<b>4. Оплата</b>
Рахунок ведеться в уроках. Заплатили за 8 уроків:
<code>Марк заплатив 8</code>
Заплатили гривнями: <code>Марк заплатив 4 000</code> (або 4000 грн, 4к). Я перерахую в цілі уроки за ціною учня, скажу, скільки гривень лишилось незарахованими, і запишу лише після «Так».
Виправити помилку: <code>Марк мінус 2</code> або <code>Марк баланс 5</code>. Виправлення видно в історії оплат як «Виправлення».
Змінити ціну: <code>Марк ціна 500</code>
Змінити тривалість уроку одного учня: <code>Марк тривалість 90</code> (30, 45, 60, 90 або 120 хв)
День народження: <code>Марк день народження 14.03</code> (рік можна дописати). Нагадаю в ранковому підсумку напередодні і в сам день. Бачиш лише ти.
Мінус означає борг. «Гроші» показує боржників і вміє їм нагадати.

<b>5. Кнопки</b>
«Сьогодні»: уроки на сьогодні.
«Тиждень»: графік на сім днів уперед.
«Учні»: список, оплата, посилання, помітка, прибрати учня. 🔀 означає учня без постійного часу. Кнопки оплати в картці записують один раз, щоб подвійний натиск не записав двічі. Для ще однієї оплати відкрий учня знову.
Помітка: коротка примітка про учня, яку бачиш лише ти. Кнопка «Помітка» в картці учня (після неї чекаю текст 10 хвилин) або <code>Марк помітка: 7 клас, НМТ</code>
Двоє з однаковим іменем: додай прізвище чи літеру, <code>Марія К, вт 16:00, 450</code>, і пиши команди так само: <code>Марія К заплатила 4</code>. Якщо ім'я підходить кільком учням, я спитаю, кого ти маєш на увазі.
Іконка: учень сам обирає собі значок на екрані «Дзвоник», або ти ставиш його в картці учня там само. Вона стоїть перед ім'ям у списках.
«Не відбувся»: урок, якого не було, або урок, на який учень не прийшов.
«Налаштування»: крайній термін переносу, тривалість уроку, робочі години, нагадування, «репетиторка» чи «репетитор» у повідомленнях учням.
Робочі години для кожного дня окремо і вихідні дні задаються на екрані «Дзвоник», шестерня вгорі.
«Котики»: уся команда, яка тут працює.
«Демо»: Дзвоник із тестовими учнями й підказками, щоб спробувати без ризику.
<code>Експорт</code> або /export: два файли CSV для Excel чи Google Таблиць, учні з розкладом і оплатою та уроки за 90 днів.

<b>6. Екран «Дзвоник»</b>
Синя кнопка зліва внизу відкриває все те саме кнопками, без набору тексту. Вкладки: «Сьогодні» (цифри дня, найближчий урок, запити на перенос), «Тиждень», «Місяць», «Учні» (додати й змінити учня, оплата, помітка, разовий урок), «Гроші». Шестерня вгорі відкриває налаштування, там же години по днях і вихідні.
`;
/** The student's help. `f` is the form of their tutor. */
const studentHelp = (f: Form) => {
  const n = T(f);
  return `<b>Як це працює</b>

Я нагадую про урок за день і за годину.
Щоб перенести чи скасувати урок, натисни кнопку під повідомленням або синю кнопку «Дзвоник» зліва внизу.
Якщо треба щось сказати${f ? ` ${n.dat}` : ''}, просто напиши сюди або надішли голосове чи фото, я передам.
На екрані «Дзвоник» також є відлік до уроку, кнопка «Буду», стан запиту на перенос та історія уроків і оплат.
Новий час обираєш із вільних годин${f ? ` ${n.gen}` : ''}. Урок переїде після підтвердження.
Там же видно, скільки уроків оплачено, і можна обрати собі іконку.
Якщо урок у парі, перенести чи скасувати його самостійно не можна. Натисни «Не зможу», ${f ? `і ${n.nom} вирішить` : 'і буде вирішено'}: провести урок без тебе чи перенести обох.
Коли звільняється час, я можу написати тобі «Звільнилось місце». Хто перший натисне, той і бере.
Разовий урок це урок лише цього разу, не щотижня. Він працює як звичайний: нагадування, перенос, оплата.

<b>Без постійного часу</b>
Якщо ви щотижня домовляєтесь заново, урок обираєш самостійно: кнопка «Обрати час уроку», команда /book або синя кнопка «Дзвоник». Спершу день, потім година, лише з вільних годин${f ? ` ${n.gen}` : ''}. Обрати можна не пізніше ніж за кілька годин до уроку (скільки саме, побачиш поруч) і не далі ніж на 14 днів. Поки не буде відповіді, цей час тримається за тобою. Чекати відповіді можуть до 3 запитів одразу.`;
};
/** The form of the tutor of these students (the first one's tutor; one query). */
async function kidsForm(env: Env, kids: c.Student[]): Promise<Form> {
  return kids.length ? formOf(await c.getTutor(env, kids[0].tutor_id)) : null;
}
/** «Передав репетиторці.» */
const passed = (f: Form) => (f ? `Передав ${T(f).dat}.` : 'Передав.');
/** Asks once ever: the kv mark is set first, so a second message or a digest does not ask again. */
export async function askForm(env: Env, uid: number) {
  const r = await env.DB.prepare('INSERT OR IGNORE INTO kv(k, v) VALUES(?, ?)').bind(`fq:${uid}`, String(Date.now())).run();
  if (r.meta.changes) await send(env, uid, FORM_ASK, formKb('fm'));
}
/** Saves the form. Before the migration the column is missing: says so and changes nothing. */
export async function setForm(env: Env, t: c.Tutor, v: string): Promise<c.Result> {
  if (v !== 'f' && v !== 'm') return { ok: false, msg: 'Обери «Репетиторка» або «Репетитор».' };
  try {
    await env.DB.batch([
      env.DB.prepare('UPDATE tutors SET form = ? WHERE id = ?').bind(v, t.id),
      env.DB.prepare('INSERT OR IGNORE INTO kv(k, v) VALUES(?, ?)').bind(`fq:${t.id}`, String(Date.now())),
    ]);
  } catch (e) {
    if (!/form/i.test(String(e))) throw e;
    return { ok: false, msg: 'Це налаштування ще не ввімкнене на сервері. Спробуй трохи згодом.' };
  }
  return { ok: true, msg: `Записав: учні й батьки читатимуть «${T(v).nom} ${v === 'f' ? 'підтвердила' : 'підтвердив'}».` };
}

const NO_ROLE = 'Натисни /start, щоб почати. Якщо ти учень, відкрий посилання на уроки, яке тобі надіслали.';
const kidOnly = async (env: Env, t: c.Tutor | null, kids: c.Student[]) => !!t && kids.length > 0 && !(await c.studentsOf(env, t.id)).length;
const greet = (env: Env, uid: number) => sendCat(env, uid, 'kadet', `Привіт! Я <b>Дзвоник</b>. Тримаю розклад уроків замість тебе: нагадую учням, домовляюсь про переноси і рахую оплату.\n\nПочни з першого учня. Напиши ім'я, дні, час і ціну уроку:\n<code>Марк, вт чт 16:00, 450</code>\n\nМаєш розклад у нотатках? Встав його цілим повідомленням, я розберу.\n\nЯк усе працює, розкаже кнопка «Допомога».`, MENU);
const notFound = (env: Env, uid: number, name: string) => send(env, uid, `Не знайшов учня «${esc(name)}». Пиши ім'я так, як воно стоїть у списку «Учні».`);

/** Does this text read as one of the tutor's commands? Then it is never taken as a note. */
const isCommand = (text: string) => {
  if (text.startsWith('/') || MENU.keyboard.flat().some((k) => k.text === text)) return true;
  const lines = text.split('\n').map((x) => x.trim()).filter(Boolean);
  return lines.some((l) => parseStudent(l)) || (lines.length > 1 && !!parseTimetable(text)) || /^(вільне\s+)?вікно(\s|$)/i.test(text)
    || [parsePair, parseUnpair, parseBirthday, parseReschedule, parseFlex, parseExtra, parseMove, parseAbsent, parsePaid, parseAdjust, parseNote, parseDuration, parsePrice].some((f) => f(text));
};
/** How long «Помітка» waits for the note. */
const NOTE_TTL = 10 * 60000;

/** What a family sent, in words, for the line above the copy. */
const MEDIA: [string, string][] = [['voice', 'голосове повідомлення'], ['video_note', 'відеоповідомлення'], ['photo', 'фото'], ['video', 'відео'], ['animation', 'GIF'],
  ['document', 'файл'], ['audio', 'аудіо'], ['sticker', 'стікер'], ['location', 'геолокацію'], ['venue', 'адресу'], ['contact', 'контакт'], ['poll', 'опитування']];

/** A voice note, a photo, a file, a sticker... Families' ones are copied to the tutor under a line saying whose family it is. Never dropped silently. */
async function onMedia(env: Env, m: any, now: number) {
  const uid: number = m.from.id;
  let t = await c.getTutor(env, uid);
  const kids = await c.studentsOfContact(env, uid);
  if (await kidOnly(env, t, kids)) t = null;
  if (t) return send(env, uid, 'Я розумію лише текст. Напиши словами, наприклад: <code>Марк заплатив 8</code>. Інструкція: кнопка «Допомога».', MENU);
  if (!kids.length) return send(env, uid, NO_ROLE);
  const what = MEDIA.find(([k]) => m[k])?.[1] ?? 'повідомлення';
  let ok = 0;
  for (const tid of [...new Set(kids.map((s) => s.tutor_id))]) {
    await send(env, tid, `<b>${esc(kids.filter((s) => s.tutor_id === tid).map((s) => s.name).join(', '))}</b> надсилає ${what}:`);
    const r = await tg(env, 'copyMessage', { chat_id: tid, from_chat_id: m.chat.id, message_id: m.message_id });
    if (r?.ok) ok++;
    else await send(env, tid, `Не вдалося показати це ${what === 'повідомлення' ? 'повідомлення' : `(${what})`} тут. Попроси написати текстом.`);
  }
  const f = await kidsForm(env, kids);
  await send(env, uid, ok ? passed(f) : 'Не вийшло передати це. Напиши, будь ласка, текстом.');
  return studentHome(env, uid, now);
}

export async function handleUpdate(env: Env, u: any) {
  // Things to send after the answer, like the one-time question about the form.
  const after: (() => Promise<unknown>)[] = [];
  await route(env, u, after);
  for (const f of after) await f();
}

async function route(env: Env, u: any, after: (() => Promise<unknown>)[]) {
  const now = Date.now();
  if (u.callback_query) return onCallback(env, u.callback_query, now, after);
  const m = u.message;
  if (!m || m.chat?.type !== 'private' || !m.from) return;
  if (typeof m.text !== 'string') return onMedia(env, m, now);
  const uid: number = m.from.id, text: string = m.text.trim();

  if (text.startsWith('/start')) {
    const code = text.split(/\s+/)[1];
    if (code) return joinStudent(env, uid, code, now);
    const me = await c.getTutor(env, uid), mine = await c.studentsOfContact(env, uid);
    if (me && !(await kidOnly(env, me, mine))) return greet(env, uid);
    if (mine.length) return studentHome(env, uid, now);
    return send(env, uid, 'Привіт! Я <b>Дзвоник</b>, тримаю розклад уроків. Хто ти?', { inline_keyboard: [[b('Я репетиторка', 'role:t:f'), b('Я репетитор', 'role:t:m')], [b('Я учень або хтось із батьків', 'role:s')], ...(demoButton(env)?.inline_keyboard ?? [])] });
  }

  if (text === 'Демо' || text === '/demo') return send(env, uid, 'Демо показує Дзвоник із тестовими учнями й веде за руку: спершу твій екран, потім екран учня. Нічого не зберігається, справжній розклад не зміниться.', demoButton(env));
  if (text === 'Котики' || text === '/cats') {
    for (const [cat, about] of CATS) await sendCat(env, uid, cat, about);
    return;
  }

  // The tutor pressed «Помітка» on a student card: the next message is that note.
  const kvs = (await env.DB.prepare('SELECT k, v FROM kv WHERE k IN (?, ?, ?)').bind(`note:${uid}`, `imp:${uid}`, `fq:${uid}`).all<{ k: string; v: string }>()).results;
  const waitNote = kvs.find((x) => x.k === `note:${uid}`);
  if (waitNote) {
    await env.DB.prepare('DELETE FROM kv WHERE k = ?').bind(`note:${uid}`).run();
    // It waits ten minutes, and a command stays a command: «Марк заплатив 8» after «Помітка» is a payment, not a note.
    let w: { id: number; exp: number } | null = null;
    try { w = JSON.parse(waitNote.v); } catch { w = null; }
    const s = w && typeof w === 'object' && w.exp > now && !isCommand(text) ? await c.getStudent(env, w.id) : null;
    if (s && s.tutor_id === uid) {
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
    if (!kids.length) return send(env, uid, NO_ROLE);
    if (text === '/help') return send(env, uid, studentHelp(await kidsForm(env, kids)));
    if (text === '/book' || /^(записатис|обрати час)/i.test(text)) return bookStart(env, uid, kids, now);
    // A tutor keyboard left from a «Я репетитор» tap: its buttons are not messages for the tutor.
    if (MENU.keyboard.flat().some((k) => k.text === text)) return studentHome(env, uid, now, true);
    if (!text.startsWith('/')) {
      for (const tid of [...new Set(kids.map((s) => s.tutor_id))])
        await send(env, tid, `<b>${esc(kids.filter((s) => s.tutor_id === tid).map((s) => s.name).join(', '))}</b> пише:\n${esc(text.slice(0, 1000))}`);
      await send(env, uid, `${passed(await kidsForm(env, kids))} Перенести чи скасувати урок можна кнопками нижче.`);
    }
    return studentHome(env, uid, now);
  }

  // After this answer: «Що нового» once per release; else, for a tutor who has not chosen the form yet (the column exists, the
  // value is NULL), the form question once.
  const tutor = t, askF = t.form === null && !kvs.some((x) => x.k === `fq:${uid}`);
  after.push(async () => { if (!(await newsOnce(env, tutor)) && askF) await askForm(env, uid); });

  if (text === 'Сьогодні') return send(env, uid, await c.todayText(env, t, now), MENU);
  if (text === 'Тиждень' || text === '/week') return send(env, uid, await c.weekText(env, t, now), env.PUBLIC_URL ? { inline_keyboard: [[{ text: 'Відкрити тиждень на весь екран', web_app: { url: `${env.PUBLIC_URL}/app/` } }]] } : MENU);
  if (text === 'Учні') return studentsList(env, t);
  if (text === 'Гроші') return money(env, t, now);
  if (text === 'Налаштування') return settings(env, t);
  if (text === '/help' || text === 'Допомога') return send(env, uid, HELP, MENU);
  if (text === '/book') return send(env, uid, '/book для учнів без постійного часу: так вони самі обирають урок із твоїх вільних годин. Ти додаєш урок так: <code>додай Марку урок у суботу о 12</code>', MENU);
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
    const out: string[] = [], ad = await Adder.open(env, t, now);
    for (const l of lines) {
      const one = parseStudent(l);
      out.push(one ? ad.one(one).msg : `Не зрозумів рядок: «${esc(l)}»`);
    }
    try { await ad.save(); } catch (e) {
      console.log('multi add failed', String(e));
      return send(env, uid, 'Не вдалося зберегти учнів, нікого не додав. Спробуй надіслати це повідомлення ще раз.', MENU);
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
  /** The student a typed name means. None: says so. Several: asks which one with buttons and returns null. */
  const find = async (name: string): Promise<c.Student | null> => {
    const hits = matchNames(students, name);
    if (hits.length === 1) return hits[0];
    if (!hits.length) { await notFound(env, uid, name); return null; }
    await askWhich(env, uid, text, name, hits, now);
    return null;
  };

  const pr2 = parsePair(text);
  if (pr2) {
    const a1 = await find(pr2[0]);
    if (!a1) return;
    const a2 = await find(pr2[1]);
    if (!a2) return;
    return send(env, uid, ...(await pairAsk(env, t, a1, a2)));
  }
  const up = parseUnpair(text);
  if (up) {
    const s = await find(up);
    if (!s) return;
    if (!s.pair) return send(env, uid, `${esc(s.name)} не в парі.`);
    const o = students.find((x) => x.id === s.pair);
    return send(env, uid, `Розпарувати <b>${esc(s.name)}</b> і <b>${esc(o?.name ?? '')}</b>? ${esc(s.name)} лишиться на своєму часі (${await c.schedText(env, s.id)}), а ${esc(o?.name ?? '')} залишиться без постійного розкладу, його задаси потім.`,
      kb([[b('Так, розпарувати', `up:${s.id}`), b('Ні', 'no')]]));
  }
  const bd = parseBirthday(text);
  if (bd) {
    const s = await find(bd.name);
    if (!s) return;
    await env.DB.prepare('UPDATE students SET bday = ? WHERE id = ?').bind(bd.bday || null, s.id).run();
    return send(env, uid, bd.bday ? `Записав день народження ${esc(s.name)}: <b>${bdayText(bd.bday)}</b>. Нагадаю в ранковому підсумку напередодні і в сам день. Бачиш лише ти.` : `День народження ${esc(s.name)} прибрав.`);
  }
  if (/^(вільне\s+)?вікно(\s|$)/i.test(text)) {
    const w = parseWindow(text);
    if (!w) return send(env, uid, 'Напиши день і час вікна, наприклад: <code>вікно ср 17:00</code> або <code>вікно завтра о 17</code>');
    const ts = w.offset !== undefined ? atDay(dayStart(now, w.offset), w.time) : nextWeekday(now, w.day!, w.time);
    return windowAsk(env, t, ts, now, (text2, markup) => send(env, uid, text2, markup));
  }

  const rs = parseReschedule(text);
  if (rs) {
    const s = await find(rs.name);
    if (!s) return;
    return send(env, uid, (await reschedule(env, t, s, rs.slots, now)).msg);
  }

  const fx = parseFlex(text);
  if (fx) {
    const s = await find(fx);
    if (!s) return;
    return send(env, uid, (await makeFlexible(env, t, s, now)).msg);
  }

  const ex = parseExtra(text);
  if (ex) {
    const s = await find(ex.name);
    if (!s) return;
    const ts = nextWeekday(now, ex.day, ex.time);
    if (s.pair) {
      const o = students.find((x) => x.id === s.pair);
      return send(env, uid, `${esc(s.name)} у парі з ${esc(o?.name ?? '')}. Разовий урок <b>${label(ts)}</b> для кого?`,
        kb([[b('Для пари', `xp:${s.id}:${ts / 60000}:1`), b(`Лише ${s.name}`.slice(0, 40), `xp:${s.id}:${ts / 60000}:0`)], [b('Ні', 'no')]]));
    }
    return send(env, uid, (await c.addExtra(env, t, s, ts, false, now)).msg);
  }

  const mv = parseMove(text);
  if (mv) {
    const s = await find(mv.name);
    if (!s) return;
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
    if (!ls.length) return send(env, uid, `На ${label(ds).slice(0, 8)} уроків нема. ${(await c.markAbsent(env, t, ds, now)).replace(/^На цей день уроків уже нема\. /, '')}`);
    return send(env, uid, `<b>${label(ds).slice(0, 8)}</b>, уроки:\n${ls.map((l) => `${hm(minutesOf(l.start_ts))} ${esc(l.sname)}`).join('\n')}\n\nНаписати учням, що тебе не буде? Ці уроки не підуть в оплату, кожен обере собі новий час.`,
      kb([[b('Так, написати', `ab:${ds / 60000}`), b('Ні', 'no')]]));
  }

  const paid = parsePaid(text);
  if (paid) {
    const s = await find(paid.name);
    if (!s) return;
    if (paid.n < 1) return send(env, uid, 'Скільки уроків оплачено?');
    // A pair with one account pays into one balance, whoever of the two is named.
    const a = await accountOf(env, s, students);
    const lessonsOnly = `Напиши, за скільки уроків заплатили, наприклад: <code>${esc(c.firstName(s.name))} заплатив 8</code>`;
    if (paid.lessons && paid.n > 60) return send(env, uid, `Так багато уроків за раз? ${lessonsOnly}`);
    if (paid.money || (!paid.lessons && paid.n > 30)) {
      // Hryvnias become whole lessons, rounded down; what is left over is said out loud, never added silently.
      const k = a.price > 0 ? Math.floor(paid.n / a.price) : 0, rest = paid.n - k * a.price;
      if (a.price > 0 && k < 1) return send(env, uid, `${paid.n} грн менше за ціну одного уроку (${a.price} грн). Рахунок я веду в уроках. ${lessonsOnly}`);
      if (k < 1 || k > 40) return send(env, uid, `Рахунок я веду в уроках, а не в гривнях. ${lessonsOnly}`);
      return send(env, uid, `Рахунок я веду в уроках. ${paid.n} грн за ціною ${a.price} грн це <b>${plural(k, ['урок', 'уроки', 'уроків'])}</b>.${rest ? ` Залишок ${rest} грн не зараховано: рахунок іде лише цілими уроками.` : ''} Записати ${k} ур.?`,
        kb([[b(`Так, +${k} ур.`, `payc:${a.id}:${k}`), b('Ні', 'no')]]));
    }
    const upd = await c.pay(env, a.id, paid.n);
    return send(env, uid, `Записав: ${esc(acctName(a, students))} +${paid.n} ур. Тепер ${c.balanceText(upd)}.`);
  }

  const adj = parseAdjust(text);
  if (adj) {
    const s = await find(adj.name);
    if (!s) return;
    const n = Math.min(60, Math.abs(adj.n)), a = await accountOf(env, s, students);
    // A correction leaves a row in the payment history too, marked as a correction, so the history adds up to the balance.
    const upd = adj.op === 'баланс' ? await c.setBalance(env, a.id, Math.max(-60, Math.min(60, adj.n))) : await c.pay(env, a.id, adj.op === 'мінус' ? -n : n, 'fix');
    return send(env, uid, `Виправив рахунок ${esc(acctName(a, students))}. Тепер ${c.balanceText(upd)}.`);
  }

  const nt = parseNote(text);
  if (nt) {
    const s = await find(nt.name);
    if (!s) return;
    await env.DB.prepare('UPDATE students SET note = ? WHERE id = ?').bind(nt.note, s.id).run();
    return send(env, uid, nt.note ? `Помітку для ${esc(s.name)} збережено: «${esc(nt.note)}». Її бачиш лише ти.` : `Помітку для ${esc(s.name)} прибрав.`);
  }

  const du = parseDuration(text);
  if (du) {
    const s = await find(du.name);
    if (!s) return;
    return send(env, uid, (await setStudentDur(env, t, s, du.dur, now)).msg);
  }

  const pr = parsePrice(text);
  if (pr) {
    const s = await find(pr.name);
    if (!s) return;
    const a = await accountOf(env, s, students);
    await env.DB.prepare('UPDATE students SET price = ? WHERE id = ?').bind(pr.price, a.id).run();
    return send(env, uid, `Нова ціна уроку ${esc(acctName(a, students))}: <b>${pr.price} грн</b>${a.pair && a.pair_mode === 'shared' ? ' за пару' : ''}. Рахунок в уроках не змінився, борг у гривнях тепер рахується за новою ціною.`);
  }

  // «Марк, сб 12:00» (with or without a price) for a student who already exists: a one-off lesson or a weekly hour? Asked with buttons.
  const known = existingLine(text, students);
  if (known) return oneOffAsk(env, uid, known.s, known.slots, now);

  const st = parseStudent(text);
  if (st && pairNames(st.name)) {
    // "Марк і Оля, вт 16:00, 450" may be a pair or one student with a long name: asked, never guessed.
    const [n1, n2] = pairNames(st.name)!;
    await env.DB.prepare('INSERT OR REPLACE INTO kv(k, v) VALUES(?, ?)').bind(`padd:${uid}`, JSON.stringify({ ...st, exp: now + 30 * 60000 })).run();
    return send(env, uid, `<b>${esc(n1)}</b> і <b>${esc(n2)}</b>: ${slotText(st.slots)}, ${st.price} грн. Це пара, двоє учнів на одному уроці? Як платять?`,
      kb([[b('Пара: кожен за себе', 'pa:e')], [b('Пара: один рахунок', 'pa:s')], [b(`Ні, це один учень «${st.name}»`.slice(0, 60), 'pa:1')], [b('Скасувати', 'no')]]));
  }
  if (st) return addStudent(env, t, st, now);
  if (text.includes(',')) return send(env, uid, 'Схоже, ти додаєш учня, але я не розібрав рядок. Потрібні три частини через кому: ім\'я, дні з часом, ціна. Тривалість можна дописати четвертою.\n<code>Марк, вт чт 16:00, 450</code>\n<code>Оля, вт 16:00 чт 17:30, 500</code>\n<code>Ліза, пт 15:00, 600, 90 хв</code>\nДні пиши скорочено (пн вт ср чт пт сб нд), час як 16:00.\nУчень без постійного часу, лише ім\'я і ціна: <code>Марк, 450</code>', MENU);
  return send(env, uid, 'Не зрозумів. Ось приклади:\n<code>Марк, вт чт 16:00, 450</code>\n<code>перенеси Марка на четвер о 17</code>\n<code>Марк заплатив 8</code>\n<code>завтра мене не буде</code>\nПовна інструкція: кнопка «Допомога».', MENU);
}

/** «Марк, сб 12:00» or «Марк, сб 12:00, 450» where «Марк» is exactly the name of an existing student. */
function existingLine(text: string, students: c.Student[]): { s: c.Student; slots: Slot[] } | null {
  if (text.includes('\n')) return null;
  const p = text.split(',').map((x) => x.trim()).filter(Boolean);
  if (p.length < 2) return null;
  const hits = students.filter((s) => sameName(s.name, p[0]));
  if (hits.length !== 1) return null;
  const rest = p.slice(1).filter((x) => !/^\d[\d\s]*(грн|₴)?\.?$/i.test(x) && !/^\d{2,3}\s*(хв|min)/i.test(x));
  const slots = rest.length ? parseSlots(rest.join(' ')) : null;
  return slots && slots.length ? { s: hits[0], slots } : null;
}
const EVERY = ['', 'щопонеділка', 'щовівторка', 'щосереди', 'щочетверга', "щоп'ятниці", 'щосуботи', 'щонеділі'];
/** The question for an existing student written as a new one: «Разовий урок сб 12:00» / «Зробити постійним щосуботи» / «Ні». */
async function oneOffAsk(env: Env, uid: number, s: c.Student, slots: Slot[], now: number) {
  const sched = await c.schedText(env, s.id);
  if (slots.length > 1) return send(env, uid, `<b>${esc(s.name)}</b> уже є${sched ? ` (${sched})` : ''}. Новий постійний розклад: <code>${esc(c.firstName(s.name))} тепер ${slotText(slots)}</code>\nРазовий урок, лише цього разу: <code>додай ${esc(c.firstName(s.name))} урок у суботу о 12</code>`);
  const x = slots[0], ts = nextWeekday(now, x.day, x.time), when = `${DAY_SHORT[x.day]} ${hm(x.time)}`;
  return send(env, uid, `<b>${esc(s.name)}</b> уже є${sched ? ` (${sched})` : ` (${c.FLEX})`}. Урок <b>${label(ts)}</b>: разовий, лише цього разу, чи постійний ${EVERY[x.day]}?`,
    kb([[b(`Разовий урок ${when}`, `xo:${s.id}:${ts / 60000}`)], [b(`Зробити постійним ${EVERY[x.day]}`, `xr:${s.id}:${x.day}:${x.time}`)], [b('Ні', 'no')]]));
}

/** What a clash check looks at: everyone's weekly hours, and lessons that live outside the weekly schedule. Loaded in two queries. */
type ClashCtx = { names: { id: number; name: string }[]; reg: { sid: number; name: string; weekday: number; time_min: number; dur: number }[]; oneOff: { ts: number; name: string; dur: number }[] };
async function loadClash(env: Env, t: c.Tutor, now: number): Promise<ClashCtx> {
  const rows = (await env.DB.prepare(
    `SELECT s.id, s.name, COALESCE(s.dur, ?) dur, r.weekday, r.time_min FROM students s LEFT JOIN regular r ON r.student_id = s.id
     WHERE s.tutor_id = ? AND s.active = 1 ORDER BY s.id, r.id`).bind(t.dur, t.id).all<{ id: number; name: string; dur: number; weekday: number | null; time_min: number | null }>()).results;
  // Moved lessons, one-off lessons and hours already offered to someone live outside the weekly schedule.
  const oneOff = (await env.DB.prepare(
    `SELECT l.start_ts ts, s.name, COALESCE(l.dur, s.dur, ?) dur FROM lessons l JOIN students s ON s.id = l.student_id
      WHERE l.tutor_id = ? AND l.status = 'planned' AND l.start_ts > ? AND (l.start_ts != l.origin_ts OR l.extra = 1)
     UNION ALL
     SELECT m.new_ts ts, s.name, COALESCE(l.dur, s.dur, ?) dur FROM moves m JOIN lessons l ON l.id = m.lesson_id JOIN students s ON s.id = l.student_id
      WHERE l.tutor_id = ? AND l.status = 'planned' AND m.status = 'pending' AND m.new_ts > ?`).bind(t.dur, t.id, now, t.dur, t.id, now).all<{ ts: number; name: string; dur: number }>()).results;
  const names = [...new Map(rows.map((r) => [r.id, { id: r.id, name: r.name }])).values()];
  const reg = rows.filter((r) => r.weekday !== null).map((r) => ({ sid: r.id, name: r.name, weekday: r.weekday!, time_min: r.time_min!, dur: r.dur }));
  return { names, reg, oneOff };
}
/** Says who already has one of these weekly hours, or returns nothing when all are free. No I/O. */
function clashIn(ctx: ClashCtx, slots: Slot[], except: number[], dur: number): string | null {
  // Minutes from midnight are enough here: both sides fall on the same weekday.
  const hit = (aMin: number, aDur: number, x: Slot) => overlaps(aMin * 60000, aDur, x.time * 60000, dur);
  for (const x of slots) {
    const r = ctx.reg.find((r) => !except.includes(r.sid) && r.weekday === x.day && hit(r.time_min, r.dur, x));
    if (r) return `На ${DAY_SHORT[x.day]} ${hm(x.time)} уже стоїть ${esc(r.name)}. Обери інший час або день.`;
  }
  for (const o of ctx.oneOff) for (const x of slots)
    if (parts(o.ts).wd === x.day && hit(minutesOf(o.ts), o.dur, x))
      return `На ${label(o.ts)} уже стоїть разовий урок: ${esc(o.name)}. Обери інший час або спершу перенеси той урок.`;
  return null;
}
/** Says who already has one of these weekly hours, or returns nothing when all are free. `dur` is the length of the new lessons.
 *  `except` are students left out of the check: the student being changed and their pair partner. */
export async function clash(env: Env, t: c.Tutor, slots: Slot[], now: number, except: number | number[] = 0, dur = t.dur): Promise<string | null> {
  const ex = (Array.isArray(except) ? except : [except]).filter((x) => Number.isInteger(x));
  return clashIn(await loadClash(env, t, now), slots, ex, dur);
}

export const durError = `Тривалість уроку може бути ${DURS.slice(0, -1).join(', ')} або ${DURS[DURS.length - 1]} хв.`;
/** What goes into students.dur: null when it is the tutor's default, so the student follows later changes of the default. */
const storedDur = (t: c.Tutor, dur: number) => (dur === t.dur ? null : dur);
type NewStudent = { name: string; slots: Slot[]; price: number; dur?: number; icon?: string };
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const dupText = (name: string) => `Учень «${esc(name)}» уже є. Щоб не плутати, додай прізвище або літеру, наприклад: <code>${esc(name)} К</code>`;
const linkText = (bot: string, code: string) => (bot ? `Посилання для учня: https://t.me/${bot}?start=${code}` : 'Посилання для учня зараз не вийшло зробити: Telegram не відповів. Відкрий цього учня в «Учні» трохи згодом, посилання буде там.');

/** Adds many students with a fixed number of queries: everything is checked in memory (also against the students added before in
 *  the same message), written in one batch and turned into lessons once. Nothing is saved until `save()`. */
class Adder {
  private stmts: D1PreparedStatement[] = [];
  private constructor(private env: Env, private t: c.Tutor, private now: number, private ctx: ClashCtx, private bot: string) {}
  static async open(env: Env, t: c.Tutor, now: number) { return new Adder(env, t, now, await loadClash(env, t, now), await botUsername(env)); }
  get size() { return this.stmts.length; }
  private check(names: string[], st: NewStudent): string | null {
    for (const n of names) if (this.ctx.names.some((x) => sameName(x.name, n))) return `<b>${esc(n)}</b> не додав. ${dupText(n)}`;
    const dur = st.dur ?? this.t.dur;
    if (!DURS.includes(dur)) return `<b>${esc(st.name)}</b> не додав. ${durError}`;
    const busy = clashIn(this.ctx, st.slots, [], dur);
    return busy ? `<b>${esc(st.name)}</b> не додав. ${busy}` : null;
  }
  private put(st: NewStudent): { code: string; msg: string } {
    const dur = st.dur ?? this.t.dur, code = crypto.randomUUID().replace(/-/g, '').slice(0, 12), sid = -1 - this.ctx.names.length;
    const P = (sql: string, ...a: unknown[]) => this.env.DB.prepare(sql).bind(...a);
    this.stmts.push(P('INSERT INTO students(tutor_id, name, price, code, dur, icon) VALUES(?,?,?,?,?,?)', this.t.id, st.name, st.price, code, storedDur(this.t, dur), okIcon(st.icon) ? st.icon : ''));
    for (const x of st.slots) this.stmts.push(P('INSERT INTO regular(student_id, weekday, time_min) SELECT id, ?, ? FROM students WHERE code = ?', x.day, x.time, code));
    this.ctx.names.push({ id: sid, name: st.name });
    for (const x of st.slots) this.ctx.reg.push({ sid, name: st.name, weekday: x.day, time_min: x.time, dur });
    const sched = c.schedOr([...st.slots].sort((a, b) => a.day - b.day || a.time - b.time).map((x) => ({ weekday: x.day, time_min: x.time })));
    const flex = st.slots.length ? '' : '\nУрок щотижня обиратиме сам із твоїх вільних годин, ти підтверджуєш. Разовий урок можеш додати й самостійно: <code>додай ' + esc(c.firstName(st.name)) + 'у урок у суботу о 12</code>';
    return { code, msg: `Додав: <b>${esc(st.name)}</b>, ${sched}, ${st.price} грн за урок${dur !== this.t.dur ? `, ${dur} хв` : ''}.${flex}\n${linkText(this.bot, code)}` };
  }
  /** One student. */
  one(st: NewStudent): { ok: boolean; msg: string; code?: string } {
    const bad = this.check([st.name], st);
    if (bad) return { ok: false, msg: bad };
    return { ok: true, ...this.put(st) };
  }
  /** Two new students who are a pair from the start: the same hours, linked. */
  pair(names: [string, string], st: NewStudent, mode: 'each' | 'shared'): { ok: boolean; msg: string } {
    if (sameName(names[0], names[1])) return { ok: false, msg: `<b>${esc(names.join(' і '))}</b> не додав. Пара це двоє учнів з різними іменами.` };
    const bad = this.check(names, { ...st, name: names[0] });
    if (bad) return { ok: false, msg: bad };
    const a = this.put({ ...st, name: names[0] }), b2 = this.put({ ...st, name: names[1] });
    const P = (sql: string, ...x: unknown[]) => this.env.DB.prepare(sql).bind(...x);
    this.stmts.push(P('UPDATE students SET pair = (SELECT id FROM students WHERE code = ?), pair_mode = ? WHERE code = ?', b2.code, mode, a.code));
    this.stmts.push(P('UPDATE students SET pair = (SELECT id FROM students WHERE code = ?), pair_mode = ? WHERE code = ?', a.code, mode, b2.code));
    const sched = c.schedOf([...st.slots].sort((x, y) => x.day - y.day || x.time - y.time).map((x) => ({ weekday: x.day, time_min: x.time }))) || 'поки без постійного розкладу';
    // The first one is inserted first, so it has the smaller id and holds a shared account.
    const msg = `Готово: <b>${esc(names[0])} і ${esc(names[1])}</b> тепер пара, ${c.MODE_TEXT[mode]}. Розклад: <b>${sched}</b>.${mode === 'shared'
      ? ` Ціна за пару ${st.price} грн, рахунок спільний. Оплату пиши на будь-кого з двох: <code>${esc(c.firstName(names[0]))} заплатив 8</code>.` : ''} Обом сім'ям написав.`;
    return { ok: true, msg: `${a.msg}\n${b2.msg}\n${msg}` };
  }
  /** Writes everything in one batch and creates the lessons of the next 14 days once. */
  async save() {
    if (!this.stmts.length) return;
    await this.env.DB.batch(this.stmts);
    this.stmts = [];
    await c.materialize(this.env, this.now, this.t.id);
  }
}

/** Adds one student and saves at once. */
export async function addStudentFull(env: Env, t: c.Tutor, st: NewStudent, now: number) {
  const ad = await Adder.open(env, t, now), r = ad.one(st);
  if (r.ok) await ad.save();
  return r;
}
export async function addStudentCore(env: Env, t: c.Tutor, st: NewStudent, now: number): Promise<string> {
  return (await addStudentFull(env, t, st, now)).msg;
}

async function addStudent(env: Env, t: c.Tutor, st: NewStudent, now: number) {
  const msg = await addStudentCore(env, t, st, now);
  return send(env, t.id, msg.startsWith('Додав') ? `${msg}\n\nПерешли його учневі або комусь із батьків, і я почну нагадувати.${st.slots.length ? `\nРазовий урок (лише цього разу, не щотижня): <code>додай ${esc(c.firstName(st.name))} урок у суботу о 12</code>` : ''}` : msg, MENU);
}

/** Two new students who are a pair from the start: same hours, then linked. Nothing is left behind when one of them cannot be added. */
export async function addPairNew(env: Env, t: c.Tutor, names: [string, string], st: NewStudent, mode: 'each' | 'shared', now: number): Promise<{ ok: boolean; msg: string }> {
  const ad = await Adder.open(env, t, now), r = ad.pair(names, st, mode);
  if (r.ok) await ad.save();
  return r;
}

async function joinStudent(env: Env, uid: number, code: string, now: number) {
  const s = await env.DB.prepare('SELECT * FROM students WHERE code = ? AND active = 1').bind(code).first<c.Student>();
  if (!s) return send(env, uid, 'Це посилання вже не працює. Попроси нове.');
  if (s.tutor_id === uid) return send(env, uid, 'Це посилання для учня. Перешли його учневі.');
  const joined = await env.DB.prepare('INSERT OR IGNORE INTO contacts(tg_id, student_id) VALUES(?,?)').bind(uid, s.id).run();
  // Opening the same link again is not news for the tutor.
  if (joined.meta.changes) await send(env, s.tutor_id, `<b>${esc(s.name)}</b>: посилання відкрито, учень у боті. Тепер нагадування йдуть напряму.`);
  const mate = s.pair ? await c.getStudent(env, s.pair) : null;
  // Someone who tapped «Я репетитор» first but has no students of their own gets rid of the tutor keyboard.
  const me = await c.getTutor(env, uid);
  const drop = me && !(await c.studentsOf(env, uid)).length ? { remove_keyboard: true } : undefined;
  const sched = await c.schedText(env, s.id), flex = !sched && !mate, f = formOf(await c.getTutor(env, s.tutor_id)), n = T(f);
  await send(env, uid, `Привіт! Тут розклад уроків: <b>${esc(s.name)}</b>, ${sched || c.FLEX}.${mate ? ` Уроки в парі, з тобою буде ${esc(c.firstName(mate.name))}.` : ''}${flex ? ` Урок на кожен тиждень обираєш самостійно із вільних годин${f ? ` ${n.gen}` : ''}: кнопка «Обрати час уроку» нижче або /book.` : ''}\n\nЯ нагадаю за день і за годину до уроку. ${mate ? `Якщо не зможеш прийти, натисни «Не зможу», ${c.decide(f)}.` : 'Перенести чи скасувати урок можна кнопками під повідомленням або синьою кнопкою «Дзвоник» зліва внизу.'} Якщо щось напишеш сюди (текст, голосове, фото), я передам${f ? ` ${n.dat}` : ''}.`, drop ?? (flex ? c.bookKb(s.id) : undefined));
  return studentHome(env, uid, now);
}

/** «Обрати час уроку»: the days (or, with `ds`, the hours of one day) a student without a weekly time can book. `ok` false: `text` says why. */
async function bookView(env: Env, s: c.Student, now: number, ds = 0): Promise<{ ok: boolean; text: string; markup?: unknown }> {
  const chk = await c.bookCheck(env, s);
  if (!chk.ok) return { ok: false, text: chk.msg };
  const t = chk.t!, dur = c.durOf(s, t), f = formOf(t);
  const waiting = await c.bookingsOf(env, s.id, now);
  const wait = waiting.length ? `\nЧекають «так»${f ? ` ${T(f).gen}` : ''}: ${waiting.map((w) => label(w.ts)).join(', ')}.` : '';
  if (waiting.length >= c.BOOK_MAX) return { ok: true, text: `<b>${esc(s.name)}</b>: уже ${c.BOOK_MAX} запити чекають на відповідь. Дочекайся відповіді або скасуй один.${wait}`, markup: kb(waiting.map((w) => [b(`Скасувати запит ${label(w.ts)}`, `bx:${w.id}`)])) };
  const slots = await c.bookSlots(env, t, dur, now);
  if (!slots.length) return { ok: true, text: `<b>${esc(s.name)}</b>: вільних годин на найближчі 14 днів нема. Напиши${f ? ` ${T(f).dat}` : ''} сюди, я передам.${wait}` };
  if (!ds) return { ok: true, text: `<b>${esc(s.name)}</b>: обери день уроку (${dur} хв). ${c.bookRule(t)}${wait}`, markup: c.dayButtons(s.id, slots, 'bd') };
  const day = slots.filter((ts) => ts >= ds && ts < dayStart(ds, 1));
  return { ok: true, text: day.length ? `<b>${esc(s.name)}</b>: вільні години, ${label(ds).slice(0, 8)}. Обери, о котрій:` : `<b>${esc(s.name)}</b>: на цей день уже все зайнято.`,
    markup: kb([...c.slotButtons(s.id, day, 'bs').inline_keyboard, [b('Інший день', `bk:${s.id}`)]]) };
}
/** /book from a student or parent: one child without a weekly time goes straight to the days; several get a button each. */
async function bookStart(env: Env, uid: number, kids: c.Student[], now: number) {
  const flex: c.Student[] = [];
  for (const s of kids) if ((await c.bookCheck(env, s)).ok) flex.push(s);
  if (!flex.length) { const f = await kidsForm(env, kids); return send(env, uid, `У тебе постійний розклад, тож урок самостійно не обираєш. Щоб перенести урок, натисни «Перенести» під нагадуванням або синю кнопку «Дзвоник». Разовий урок узгодь${f ? ` із ${T(f).ins}` : ''}: просто напиши сюди, я передам.`); }
  if (flex.length > 1) return send(env, uid, 'Для кого обираємо урок?', kb(flex.map((s) => [b(s.name.slice(0, 40), `bk:${s.id}`)])));
  const v = await bookView(env, flex[0], now);
  return send(env, uid, v.text, v.markup);
}

/** The student whose balance and price this student pays from: themselves, or the account holder of a pair with one account. */
async function accountOf(env: Env, s: c.Student, list?: c.Student[]): Promise<c.Student> {
  const id = c.accountId(s);
  if (id === s.id) return s;
  return list?.find((x) => x.id === id) ?? (await c.getStudent(env, id)) ?? s;
}
/** "Марк і Оля" for the account of a pair with one account, the name otherwise. */
const acctName = (a: c.Student, list: c.Student[]) => (a.pair && a.pair_mode === 'shared' ? `${a.name} і ${list.find((x) => x.id === a.pair)?.name ?? ''}` : a.name);
/** What the tutor sees as a student's money line. The partner of a one-account pair has no balance of their own. */
const moneyLine = (s: c.Student, list: c.Student[]) => {
  if (!s.pair || s.pair_mode !== 'shared') return c.balanceText(s);
  const a = list.find((x) => x.id === c.accountId(s));
  return a && a.id !== s.id ? 'рахунок пари' : `${c.balanceText(s)} (пара)`;
};

async function studentHome(env: Env, uid: number, now: number, dropKeyboard = false) {
  if (dropKeyboard) await tg(env, 'sendMessage', { chat_id: uid, text: 'Ці кнопки не для учнів, тобі вони не потрібні. Ось твої уроки.', reply_markup: { remove_keyboard: true } });
  const forms = new Map<number, Form>();
  for (const s of await c.studentsOfContact(env, uid)) {
    const ls = await c.lessonsOfStudent(env, s.id, now), a = await accountOf(env, s);
    if (!forms.has(s.tutor_id)) forms.set(s.tutor_id, formOf(await c.getTutor(env, s.tutor_id)));
    const f = forms.get(s.tutor_id) ?? null;
    const mates = (l: { mates: string | null }) => (l.mates ? ` (у парі: ${esc(l.mates.split(', ').map(c.firstName).join(', '))})` : '');
    // A student without a weekly time books lessons; their waiting requests are listed with a way to take one back.
    const flex = !s.pair && !(await c.regularOf(env, s.id)).length, waiting = flex ? await c.bookingsOf(env, s.id, now) : [];
    const rows: Btn[][] = [];
    if (flex) rows.push([b('Обрати час уроку', `bk:${s.id}`)]);
    if (ls[0]) rows.push(ls[0].mates ? [b('Не зможу на найближчий', `nz:${ls[0].id}`)] : [b('Перенести найближчий', `mv:${ls[0].id}`), b('Скасувати його', `cx:${ls[0].id}`)]);
    for (const w of waiting) rows.push([b(`Скасувати запит ${label(w.ts)}`, `bx:${w.id}`)]);
    await send(env, uid, `<b>${esc(s.name)}</b>, найближчі уроки:\n${ls.slice(0, 4).map((l) => label(l.start_ts) + (l.extra ? ' (разовий)' : '') + mates(l)).join('\n') || 'поки нема'}${flex ? `\n\nПостійного часу нема: урок обираєш самостійно, кнопка «Обрати час уроку».${waiting.length ? `\nЧекають «так»${f ? ` ${T(f).gen}` : ''}: ${waiting.map((w) => label(w.ts)).join(', ')}.` : ''}` : ''}\n\nОплата: ${c.balanceText(a)}${a.id !== s.id || s.pair_mode === 'shared' ? ', рахунок спільний на пару' : ''}.`,
      rows.length ? kb(rows) : undefined);
  }
}

/** Two or more students fit the typed name: buttons to pick one. The command runs again for the chosen one. */
async function askWhich(env: Env, uid: number, text: string, name: string, hits: c.Student[], now: number) {
  await env.DB.prepare('INSERT OR REPLACE INTO kv(k, v) VALUES(?, ?)').bind(`who:${uid}`, JSON.stringify({ text, name, exp: now + 10 * 60000 })).run();
  const reg = (await env.DB.prepare(`SELECT student_id, weekday, time_min FROM regular WHERE student_id IN (${hits.map((s) => s.id).join(',')}) ORDER BY weekday, id`)
    .all<{ student_id: number; weekday: number; time_min: number }>()).results;
  const label_ = (s: c.Student) => [c.withIcon(s.name, s.icon), s.note ? `(${s.note.slice(0, 18)})` : '', c.schedOf(reg.filter((r) => r.student_id === s.id))].filter(Boolean).join(' ');
  return send(env, uid, `«${esc(name)}» підходить кільком учням. Кого ти маєш на увазі?`, kb([...hits.slice(0, 10).map((s) => [b(label_(s).slice(0, 60), `who:${s.id}`)]), [b('Скасувати', 'no')]]));
}

async function studentsList(env: Env, t: c.Tutor) {
  const list = await c.studentsOf(env, t.id);
  if (!list.length) return send(env, t.id, 'Учнів ще нема. Напиши, наприклад:\n<code>Марк, вт чт 16:00, 450</code>');
  const p = parts(Date.now());
  const fixed = new Set((await env.DB.prepare('SELECT DISTINCT r.student_id FROM regular r JOIN students s ON s.id = r.student_id WHERE s.tutor_id = ? AND s.active = 1').bind(t.id).all<{ student_id: number }>()).results.map((r) => r.student_id));
  return send(env, t.id, `<b>Учні</b>. Тисни на учня, щоб записати оплату чи взяти посилання. 👥 означає пару${list.some((s) => !fixed.has(s.id)) ? ', 🔀 без постійного часу (обирає урок сам)' : ''}.`,
    kb(list.map((s) => [b(`${isBday(s.bday, p.y, p.m, p.d) ? '🎂 ' : ''}${c.withIcon(s.name, s.icon)}${s.pair ? ' 👥' : ''}${fixed.has(s.id) ? '' : ' 🔀'}${s.note ? ` (${s.note.slice(0, 18)})` : ''} · ${moneyLine(s, list)}`, `st:${s.id}`)])));
}

async function studentCard(env: Env, t: c.Tutor, id: number) {
  const s = await c.getStudent(env, id);
  if (!s || s.tutor_id !== t.id) return;
  const bot_ = await botUsername(env), first = esc(s.name.split(' ')[0]);
  const link = bot_ ? `https://t.me/${bot_}?start=${s.code}` : 'зараз не вийшло зробити, Telegram не відповів. Відкрий картку ще раз за хвилину.';
  const joined = await env.DB.prepare('SELECT COUNT(*) n FROM contacts WHERE student_id = ?').bind(s.id).first<{ n: number }>();
  const mate = s.pair ? await c.getStudent(env, s.pair) : null, a = await accountOf(env, s);
  const pairLine = mate ? `У парі з: <b>${esc(mate.name)}</b>, ${c.MODE_TEXT[s.pair_mode ?? 'each']}.\n` : '';
  const price = a.id !== s.id ? `${a.price} грн за пару` : `${s.price} грн${s.pair_mode === 'shared' && s.pair ? ' за пару' : ''}`;
  const sched = await c.schedText(env, s.id), flex = !sched && !s.pair;
  return send(env, t.id, `<b>${esc(c.withIcon(s.name, s.icon))}</b>\n${pairLine}${s.note ? `Помітка (бачиш лише ти): <i>${esc(s.note)}</i>\n` : ''}${s.bday ? `День народження: ${bdayText(s.bday)}\n` : ''}${sched || c.FLEX} · ${price} · ${c.durOf(s, t)} хв\n${flex ? 'Урок обирає сам: кнопка «Обрати час уроку» в його чаті й на екрані «Дзвоник».\n' : ''}Оплата: ${c.balanceText(a)}${a.pair && a.pair_mode === 'shared' ? ' (спільний рахунок пари)' : ''}\n${joined?.n ? `Підключено до бота: ${joined.n}` : 'До бота ще ніхто не підключився'}\n\nПосилання для учня:\n${link}\n\nМожна написати:\n<code>${first} помітка: текст</code>\n<code>${first} ціна 500</code>\n<code>${first} тривалість 90</code>\n<code>${first} баланс 5</code>\n<code>${first} тепер вт 17:00 чт 18:00</code>\n${sched && !mate ? `<code>${first} без розкладу</code>\n` : ''}<code>${first} день народження 14.03</code>\n${mate ? `<code>розпарувати ${first}</code>` : `<code>пара ${first} і Оля</code>`}`,
    kb([[b('+1 урок', `pay:${a.id}:1`), b('+4', `pay:${a.id}:4`), b('+8', `pay:${a.id}:8`), b('−1', `pay:${a.id}:-1`)], [b(s.note ? 'Змінити помітку' : 'Помітка', `nt:${s.id}`), b('Прибрати учня', `del:${s.id}`)], ...(mate ? [[b('Розпарувати', `up:${s.id}`)]] : [])]));
}

async function money(env: Env, t: c.Tutor, now: number) {
  const p = parts(now), from = dayStart(now, 1 - p.d);
  const done = await c.monthMoney(env, t.id, from);
  const list = await c.studentsOf(env, t.id), debt = list.filter((s) => s.balance < 0);
  const lines = debt.map((s) => `${esc(acctName(s, list))}, ${-s.balance} ур., ${-s.balance * s.price} грн`);
  return sendCat(env, t.id, 'bantyk', `<b>Цього місяця проведено уроків: ${done.n}</b>\n${debt.length ? 'Не оплачено:\n' + lines.join('\n') : 'Боргів нема.'}`,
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
    text: `<b>Налаштування</b>\nКнопки нижче йдуть у тому ж порядку.\n\n1. Учень сам переносить не пізніше ніж за <b>${t.deadline_h} год</b> до уроку.\n2. Урок триває <b>${t.dur} хв</b>. Окремому учню: <code>Марк тривалість 90</code>\n3. Початок робочого дня: <b>${hm(t.work_start)}</b>.\n4. Кінець робочого дня: <b>${hm(t.work_end)}</b>.\n5. Нагадування учню: <b>${t.remind_day ? 'за день і за годину' : 'лише за годину'}</b>.\n6. Учням я пишу про тебе: <b>${formOf(t) ? T(formOf(t)).nom : 'ще не обрано'}</b>.\n${hoursText(t)}\nКнопки 3 і 4 ставлять однакові години на всі дні. Окремі години для кожного дня і вихідні задаються на екрані «Дзвоник», шестерня вгорі.\n\nНагадування отримує кожен, хто відкрив посилання учня: сам учень, хтось із батьків або обоє.`,
    markup: kb([
      opt('deadline_h', t.deadline_h, (v) => `${v} год`),
      opt('dur', t.dur, (v) => `${v} хв`),
      opt('work_start', mark || t.work_start, (v) => `з ${v / 60}`),
      opt('work_end', mark || t.work_end, (v) => `до ${v / 60}`),
      opt('remind_day', t.remind_day, (v) => (v ? 'день + година' : 'лише година')),
      (['f', 'm'] as const).map((v) => b((formOf(t) === v ? '● ' : '') + FORM_TEXT[v], `fs:${v}`)),
    ]),
  };
}
const settings = (env: Env, t: c.Tutor) => { const v = settingsView(t); return send(env, t.id, v.text, v.markup); };

// ---------- Pairs ----------

/** The question after «пара Марк і Оля»: what changes, and how they pay. */
export async function pairAsk(env: Env, t: c.Tutor, a1: c.Student, a2: c.Student): Promise<[string, unknown?]> {
  if (a1.id === a2.id) return ['Пара це двоє різних учнів.'];
  const busy = a1.pair ? a1 : a2.pair ? a2 : null;
  if (busy) return [`${esc(busy.name)} уже в парі. Спершу напиши <code>розпарувати ${esc(c.firstName(busy.name))}</code>.`];
  const s1 = await c.schedText(env, a1.id), s2 = await c.schedText(env, a2.id);
  const acc = a1.id < a2.id ? a1 : a2, other = acc === a1 ? a2 : a1;
  return [[
    `Пара <b>${esc(a1.name)} і ${esc(a2.name)}</b>: один урок на двох.`,
    `Спільний розклад як у ${esc(a1.name)}: <b>${s1 || 'поки без постійного розкладу'}</b>, урок ${c.durOf(a1, t)} хв.${s2 !== s1 ? ` Розклад ${esc(a2.name)} (${s2 || 'без розкладу'}) зміниться на цей.` : ''}`,
    '',
    'Як платять?',
    '«Кожен за себе»: у кожного своя ціна, свій рахунок і своє посилання.',
    `«Один рахунок на пару»: одна ціна за пару (${acc.price} грн, як у ${esc(acc.name)}) і один рахунок на двох, нагадування отримують обидві сім'ї.${other.balance ? ` Рахунок ${esc(other.name)} (${other.balance} ур.) додам у спільний.` : ''}`,
  ].join('\n'), kb([[b('Кожен за себе', `pr:${a1.id}:${a2.id}:e`)], [b('Один рахунок на пару', `pr:${a1.id}:${a2.id}:s`)], [b('Ні', 'no')]])];
}

/** Links two students: the second one takes the first one's weekly hours and length, and both get pair lessons from now on. */
export async function makePair(env: Env, t: c.Tutor, lead: c.Student, partner: c.Student, mode: 'each' | 'shared', now: number): Promise<c.Result> {
  if (lead.id === partner.id || lead.tutor_id !== t.id || partner.tutor_id !== t.id) return { ok: false, msg: 'Нема таких учнів.' };
  if (lead.pair || partner.pair) return { ok: false, msg: 'Хтось із них уже в парі.' };
  const slots = (await c.regularOf(env, lead.id)).map((r) => ({ day: r.weekday, time: r.time_min }));
  const busy = slots.length ? await clash(env, t, slots, now, [lead.id, partner.id], c.durOf(lead, t)) : null;
  if (busy) return { ok: false, msg: `Не можу зробити пару. ${busy}` };
  const key = Math.min(lead.id, partner.id), acc = key === lead.id ? lead : partner, other = acc === lead ? partner : lead;
  const P = (sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a);
  const regular = `student_id = ? AND status = 'planned' AND start_ts = origin_ts AND extra = 0 AND start_ts > ?`;
  await env.DB.batch([
    P('UPDATE students SET pair = ?, pair_mode = ? WHERE id = ?', partner.id, mode, lead.id),
    P('UPDATE students SET pair = ?, pair_mode = ?, dur = ? WHERE id = ?', lead.id, mode, lead.dur, partner.id),
    ...(mode === 'shared' && other.balance ? [P('UPDATE students SET balance = balance + ? WHERE id = ?', other.balance, acc.id), P('UPDATE students SET balance = 0 WHERE id = ?', other.id)] : []),
    P('DELETE FROM regular WHERE student_id = ?', partner.id),
    ...slots.map((x) => P('INSERT INTO regular(student_id, weekday, time_min) VALUES(?,?,?)', partner.id, x.day, x.time)),
    P(`UPDATE moves SET status = 'declined' WHERE status = 'pending' AND lesson_id IN (SELECT id FROM lessons WHERE ${regular})`, partner.id, now),
    P(`DELETE FROM lessons WHERE ${regular}`, partner.id, now),
  ]);
  await c.materialize(env, now, t.id);
  // The partner's new rows follow what already happened to the lead's lesson of the same week: moved, cancelled or the tutor away.
  const fresh = `student_id = ? AND status = 'planned' AND extra = 0 AND start_ts > ?`;
  await env.DB.batch([
    P(`UPDATE lessons SET status = 'cancelled' WHERE ${fresh} AND origin_ts IN (SELECT origin_ts FROM lessons WHERE student_id = ? AND status != 'planned')`, partner.id, now, lead.id),
    P(`UPDATE lessons SET start_ts = (SELECT x.start_ts FROM lessons x WHERE x.student_id = ? AND x.origin_ts = lessons.origin_ts), absent = (SELECT x.absent FROM lessons x WHERE x.student_id = ? AND x.origin_ts = lessons.origin_ts)
       WHERE ${fresh} AND origin_ts IN (SELECT origin_ts FROM lessons WHERE student_id = ? AND status = 'planned')`, lead.id, lead.id, partner.id, now, lead.id),
    P(`UPDATE lessons SET pair = ? WHERE student_id = ? AND status = 'planned' AND extra = 0 AND start_ts > ? AND origin_ts IN (SELECT origin_ts FROM lessons WHERE student_id = ? AND status = 'planned' AND extra = 0)`, key, lead.id, now, partner.id),
  ]);
  const sched = (await c.schedText(env, lead.id)) || 'поки без постійного розкладу';
  for (const [x, o] of [[lead, partner], [partner, lead]] as const)
    await c.notifyStudent(env, x.id, `<b>${esc(x.name)}</b>: тепер уроки в парі, з тобою буде ${esc(c.firstName(o.name))}. Розклад: <b>${sched}</b>.${mode === 'shared' ? ' Оплата спільна на двох.' : ''} Якщо не зможеш прийти, натисни «Не зможу» під нагадуванням.`);
  return {
    ok: true, msg: `Готово: <b>${esc(lead.name)} і ${esc(partner.name)}</b> тепер пара, ${c.MODE_TEXT[mode]}. Розклад: <b>${sched}</b>.${mode === 'shared'
      ? ` Ціна за пару ${acc.price} грн, рахунок спільний${other.balance ? ` (додав туди ${other.balance} ур. з рахунку ${esc(other.name)})` : ''}. Оплату пиши на будь-кого з двох: <code>${esc(c.firstName(lead.name))} заплатив 8</code>.`
      : ''} Обом сім'ям написав.`,
  };
}

/** Ends a pair: `keep` stays on the weekly hours, `leave` loses them and its pair lessons ahead. A shared balance stays with `keep`. */
async function unpairCore(env: Env, keep: c.Student, leave: c.Student, now: number) {
  const key = Math.min(keep.id, leave.id);
  const bal = keep.pair_mode === 'shared' && key === leave.id ? leave.balance : 0;
  const P = (sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a);
  const ahead = `student_id = ? AND status = 'planned' AND pair = ? AND start_ts > ?`;
  await env.DB.batch([
    P('UPDATE students SET pair = NULL, pair_mode = NULL WHERE id IN (?, ?)', keep.id, leave.id),
    ...(bal ? [P('UPDATE students SET balance = balance + ? WHERE id = ?', bal, keep.id), P('UPDATE students SET balance = 0 WHERE id = ?', leave.id)] : []),
    P('DELETE FROM regular WHERE student_id = ?', leave.id),
    P(`UPDATE moves SET status = 'declined' WHERE status = 'pending' AND lesson_id IN (SELECT id FROM lessons WHERE ${ahead})`, leave.id, key, now),
    P(`UPDATE lessons SET status = 'cancelled' WHERE ${ahead}`, leave.id, key, now),
    P(`UPDATE lessons SET pair = NULL WHERE ${ahead}`, keep.id, key, now),
  ]);
  return bal;
}

/** «розпарувати Марк»: Марк keeps the hours, the other one is told and waits for a new schedule. */
export async function unpair(env: Env, t: c.Tutor, keep: c.Student, now: number): Promise<c.Result> {
  if (keep.tutor_id !== t.id || !keep.pair) return { ok: false, msg: 'Цей учень не в парі.' };
  const leave = await c.getStudent(env, keep.pair);
  if (!leave) return { ok: false, msg: 'Цей учень не в парі.' };
  const bal = await unpairCore(env, keep, leave, now);
  await c.notifyStudent(env, keep.id, `<b>${esc(keep.name)}</b>: уроки тепер без пари, час той самий: ${await c.schedText(env, keep.id)}.`);
  await c.notifyStudent(env, leave.id, `<b>${esc(leave.name)}</b>: уроки в парі завершено. Поки постійного часу нема: ${formOf(t) ? `новий час скаже ${T(formOf(t)).nom}` : 'про новий час напишу'}, або обери урок самостійно.`, c.bookKb(leave.id));
  return { ok: true, msg: `Розпарував. ${esc(keep.name)} лишився на ${await c.schedText(env, keep.id) || 'своєму часі'}${bal ? `, спільний рахунок (${bal} ур.) перейшов до нього` : ''}. ${esc(leave.name)} тепер ${c.FLEX}: може сам обрати урок із твоїх вільних годин. Задати постійний час: <code>${esc(c.firstName(leave.name))} тепер вт 17:00</code>` };
}

// ---------- Free window ----------

/** "Who gets the window?" Shown after a cancellation, for «вікно ср 17:00» and for the Mini App's free hour. */
async function windowAsk(env: Env, t: c.Tutor, ts: number, now: number, out: (text: string, markup?: unknown) => Promise<unknown>) {
  const gap = await c.gapAt(env, t, ts, now);
  if (gap < 30) return out(`${c.whenAt(ts)} не вільно: час зайнятий, минув або поза твоїми робочими годинами.`);
  return out(`Вільне вікно <b>${c.whenAt(ts)}</b>, ${gap} хв. Кому запропонувати? Отримають лише підключені учні, чий урок вміщається у вікно.`,
    kb([[b('Усім підключеним', `wa:${ts / 60000}`)], [b('Обрати учнів', `wl:${ts / 60000}`)], [b('Ні', 'no')]]));
}
type WinPick = { ts: number; sel: number[] };
async function windowPicker(env: Env, t: c.Tutor, w: WinPick, now: number) {
  const gap = await c.gapAt(env, t, w.ts, now);
  const list = await c.studentsOf(env, t.id);
  const linked = list.length ? new Set((await env.DB.prepare(`SELECT DISTINCT student_id FROM contacts WHERE student_id IN (${list.map((s) => s.id).join(',')})`).all<{ student_id: number }>()).results.map((x) => x.student_id)) : new Set<number>();
  const fit = list.filter((s) => linked.has(s.id) && c.durOf(s, t) <= gap).slice(0, 30);
  if (!fit.length) return { text: `Нікому надіслати: учні не підключені до бота або їхній урок довший за вікно (${gap} хв).`, markup: undefined };
  return {
    text: `Вікно <b>${c.whenAt(w.ts)}</b>. Тисни на учнів, яким надіслати, потім «Надіслати обраним».`,
    markup: kb([...fit.map((s) => [b(`${w.sel.includes(s.id) ? '✓ ' : ''}${c.withIcon(s.name, s.icon)}`.slice(0, 60), `wt:${s.id}`)]), [b(`Надіслати обраним (${w.sel.length})`, 'wg')], [b('Скасувати', 'no')]]),
  };
}

async function onCallback(env: Env, q: any, now: number, after: (() => Promise<unknown>)[] = []) {
  const uid: number = q.from.id, [a, x, y, z] = String(q.data).split(':'), id = +x;
  const chat = q.message?.chat.id, mid = q.message?.message_id;
  const answer = (text = '', alert = false) => tg(env, 'answerCallbackQuery', { callback_query_id: q.id, text: text.replace(/<[^>]+>/g, '').slice(0, 190), show_alert: alert });
  const replace = (text: string, markup?: unknown) => q.message?.photo
    ? tg(env, 'editMessageCaption', { chat_id: chat, message_id: mid, caption: text, parse_mode: 'HTML', reply_markup: markup })
    : tg(env, 'editMessageText', { chat_id: chat, message_id: mid, text, parse_mode: 'HTML', reply_markup: markup });
  const t = await c.getTutor(env, uid);
  // A tutor's button counts as an interaction too: «Що нового» goes out once after the answer (only for a tutor with students).
  // Read again after the tap, so a form chosen by this very tap is not offered once more inside the news.
  if (t) after.push(async () => newsOnce(env, (await c.getTutor(env, uid)) ?? t));
  /** The lesson, if it exists and belongs to this person as its tutor or as a connected student or parent. */
  const mine = async () => {
    const l = Number.isInteger(id) ? await c.getLesson(env, id) : null;
    return l && (l.tutor_id === uid || (await c.isContact(env, uid, l.student_id))) ? l : null;
  };
  const pairOnly = (f: Form) => `Це урок у парі, самостійно його не перенесеш і не скасуєш. Якщо не зможеш, натисни «Не зможу», ${c.decide(f)}.`;

  if (a === 'no') { await answer(); return replace('Гаразд, нічого не змінюю.'); }
  if (a === 'role') {
    await answer();
    if (x === 's') return replace('Тоді попроси своє посилання на уроки і відкрий його. Я покажу твої уроки й нагадуватиму про них.');
    // A new tutor starts with this release: «Що нового» is for those who used the bot before it.
    await env.DB.batch([env.DB.prepare('INSERT OR IGNORE INTO tutors(id, name) VALUES(?, ?)').bind(uid, q.from.first_name ?? ''),
      env.DB.prepare('INSERT OR IGNORE INTO kv(k, v) VALUES(?, ?)').bind(`news:${uid}`, String(NEWS_V))]);
    // «Я репетиторка» / «Я репетитор» is the answer to the form question too; an old «role:t» button asks it after the greeting.
    const me = y === 'f' || y === 'm' ? await c.getTutor(env, uid) : null;
    const saved = me ? (await setForm(env, me, y)).ok : false;
    await replace(saved ? `Чудово, ти ${T(y as 'f' | 'm').nom}.` : 'Чудово, почнімо.');
    await greet(env, uid);
    return saved ? undefined : askForm(env, uid);
  }
  if (a === 'ok') {
    const l = await mine();
    if (!l || l.status !== 'planned') return answer('Цього уроку вже нема.');
    await env.DB.prepare('UPDATE lessons SET confirmed = 1 WHERE id = ?').bind(id).run();
    await answer('Чудово!');
    return replace(`<b>${esc(l.sname)}</b>: урок <b>${label(l.start_ts)}</b>. Чекаю!`);
  }
  if (a === 'nz') {
    const r = await c.cantCome(env, id, uid, now);
    if (!r.ok) return answer(r.msg, true);
    await answer();
    return send(env, uid, r.msg);
  }
  if (a === 'mv' || a === 'dd') {
    const l = await mine();
    if (!l || l.status !== 'planned') return answer('Цього уроку вже нема.');
    const tutor = (await c.getTutor(env, l.tutor_id))!, f = formOf(tutor), to = f ? ` ${T(f).dat}` : '';
    if (uid !== l.tutor_id && (await c.siblings(env, l)).length > 1) return answer(pairOnly(f), true);
    if (uid !== l.tutor_id && !l.absent && l.start_ts - now < tutor.deadline_h * 3600000)
      return answer(`До уроку менше ніж ${tutor.deadline_h} год, переносити самостійно вже запізно. Напиши сюди повідомлення, я передам${to}.`, true);
    const free = await c.freeFor(env, tutor, now, 10, l, l.absent ? dayStart(l.start_ts, 0) : 0, l.dur);
    await answer();
    if (!free.length) return send(env, uid, `Вільних годин найближчим часом нема. Напиши сюди повідомлення, я передам${to}.`);
    const head = `<b>${esc((await c.siblings(env, l)).map((m) => m.sname).join(' і '))}</b>, урок ${label(l.start_ts)}.`;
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
    return replace(r.msg, r.moveId ? kb([[b('Уже домовились, перенести одразу', `mf:${r.moveId}`)]]) : undefined);
  }
  if (a === 'ma' || a === 'md') { const r = await c.resolveMove(env, id, a === 'ma', uid, now); await answer(); return replace(r.msg); }
  if (a === 'cx') {
    const l = await mine();
    if (!l || l.status !== 'planned') return answer('Цього уроку вже нема.');
    if (uid !== l.tutor_id && (await c.siblings(env, l)).length > 1) return answer(pairOnly(formOf(await c.getTutor(env, l.tutor_id))), true);
    await answer();
    return send(env, uid, `Скасувати урок <b>${esc(l.sname)}</b> ${label(l.start_ts)}?`, kb([[b('Так, скасувати', `cy:${l.id}`), b('Ні', 'no')]]));
  }
  if (a === 'cy') {
    const r = await c.cancelLesson(env, id, uid, now);
    await answer();
    // The tutor freed this time: offer it to the others right away.
    return replace(r.msg, r.ok && r.ts && t && r.ts > now ? kb([[b('Запропонувати вікно', `wo:${r.ts / 60000}`)]]) : undefined);
  }
  if (a === 'wb' || a === 'wm') {
    const r = await c.claimOffer(env, id, +y, a === 'wb' ? 'extra' : 'move', uid, now);
    await answer(r.ok ? '' : r.msg, !r.ok);
    return r.ok || /зайнято|неактуальне/.test(r.msg) ? replace(r.msg) : undefined;
  }

  // A student without a weekly time books a lesson: day, then hour, then a request (or a lesson at once, if the tutor allowed it).
  if (a === 'bk' || a === 'bd') {
    const s = Number.isInteger(id) ? await c.getStudent(env, id) : null;
    if (!s || !(await c.isContact(env, uid, s.id))) return answer('Це не твій учень.', true);
    const v = await bookView(env, s, now, a === 'bd' ? +y * 60000 : 0);
    if (!v.ok) return answer(v.text.replace(/<[^>]+>/g, ''), true);
    await answer();
    return a === 'bk' ? send(env, uid, v.text, v.markup) : replace(v.text, v.markup);
  }
  if (a === 'bs') {
    const r = await c.requestBooking(env, id, +y * 60000, uid, now);
    if (!r.ok) { await answer(r.msg.replace(/<[^>]+>/g, ''), true); return /зайнят|минув/.test(r.msg) ? replace(r.msg, c.bookKb(id)) : undefined; }
    await answer();
    return replace(r.msg);
  }
  if (a === 'bx') { const r = await c.cancelBooking(env, id, uid, now); await answer(r.ok ? '' : r.msg, !r.ok); return r.ok ? replace(r.msg) : undefined; }

  if (!t) return answer();
  if (a === 'st') { await answer(); return studentCard(env, t, id); }

  if (a === 'pay' || a === 'payc') {
    // pay: the +1/+4/+8/−1 buttons of a student card; payc: «Так, +k ур.» after a sum in hryvnias.
    const s = await c.getStudent(env, id), n = +y;
    if (!s || s.tutor_id !== t.id || !Number.isInteger(n) || n === 0 || n < -1 || n > 40) return answer();
    // One payment per message: a double tap or a tap on an old message finds the claim already taken.
    const claim = await env.DB.prepare('INSERT OR IGNORE INTO kv(k, v) VALUES(?, ?)').bind(`tap:${chat ?? uid}:${mid ?? q.id}`, String(now)).run();
    if (!claim.meta.changes) return answer(a === 'pay' ? 'Цю оплату вже записано. Щоб записати ще одну, відкрий учня знову в «Учні».' : 'Цю оплату вже записано.', true);
    const acc = await accountOf(env, s), list = await c.studentsOf(env, t.id);
    const upd = await c.pay(env, acc.id, n, n < 0 ? 'fix' : null);
    const done = `Записав: ${esc(acctName(acc, list))} ${n > 0 ? '+' : ''}${n} ур. Тепер ${c.balanceText(upd)}.`;
    await answer(`${acctName(acc, list)}: ${n > 0 ? '+' : ''}${n}`);
    if (a === 'payc' || !q.message) return replace(done);
    // The card stays, without its payment buttons; the other buttons keep working.
    const rows = (q.message.reply_markup?.inline_keyboard ?? []).map((r: Btn[]) => r.filter((x) => !String(x.callback_data).startsWith('pay:'))).filter((r: Btn[]) => r.length);
    await tg(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: mid, reply_markup: { inline_keyboard: rows } });
    return send(env, uid, done);
  }
  if (a === 'who') {
    // The answer to «кого ти маєш на увазі?»: the command runs again with this student's id in place of the name.
    const key = `who:${uid}`, row = await env.DB.prepare('SELECT v FROM kv WHERE k = ?').bind(key).first<{ v: string }>();
    let w: { text: string; name: string; exp: number } | null = null;
    try { w = row ? JSON.parse(row.v) : null; } catch { w = null; }
    const s = await c.getStudent(env, id);
    if (!w || w.exp < now || !s || s.tutor_id !== t.id) return answer('Це питання вже неактуальне. Напиши команду ще раз.', true);
    if (!(await env.DB.prepare('DELETE FROM kv WHERE k = ? AND v = ?').bind(key, row!.v).run()).meta.changes) return answer();
    await answer();
    await replace(`Обрано: <b>${esc(s.name)}</b>.`);
    const low = w.text.toLowerCase(), at = low.indexOf(w.name);
    const again = at >= 0 ? `${w.text.slice(0, at)}#${s.id}${w.text.slice(at + w.name.length)}` : w.text.toLowerCase().replace(w.name, `#${s.id}`);
    return handleUpdate(env, { message: { message_id: mid, text: again, from: { id: uid }, chat: { id: uid, type: 'private' } } });
  }
  if (a === 'del' || a === 'delok') {
    const s = await c.getStudent(env, id);
    if (!s || s.tutor_id !== t.id) return answer();
    await answer();
    if (a === 'del') return replace(`Прибрати учня <b>${esc(s.name)}</b>? Його майбутні уроки зникнуть із розкладу, посилання перестане працювати.${s.balance ? `\nНа рахунку зараз: ${c.balanceText(s)}. Після цього я його не показуватиму.` : ''}${s.pair ? '\nПара розпадеться, другий учень лишиться на тому самому часі.' : ''}`,
      kb([[b('Так, прибрати', `delok:${s.id}`), b('Ні, лишити', 'no')]]));
    return replace(await removeStudent(env, s, formOf(t)));
  }
  if (a === 'late') {
    const l = await c.getLesson(env, id);
    if (!l || l.tutor_id !== t.id) return answer();
    await answer();
    if (y !== '1') return replace(`Урок ${esc(l.sname)} ${label(l.start_ts)} не рахую.`);
    // Counted once: the cancelled lesson becomes a held one.
    const upd = await env.DB.prepare("UPDATE lessons SET status = 'done' WHERE id = ? AND status = 'cancelled'").bind(l.id).run();
    if (upd.meta.changes) await c.bill(env, l.id, -1);
    return replace(`Урок ${esc(l.sname)} ${label(l.start_ts)} зараховано в оплату.`);
  }
  if (a === 'debt') {
    const r = await remindDebtors(env, t);
    await answer(`Нагадав: ${r.sent}`);
    return r.missed.length ? send(env, uid, `Не підключені до бота, нагадай особисто: ${r.missed.map(esc).join(', ')}.`) : undefined;
  }
  if (a === 'fm' || a === 'fs') {
    // fm: the one-time question; fs: the row in «Налаштування», which redraws the settings.
    const r = await setForm(env, t, x);
    if (!r.ok) return answer(r.msg, true);
    await answer('Збережено');
    if (a === 'fm') return replace(r.msg);
    const v = settingsView((await c.getTutor(env, uid))!);
    return replace(v.text, v.markup);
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
    await env.DB.prepare('INSERT OR REPLACE INTO kv(k, v) VALUES(?, ?)').bind(`note:${uid}`, JSON.stringify({ id: s.id, exp: now + NOTE_TTL })).run();
    await answer();
    return send(env, uid, `Напиши помітку для <b>${esc(s.name)}</b> наступним повідомленням. Наприклад: «7 клас, готуємось до НМТ, мама Ірина». Її бачиш лише ти, учень і батьки її не бачать. Чекаю 10 хвилин.`);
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

  // Pairs.
  if (a === 'p1') { const r = await c.holdWithOne(env, id, t.id, now); await answer(r.ok ? '' : r.msg, !r.ok); return r.ok ? replace(r.msg, r.markup) : undefined; }
  if (a === 'p2') {
    const l = await c.getLesson(env, id);
    if (!l || l.tutor_id !== t.id || l.status !== 'planned' || l.start_ts <= now) return answer('Цього уроку вже нема в розкладі.', true);
    const free = await c.freeFor(env, t, now, 10, l, 0, l.dur);
    await answer();
    const names = esc((await c.siblings(env, l)).map((m) => m.sname).join(' і '));
    if (!free.length) return replace(`Вільних годин найближчим часом нема. Урок ${names} лишається ${label(l.start_ts)}.`);
    return replace(`Переносимо обох: <b>${names}</b>, урок ${label(l.start_ts)}. На який день? Обидві сім'ї отримають пропозицію з «так» і «ні».`, c.dayButtons(l.id, free));
  }
  if (a === 'pr') {
    const s1 = await c.getStudent(env, id), s2 = await c.getStudent(env, +y);
    if (!s1 || !s2 || s1.tutor_id !== t.id || s2.tutor_id !== t.id || (z !== 'e' && z !== 's')) return answer();
    const r = await makePair(env, t, s1, s2, z === 's' ? 'shared' : 'each', now);
    await answer(r.ok ? '' : r.msg, !r.ok);
    return r.ok ? replace(r.msg) : undefined;
  }
  if (a === 'up') {
    const s = await c.getStudent(env, id);
    if (!s || s.tutor_id !== t.id) return answer();
    const r = await unpair(env, t, s, now);
    await answer(r.ok ? '' : r.msg, !r.ok);
    return r.ok ? replace(r.msg) : undefined;
  }
  if (a === 'pa') {
    const key = `padd:${uid}`, row = await env.DB.prepare('SELECT v FROM kv WHERE k = ?').bind(key).first<{ v: string }>();
    let st: (NewStudent & { exp: number }) | null = null;
    try { st = row ? JSON.parse(row.v) : null; } catch { st = null; }
    if (!st || st.exp < now || !pairNames(st.name)) return answer('Це питання вже неактуальне. Напиши учня ще раз.', true);
    // Deleting first makes a double tap harmless.
    if (!(await env.DB.prepare('DELETE FROM kv WHERE k = ? AND v = ?').bind(key, row!.v).run()).meta.changes) return answer();
    await answer();
    if (x === '1') { const msg = await addStudentCore(env, t, st, now); return replace(msg); }
    const r = await addPairNew(env, t, pairNames(st.name)!, st, x === 's' ? 'shared' : 'each', now);
    return replace(r.ok ? `${r.msg}\n\nПерешли кожному його посилання.` : r.msg);
  }
  if (a === 'xo') {
    // «Разовий урок сб 12:00» from the question above. A pair is asked for whom, as with «додай Марку урок».
    const s = await c.getStudent(env, id), ts = +y * 60000;
    if (!s || s.tutor_id !== t.id || !Number.isInteger(ts)) return answer();
    await answer();
    if (s.pair) {
      const o = await c.getStudent(env, s.pair);
      return replace(`${esc(s.name)} у парі з ${esc(o?.name ?? '')}. Разовий урок <b>${label(ts)}</b> для кого?`,
        kb([[b('Для пари', `xp:${s.id}:${y}:1`), b(`Лише ${s.name}`.slice(0, 40), `xp:${s.id}:${y}:0`)], [b('Ні', 'no')]]));
    }
    const r = await c.addExtra(env, t, s, ts, false, now);
    return replace(r.msg);
  }
  if (a === 'xr') {
    // «Зробити постійним щосуботи»: this hour joins the weekly schedule (instead of another hour on the same weekday).
    const s = await c.getStudent(env, id), day = +y, time = +z;
    if (!s || s.tutor_id !== t.id || !(day >= 1 && day <= 7) || !(time >= 0 && time < 1440)) return answer();
    const cur = (await c.regularOf(env, s.id)).filter((r) => r.weekday !== day).map((r) => ({ day: r.weekday, time: r.time_min }));
    const r = await reschedule(env, t, s, [...cur, { day, time }].sort((p1, p2) => p1.day - p2.day || p1.time - p2.time), now);
    await answer(r.ok ? '' : r.msg, !r.ok);
    return replace(r.msg);
  }
  if (a === 'xp') {
    const s = await c.getStudent(env, id);
    if (!s || s.tutor_id !== t.id) return answer();
    const r = await c.addExtra(env, t, s, +y * 60000, z === '1', now);
    await answer(r.ok ? '' : r.msg, !r.ok);
    return r.ok ? replace(r.msg) : undefined;
  }

  // Free windows.
  if (a === 'wo') { await answer(); return windowAsk(env, t, id * 60000, now, (text, markup) => send(env, uid, text, markup)); }
  if (a === 'wa') {
    const r = await c.offerWindow(env, t, id * 60000, null, now);
    await answer(r.ok ? '' : r.msg, !r.ok);
    return r.ok ? replace(r.msg, r.markup) : undefined;
  }
  if (a === 'wl' || a === 'wt' || a === 'wg') {
    const key = `win:${uid}`;
    let w: WinPick | null = null;
    if (a === 'wl') w = { ts: id * 60000, sel: [] };
    else { try { w = JSON.parse((await env.DB.prepare('SELECT v FROM kv WHERE k = ?').bind(key).first<{ v: string }>())?.v ?? 'null'); } catch { w = null; } }
    if (!w) return answer('Цей список уже неактуальний. Натисни «Запропонувати вікно» ще раз.', true);
    if (a === 'wg') {
      if (!w.sel.length) return answer('Обери хоча б одного учня.', true);
      await env.DB.prepare('DELETE FROM kv WHERE k = ?').bind(key).run();
      const r = await c.offerWindow(env, t, w.ts, w.sel, now);
      await answer(r.ok ? '' : r.msg, !r.ok);
      return r.ok ? replace(r.msg, r.markup) : undefined;
    }
    if (a === 'wt') w.sel = w.sel.includes(id) ? w.sel.filter((v) => v !== id) : [...w.sel, id];
    await env.DB.prepare('INSERT OR REPLACE INTO kv(k, v) VALUES(?, ?)').bind(key, JSON.stringify(w)).run();
    const v = await windowPicker(env, t, w, now);
    await answer();
    return replace(v.text, v.markup);
  }
  if (a === 'wc') { const r = await c.withdrawOffer(env, id, t.id); await answer(r.ok ? '' : r.msg, !r.ok); return r.ok ? replace(r.msg) : undefined; }
  if (a === 'wy' || a === 'wn') { const r = await c.confirmOffer(env, id, a === 'wy', t.id, now); await answer(r.ok ? '' : r.msg, !r.ok); return replace(r.msg); }
  return answer();
}

/** A new permanent weekly schedule for one student, or for both members of a pair. One-off and already moved lessons stay where they are. */
export async function reschedule(env: Env, t: c.Tutor, s: c.Student, slots: Slot[], now: number, dur = c.durOf(s, t)): Promise<c.Result> {
  if (!DURS.includes(dur)) return { ok: false, msg: durError };
  const partner = s.pair ? await c.getStudent(env, s.pair) : null;
  const who = partner ? [s, partner] : [s];
  const busy = await clash(env, t, slots, now, who.map((x) => x.id), dur);
  if (busy) return { ok: false, msg: busy };
  if (dur !== c.durOf(s, t)) {
    // The lessons that stay (moved and one-off ones) must still fit with the new length.
    for (const x of who) { const r = await futureFit(env, t, x.id, dur, now, true); if (r) return { ok: false, msg: r }; }
  }
  const regular = "student_id = ? AND status = 'planned' AND start_ts = origin_ts AND extra = 0 AND start_ts > ?";
  // Days the tutor said «мене не буде»: the recreated lessons on those days keep the mark (not charged, not reminded).
  const away = [...new Set((await env.DB.prepare("SELECT start_ts FROM lessons WHERE tutor_id = ? AND status = 'planned' AND absent = 1 AND start_ts > ?").bind(t.id, now)
    .all<{ start_ts: number }>()).results.map((r) => dayStart(r.start_ts, 0)))];
  await env.DB.batch(who.flatMap((x) => [
    env.DB.prepare('UPDATE students SET dur = ? WHERE id = ?').bind(storedDur(t, dur), x.id),
    env.DB.prepare("UPDATE lessons SET dur = ? WHERE student_id = ? AND status = 'planned' AND start_ts > ?").bind(dur, x.id, now),
    env.DB.prepare('DELETE FROM regular WHERE student_id = ?').bind(x.id),
    ...slots.map((y) => env.DB.prepare('INSERT INTO regular(student_id, weekday, time_min) VALUES(?,?,?)').bind(x.id, y.day, y.time)),
    env.DB.prepare(`UPDATE moves SET status = 'declined' WHERE status = 'pending' AND lesson_id IN (SELECT id FROM lessons WHERE ${regular})`).bind(x.id, now),
    env.DB.prepare(`DELETE FROM lessons WHERE ${regular}`).bind(x.id, now),
  ]));
  await c.materialize(env, now, t.id);
  if (away.length) await env.DB.batch(away.flatMap((ds) => who.map((x) => env.DB.prepare("UPDATE lessons SET absent = 1 WHERE student_id = ? AND status = 'planned' AND start_ts >= ? AND start_ts < ?").bind(x.id, ds, dayStart(ds, 1)))));
  const sched = await c.schedText(env, s.id), name = esc(who.map((x) => x.name).join(' і '));
  for (const x of who) await c.notifyStudent(env, x.id, `<b>${esc(x.name)}</b>: новий постійний розклад, <b>${sched}</b>.${partner ? ' Уроки й далі в парі.' : ''}`);
  return { ok: true, msg: `Новий постійний розклад ${name}: <b>${sched}</b>. Разові уроки й ті, що ви вже перенесли окремо, лишились на своїх місцях.` };
}

/** «Марк без розкладу»: no weekly time from now on. The weekly lessons ahead go away; one-off and already moved lessons stay. */
export async function makeFlexible(env: Env, t: c.Tutor, s: c.Student, now: number): Promise<c.Result> {
  if (s.tutor_id !== t.id) return { ok: false, msg: 'Нема такого учня.' };
  const name = esc(s.name), first = esc(c.firstName(s.name));
  if (s.pair) return { ok: false, msg: `${name} у парі, а пара ходить на спільний час. Спершу <code>розпарувати ${first}</code>, тоді зробиш без постійного часу.` };
  if (!(await c.regularOf(env, s.id)).length) return { ok: true, msg: `${name} і так ${c.FLEX}. Задати постійний час: <code>${first} тепер вт 16:00</code>` };
  const regular = "student_id = ? AND status = 'planned' AND start_ts = origin_ts AND extra = 0 AND start_ts > ?";
  const r = await env.DB.batch([
    env.DB.prepare('DELETE FROM regular WHERE student_id = ?').bind(s.id),
    env.DB.prepare(`UPDATE moves SET status = 'declined' WHERE status = 'pending' AND lesson_id IN (SELECT id FROM lessons WHERE ${regular})`).bind(s.id, now),
    env.DB.prepare(`DELETE FROM lessons WHERE ${regular}`).bind(s.id, now),
  ]);
  const gone = r[2]?.meta?.changes ?? 0;
  const kept = (await env.DB.prepare("SELECT start_ts FROM lessons WHERE student_id = ? AND status = 'planned' AND start_ts > ? ORDER BY start_ts").bind(s.id, now).all<{ start_ts: number }>()).results;
  const keptText = kept.length ? ` Лишились окремо записані уроки: ${kept.slice(0, 4).map((l) => label(l.start_ts)).join(', ')}.` : '';
  const f = formOf(t);
  await c.notifyStudent(env, s.id, `<b>${name}</b>: тепер ${c.FLEX}. Урок на кожен тиждень обираєш самостійно із вільних годин${f ? ` ${T(f).gen}` : ''}: кнопка нижче або /book.${keptText}`, c.bookKb(s.id));
  return { ok: true, msg: `Готово: ${name} тепер ${c.FLEX}. Прибрав уроків за розкладом попереду: ${gone}.${keptText} Тепер ${first} сам обирає урок із твоїх вільних годин, а ти підтверджуєш (або записи приймаються самі, див. «Налаштування»). Повернути постійний час: <code>${first} тепер вт 16:00</code>` };
}

export async function removeStudent(env: Env, s: c.Student, f: Form = null): Promise<string> {
  let extra = '';
  if (s.pair) {
    // The partner stays on the same hours, alone.
    const o = await c.getStudent(env, s.pair);
    if (o) {
      const bal = await unpairCore(env, o, s, Date.now());
      await c.notifyStudent(env, o.id, `<b>${esc(o.name)}</b>: уроки тепер без пари, час той самий.`);
      extra = ` ${esc(o.name)} лишився на тому самому часі без пари${bal ? `, спільний рахунок (${bal} ур.) тепер його` : ''}.`;
    }
  }
  await c.notifyStudent(env, s.id, `<b>${esc(s.name)}</b>: ${g(f, 'репетитор завершив заняття', 'репетиторка завершила заняття', 'заняття')} в цьому боті${f ? '' : ' завершено'}. Майбутні уроки прибрано з розкладу.`);
  await env.DB.batch([
    env.DB.prepare('UPDATE students SET active = 0 WHERE id = ?').bind(s.id),
    env.DB.prepare("UPDATE moves SET status = 'declined' WHERE status = 'pending' AND lesson_id IN (SELECT id FROM lessons WHERE student_id = ?)").bind(s.id),
    env.DB.prepare("UPDATE lessons SET status = 'cancelled' WHERE student_id = ? AND status = 'planned'").bind(s.id),
    env.DB.prepare("UPDATE offers SET status = 'closed' WHERE sid = ? AND status = 'claimed'").bind(s.id),
  ]);
  return `Прибрав учня ${esc(s.name)} і його майбутні уроки.${extra}`;
}

/** Debt reminders. A pair with one account owes together: both families hear it. */
export async function remindDebtors(env: Env, t: c.Tutor, onlyId = 0) {
  const list = await c.studentsOf(env, t.id);
  const debt = list.filter((s) => s.balance < 0 && (!onlyId || s.id === onlyId));
  const missed: string[] = [];
  const contacts = await c.contactsOf(env, debt.flatMap((s) => (s.pair && s.pair_mode === 'shared' ? [s.id, s.pair] : [s.id])));
  for (const s of debt) {
    const name = acctName(s, list), who = s.pair && s.pair_mode === 'shared' ? [s.id, s.pair] : [s.id];
    let n = 0;
    for (const id of who) n += await c.notifyFrom(env, contacts, id, `<b>${esc(name)}</b>: нагадування про оплату. Не оплачено ${-s.balance} ур., ${-s.balance * s.price} грн.`);
    if (!n) missed.push(name);
  }
  return { sent: debt.length - missed.length, missed };
}

/** Would the future lessons of one student still fit next to everyone else's if they lasted `dur` minutes? Returns the problem or null.
 *  `onlyKept` looks only at moved and one-off lessons (the weekly ones are about to be recreated). */
async function futureFit(env: Env, t: c.Tutor, studentId: number, dur: number, now: number, onlyKept = false): Promise<string | null> {
  const own = (await c.lessonsOfTutor(env, t.id, now, now + 15 * 86400000)).filter((l) => l.student_id === studentId && (!onlyKept || l.extra || l.start_ts !== l.origin_ts));
  for (const l of own) {
    const busy = await c.busyOf(env, t.id, l.start_ts - 4 * 3600000, l.start_ts + 4 * 3600000, l);
    const hit = busy.find((x) => overlaps(x.ts, x.dur, l.start_ts, dur));
    if (hit) return `Не можу: урок ${esc(l.sname)} ${label(l.start_ts)} на ${dur} хв зачепить інший урок о ${hm(minutesOf(hit.ts))}. Спершу перенеси один із них.`;
  }
  return null;
}

/** "Марк тривалість 90": a new lesson length for one student (both members of a pair), for the weekly hours and the lessons ahead. Past lessons keep theirs. */
export async function setStudentDur(env: Env, t: c.Tutor, s: c.Student, dur: number, now: number): Promise<c.Result> {
  if (!DURS.includes(dur)) return { ok: false, msg: durError };
  const partner = s.pair ? await c.getStudent(env, s.pair) : null;
  const who = partner ? [s, partner] : [s];
  if (dur === c.durOf(s, t)) {
    if (s.dur !== null && dur === t.dur) await env.DB.prepare(`UPDATE students SET dur = NULL WHERE id IN (${who.map((x) => x.id).join(',')})`).run();
    return { ok: true, msg: `Урок ${esc(s.name)} і так триває ${dur} хв.` };
  }
  const slots = (await c.regularOf(env, s.id)).map((r) => ({ day: r.weekday, time: r.time_min }));
  const busy = slots.length ? await clash(env, t, slots, now, who.map((x) => x.id), dur) : null;
  if (busy) return { ok: false, msg: `Не можу зробити урок ${esc(s.name)} на ${dur} хв. ${busy}` };
  for (const x of who) { const r = await futureFit(env, t, x.id, dur, now); if (r) return { ok: false, msg: r }; }
  await env.DB.batch(who.flatMap((x) => [
    env.DB.prepare('UPDATE students SET dur = ? WHERE id = ?').bind(storedDur(t, dur), x.id),
    env.DB.prepare("UPDATE lessons SET dur = ? WHERE student_id = ? AND status = 'planned' AND start_ts > ?").bind(dur, x.id, now),
  ]));
  return { ok: true, msg: `Тепер урок ${esc(who.map((x) => x.name).join(' і '))} триває <b>${dur} хв</b>. Уже проведені уроки не змінились.` };
}

/** Settings take only the offered values; a longer lesson must not make existing lessons overlap. A pair lesson counts once. */
export async function setOption(env: Env, t: c.Tutor, key: string, val: number, now: number): Promise<c.Result> {
  if (!OPTS[key]?.includes(val)) return { ok: false, msg: '' };
  if (key === 'dur' && val !== t.dur) {
    // Only students without their own length follow the default.
    const own = new Map((await c.studentsOf(env, t.id)).map((s) => [s.id, s.dur]));
    const after = (sid: number, cur: number) => (own.has(sid) && own.get(sid) === null ? val : cur);
    const ls = c.collapse(await c.lessonsOfTutor(env, t.id, now, now + 15 * 86400000));
    const tight = firstOverlap(ls.map((l) => ({ ts: l.start_ts, dur: after(l.student_id, l.dur), l })));
    if (tight) return { ok: false, msg: `Не можу: урок ${tight.l.sname} ${label(tight.l.start_ts)} стоїть ближче ніж за ${val} хв до попереднього. Спершу розведи їх.` };
    const reg = (await env.DB.prepare('SELECT r.weekday, r.time_min, s.dur, COALESCE(MIN(s.id, s.pair), s.id) pk FROM regular r JOIN students s ON s.id = r.student_id WHERE s.tutor_id = ? AND s.active = 1').bind(t.id)
      .all<{ weekday: number; time_min: number; dur: number | null; pk: number }>()).results;
    const seen = new Set<string>(), uniq = reg.filter((r) => { const k = `${r.pk}:${r.weekday}:${r.time_min}`; return !seen.has(k) && !!seen.add(k); });
    const wk = firstOverlap(uniq.map((r) => ({ ts: (r.weekday * 1440 + r.time_min) * 60000, dur: r.dur ?? val, r })));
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
const slotText = (slots: Slot[]) => slots.map((x) => `${DAY_SHORT[x.day]} ${hm(x.time)}`).join(', ') || c.FLEX;

async function importStart(env: Env, t: c.Tutor, tt: Timetable, now: number) {
  if (tt.items.length > IMPORT_MAX) return send(env, t.id, `Тут ${plural(tt.items.length, ['учень', 'учні', 'учнів'])}, за раз я беру до ${IMPORT_MAX}. Розбий розклад на кілька повідомлень.`);
  const have = new Set((await c.studentsOf(env, t.id)).map((s) => s.name.toLowerCase()));
  const p: Pending = { exp: now + IMPORT_TTL, items: [], bad: [...tt.bad], skipped: [] };
  for (const it of tt.items) {
    if (have.has(it.name.toLowerCase()) || it.pair?.some((n) => have.has(n.toLowerCase()))) p.skipped.push(it.name);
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
  const noPrice = p.items.filter((x) => x.price === undefined), pairs = p.items.filter((x) => x.pair);
  const lines = p.items.map((x, i) => `${i + 1}. <b>${esc(x.name)}</b>${x.pair ? ' (пара?)' : ''}: ${slotText(x.slots)} · ${x.price !== undefined ? `${x.price} грн` : 'ціни нема'}${x.dur && x.dur !== t.dur ? ` · ${x.dur} хв` : ''}`);
  const out = [`<b>Розпізнав ${plural(p.items.length, ['учня', 'учнів', 'учнів'])}:</b>`, ...lines];
  if (p.bad.length) out.push('', `<b>Не зрозумів рядки:</b>`, ...p.bad.slice(0, 10).map((x) => `«${esc(x.slice(0, 80))}»`), ...(p.bad.length > 10 ? [`і ще ${p.bad.length - 10}`] : []), 'Їх додай окремо, наприклад: <code>Марк, вт чт 16:00, 450</code>');
  if (p.skipped.length) out.push('', `Уже є в «Учні», пропущу: ${esc(p.skipped.join(', '))}.`);
  if (pairs.length) out.push('', `Схоже на пари: ${esc(pairs.map((x) => x.name).join(', '))}. Пара це двоє учнів на одному уроці. Обери кнопкою, як вони платять, або додай кожну як одного учня з таким іменем.`);
  // With pairs the yes says how they pay; without pairs it stays one button as before.
  const yes = (pre: string, base: string) => pairs.length
    ? [[b(`${pre}пари: кожен за себе`, `imp:${base}e`)], [b(`${pre}пари: один рахунок`, `imp:${base}s`)], [b(`${pre}пару як одного учня`, `imp:${base}1`)]]
    : [[b(pre ? 'Додати, ціну вкажу потім' : 'Так, додати всіх', `imp:${base}`)]];
  if (noPrice.length) {
    out.push('', `Ціни нема: ${esc(noPrice.map((x) => x.name).join(', '))}. Напиши одне число, і я поставлю його всім: <code>450</code>. Або кожному: <code>${esc(noPrice.slice(0, 2).map((x, i) => `${x.name.split(' ')[0]} ${i ? 500 : 450}`).join(', '))}</code>`);
    return { text: out.join('\n'), markup: kb([...yes(pairs.length ? 'Без ціни, ' : 'x', '0'), [b('Скасувати', 'imp:n')]]) };
  }
  out.push('', 'Додаю всіх? Якщо чийсь час уже зайнятий, цього учня пропущу і скажу.');
  return { text: out.join('\n'), markup: kb([...yes(pairs.length ? 'Так, ' : '', 'y'), [b('Скасувати', 'imp:n')]]) };
}

async function importConfirm(env: Env, t: c.Tutor, x: string, now: number, answer: (text?: string, alert?: boolean) => Promise<any>, replace: (text: string, markup?: unknown) => Promise<any>) {
  const key = `imp:${t.id}`;
  if (x === 'n') {
    await env.DB.prepare('DELETE FROM kv WHERE k = ?').bind(key).run();
    await answer();
    return replace('Скасовано, нікого не додав.');
  }
  const base = x[0], mode = x.slice(1);
  if ((base !== 'y' && base !== '0') || !['', 'e', 's', '1'].includes(mode)) return answer();
  const row = await env.DB.prepare('SELECT v FROM kv WHERE k = ?').bind(key).first<{ v: string }>();
  const p = pendingOf(row?.v, now);
  if (!p) return answer('Цей список уже неактуальний. Надішли розклад ще раз.', true);
  if (base === 'y' && p.items.some((i) => i.price === undefined)) return answer('Спершу напиши ціну або натисни «Додати, ціну вкажу потім».', true);
  if (p.items.some((i) => i.pair) && !mode) return answer('Обери, як платять пари.', true);
  // Deleting first makes a double tap harmless: only one tap finds the row.
  const del = await env.DB.prepare('DELETE FROM kv WHERE k = ? AND v = ?').bind(key, row!.v).run();
  if (!del.meta.changes) return answer();
  await answer();
  await replace(`Додаю ${plural(p.items.length, ['учня', 'учнів', 'учнів'])}…`);
  const ad = await Adder.open(env, t, now);
  const out: string[] = [], skipped: string[] = [];
  let added = 0;
  for (const it of p.items) {
    const names = it.pair && mode !== '1' ? it.pair : [it.name];
    const st = { name: it.name, slots: it.slots, price: it.price ?? 0, dur: it.dur };
    const r = names.length === 2 ? ad.pair(it.pair!, st, mode === 's' ? 'shared' : 'each') : ad.one(st);
    if (r.ok) { added++; out.push(r.msg); }
    // A name already on the list keeps its old short answer.
    else skipped.push(/уже є\./.test(r.msg) ? `<b>${esc(it.name)}</b> уже є в «Учні», пропустив.` : r.msg);
  }
  try { await ad.save(); } catch (e) {
    console.log('import failed', String(e));
    await savePending(env, t.id, p);
    return send(env, t.id, 'Не вдалося зберегти учнів, нікого не додав. Натисни «Так, додати всіх» ще раз.', MENU);
  }
  for (let i = 0; i < out.length; i += 8) await send(env, t.id, out.slice(i, i + 8).join('\n\n'));
  const noPrice = p.items.filter((i) => i.price === undefined).length;
  return send(env, t.id, [
    `Готово: додав ${added} з ${p.items.length}.`,
    skipped.length ? `\nПропустив:\n${skipped.join('\n')}` : '',
    noPrice && added ? `\nЦіну постав пізніше так: <code>Марк ціна 450</code>` : '',
    added ? '\nПерешли кожному учневі його посилання.' : '',
  ].filter(Boolean).join('\n'), MENU);
}
