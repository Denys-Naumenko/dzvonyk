// Demo mode: sample data and a guided walk through both sides. Loaded before the main script; uses its helpers (el, btn, cat, hm, toMin, DAYS, $, load, closeSheet) at call time only.
/* ---------- demo: sample data and a guided walk through both sides, nothing is saved ---------- */
const DEMO = new URLSearchParams(location.search).has('demo');
let demoStep = 0;
const TOUR = [
  ['tutor', 'today', 'Це екран репетитора. Зверху день і привід для усмішки, нижче цифри, найближчий урок із відліком і запити на перенос. Котиків можна тицяти.'],
  ['tutor', 'week', 'Тиждень: кожен день карткою. Тисни на урок, щоб перенести чи скасувати. Тисни на назву дня, якщо тебе не буде: учні самі оберуть новий час.'],
  ['tutor', 'month', 'Місяць: цифра показує кількість уроків, зірочка означає привід дня. Тисни на день, щоб побачити список.'],
  ['tutor', 'students', 'Учні: додати учня формою, записати оплату, взяти посилання, лишити помітку, яку бачиш лише ти.'],
  ['tutor', 'money', 'Гроші: скільки проведено за місяць і хто винен. Боржникам можна нагадати однією кнопкою.'],
  ['student', '', 'А так бачить учень або хтось із батьків: найближчий урок із відліком, «Буду», перенос, історія оплат і поле, щоб написати репетитору.'],
  ['student', '', 'Це все. У справжньому розкладі кнопки працюють по-справжньому. Щоб почати, закрий демо й додай першого учня.'],
];
function demoData(role) {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const wdOf = (d) => d.getDay() || 7, lab = (ts) => { const d = new Date(ts); return DAYS[wdOf(d)] + ' ' + String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + ' ' + hm(d.getHours() * 60 + d.getMinutes()); };
  const people = [['Марк', 450, 4, '7 клас, НМТ', [[1, 960], [3, 960]]], ['Оля', 500, -2, 'мама Ірина', [[2, 1020], [4, 1050]]], ['Соня', 450, 0, '', [[5, 900]]], ['Лев', 400, -1, 'англійська з нуля', [[6, 660], [3, 1080]]]];
  const students = people.map((p, i) => ({ id: i + 1, name: p[0], price: p[1], balance: p[2], note: p[3], slots: p[4].map((x) => ({ day: x[0], time: x[1] })), sched: p[4].map((x) => DAYS[x[0]] + ' ' + hm(x[1])).join(', '), joined: i < 3 ? 1 : 0, link: 'https://t.me/dzvonyk_na_urok_bot?start=demo' }));
  const days = [];
  let lid = 1;
  for (let n = 0; n < 7; n++) {
    const d = new Date(d0.getTime() + n * 86400000), wd = wdOf(d), md = String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const les = students.flatMap((s) => s.slots.filter((x) => x.day === wd).map((x) => ({ ts: d.getTime() + x.time * 60000, t: hm(x.time), name: s.name, kind: 'lesson', id: lid++, confirmed: s.id === 1 })));
    const busy = les.map((l) => l.t), free = [];
    for (let m = 540; m < 1260; m += 60) if (!busy.some((t) => Math.abs(toMin(t) - m) < 60) && d.getTime() + m * 60000 > Date.now()) free.push({ ts: d.getTime() + m * 60000, t: hm(m), name: 'вільно', kind: 'free', id: 0 });
    days.push({ d: DAYS[wd], date: d.getDate() + '.' + String(d.getMonth() + 1).padStart(2, '0'), md, ds: d.getTime(), items: les.filter((l) => l.ts > Date.now() - 3600000).concat(free).sort((a, b) => a.ts - b.ts) });
  }
  const all = days.flatMap((d) => d.items.filter((i) => i.kind === 'lesson'));
  if (role === 'student') {
    const mine = all.filter((l) => l.name === 'Оля').map((l, i) => ({ id: l.id, ts: l.ts, when: lab(l.ts), pending: i === 1 ? { id: 1, to: lab(l.ts + 86400000), mine: true } : null }));
    return { role: 'student', students: [{ id: 2, name: 'Оля', balance: -2, price: 500, sched: students[1].sched, lessons: mine,
      history: [{ text: 'Урок ' + lab(d0.getTime() - 2 * 86400000 + 1020 * 60000), n: -1 }, { text: 'Урок ' + lab(d0.getTime() - 4 * 86400000 + 1050 * 60000), n: -1 }, { text: 'Оплата, 01.' + String(d0.getMonth() + 1).padStart(2, '0'), n: 4 }] }] };
  }
  const asker = all.find((l) => l.name === 'Соня');
  return { role: 'tutor', name: 'Ірина', dur: 60, days, students,
    pending: asker ? [{ id: 1, lesson: asker.id, name: 'Соня', from: lab(asker.ts), to: lab(asker.ts + 2 * 3600000), by: 'student' }] : [],
    recent: [{ id: 1, name: 'Марк', when: lab(d0.getTime() - 86400000 + 960 * 60000) }], money: { month: 'Цей місяць', done: 23, earned: 10450, debt: 1400 },
    settings: { deadline_h: 12, dur: 60, work_start: 540, work_end: 1260, remind_day: 1 }, opts: { deadline_h: [6, 12, 24], dur: [45, 60, 90], work_start: [480, 540, 600, 720, 840], work_end: [1080, 1200, 1260, 1320], remind_day: [1, 0] } };
}
function demoMonth() {
  const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); d.setMonth(d.getMonth() + monthOff);
  const m = d.getMonth(), today = new Date().setHours(0, 0, 0, 0), st = demoData('tutor').students, out = [];
  for (; d.getMonth() === m; d.setDate(d.getDate() + 1)) {
    const wd = d.getDay() || 7;
    out.push({ d: d.getDate(), wd, md: String(m + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), today: d.getTime() === today, past: d.getTime() < today,
      items: st.flatMap((s) => s.slots.filter((x) => x.day === wd).map((x) => ({ t: hm(x.time), name: s.name, st: d.getTime() < today ? 'done' : 'planned' }))) });
  }
  const MN = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
  const y = new Date(new Date().getFullYear(), new Date().getMonth() + monthOff, 1).getFullYear();
  return { title: MN[m] + ' ' + y, days: out };
}
function coach() {
  const old = $('coach'); if (old) old.remove();
  if (!DEMO) return;
  const [, , text] = TOUR[demoStep], last = demoStep === TOUR.length - 1;
  const go = (n) => () => { demoStep = Math.max(0, Math.min(TOUR.length - 1, demoStep + n)); closeSheet(); const s = TOUR[demoStep]; if (s[1]) tab = s[1]; month = null; load(); window.scrollTo({ top: 0 }); };
  const exit = () => { if (init) location.search = ''; else if (W && W.close) W.close(); };
  const c = el('div', 'card ask', null, [cat('kadet', 'bob'), el('div', '', null, [el('span', 'lab', 'Демо · крок ' + (demoStep + 1) + ' з ' + TOUR.length), el('span', '', text),
    el('div', 'btns', null, [demoStep ? btn('Назад', '', go(-1)) : null, last ? btn('Закрити демо', 'main', exit) : btn('Далі', 'main', go(1))])])]);
  c.id = 'coach';
  document.body.appendChild(c);
}
