// Demo mode: sample data and a guided walk through both sides. Loaded before the main script; uses its helpers
// (el, btn, cat, hm, DAYS, $, load, loadMonth, closeSheet, toast, hero, root, nav) at call time only. Nothing is saved, no network.
/* ---------- demo: a busy tutor's week, Telegram mocks and a guided tour ---------- */
const DEMO = new URLSearchParams(location.search).has('demo');
let demoStep = 0, demoInfo = null, demoMini = false, demoScrolled = -1;

// [name, price, balance in lessons, lesson minutes, icon, private note]
const DEMO_PEOPLE = [
  ['Марк', 450, 4, 60, '🚀', '7 клас, НМТ з математики'],
  ['Оля', 500, -2, 60, '🦊', 'мама Ірина, відповідає ввечері'],
  ['Соня', 450, 0, 45, '🌸', ''],
  ['Лев', 400, -1, 45, '🦁', 'англійська з нуля'],
  ['Дмитро', 600, 8, 90, '⚽', '11 клас, НМТ, фізика'],
  ['Аліна', 550, 0, 60, '🎨', 'тато Сергій платить за місяць'],
  ['Тимофій', 350, -3, 45, '🐢', '3 клас, читання, мама Оксана'],
  ['Вероніка', 700, 2, 120, '📚', 'студентка, курсова з економіки'],
  ['Максим', 500, -1, 60, '🎮', ''],
  ['Зоряна', 450, 5, 60, '', 'польська для переїзду'],
  ['Богдан', 600, 0, 90, '🔬', 'олімпіада з хімії'],
  ['Катя', 400, 1, 45, '🐱', '5 клас, хвилюється перед контрольними'],
  ['Назар', 650, -2, 60, '', 'дорослий, англійська для співбесід'],
  ['Ярослава', 500, 3, 60, '🎻', 'лише субота'],
  ['Остап', 550, 0, 90, '🧩', 'інформатика, Python'],
];
// Weekday plans as [student id, start minute], no overlaps for each student's length. The 12-lesson plan goes to the nearest weekday.
const DEMO_PLANS = [
  [[11, 480], [10, 570], [8, 630], [4, 750], [6, 810], [7, 870], [12, 915], [3, 960], [1, 1020], [2, 1080], [9, 1140], [13, 1200]],
  [[13, 480], [6, 540], [8, 600], [12, 735], [3, 780], [7, 840], [4, 900], [1, 960], [2, 1020], [5, 1080], [9, 1170]],
  [[11, 480], [10, 600], [12, 660], [7, 780], [4, 840], [3, 900], [2, 960], [1, 1020], [9, 1095], [13, 1170]],
  [[13, 480], [10, 600], [15, 660], [3, 765], [7, 840], [2, 960], [6, 1035], [5, 1110], [9, 1200]],
  [[10, 540], [11, 660], [7, 840], [12, 900], [6, 960], [3, 1020], [5, 1080], [9, 1185]],
];
const DEMO_SAT = [[14, 600], [3, 660], [8, 720], [4, 840]];
const DEMO_HOURS = { 1: [480, 1260], 2: [480, 1260], 3: [480, 1260], 4: [480, 1260], 5: [480, 1260], 6: [600, 960], 7: null };
const DEMO_ICONS = ['🦊', '🐱', '🐶', '🐼', '🦁', '🐸', '🐢', '🦄', '🐝', '🐙', '🚀', '⚽', '🏀', '🎨', '🎮', '🎧', '🎻', '📚', '🔬', '🧩', '⭐', '🌸', '🍀', '🌈'];

// [role, tab, text, {at: element to scroll to, tg: Telegram mock}]
const TOUR = [
  ['tutor', 'today', 'Привіт! Це твій день: скільки уроків, хто просить перенос і найближчий урок із відліком.'],
  ['tutor', 'week', 'Найщільніший день тижня: 12 уроків з 08:00 до 21:00, різної довжини і без накладок. Тисни на урок, щоб перенести.', { at: () => demoCard('busyHead') }],
  ['tutor', 'week', 'Вихідні мають свої години: субота коротша, неділя вихідна, лише один разовий урок. Години на кожен день задаєш у ⚙.', { at: () => demoCard('weekendHead') }],
  ['tutor', 'month', 'Місяць: цифра означає кількість уроків. Тисни на день, щоб побачити, що проведено, що в плані і де був пропуск.', { at: () => document.querySelector('#root .cal') }],
  ['tutor', 'students', 'Учні: у кожного іконка, ціна, довжина уроку і помітка, яку бачиш лише ти. Тисни на учня, щоб записати оплату.'],
  ['tutor', 'money', 'Гроші: скільки заробив за місяць і хто винен. Боржникам нагадаєш однією кнопкою.', { at: () => demoLab('Не оплачено') }],
  ['tutor', 'stats', 'Статистика: години по тижнях, коли ти найзайнятіша і хто з учнів найвірніший. Кожен росте в рівнях від Кошеняти до Верховного Котяри, і ти теж.'],
  ['tutor', 'today', 'Оля не прийшла і не попередила вчасно, тож урок пішов в оплату. Ось що отримала сім\'я.', { tg: 'noshow' }],
  ['tutor', 'today', 'Так бот нагадує учню: за день із кнопками «Буду» і «Перенести» і ще раз за годину.', { tg: 'student' }],
  ['tutor', 'today', 'А це тобі: запит на перенос із «Так» і «Ні» та ранковий список уроків.', { tg: 'tutor' }],
  ['student', '', 'Тепер очима учня або батьків. Зверху пропозиція переносу, нижче найближчий урок із відліком і кнопкою «Буду».', { at: () => document.querySelector('#root .card.ask') }],
  ['student', '', 'Оплата й історія: скільки уроків оплачено, де був пропуск без попередження і який урок повернули.', { at: () => demoLab('Історія') }],
  ['student', '', 'Учень обирає собі іконку і пише тобі прямо звідси. Це все: закрий демо й додай першого учня.', { at: () => demoLab(/^Твоя іконка/i) || demoLab('Написати репетитору') }],
];

function demoLab(text) { const l = [...document.querySelectorAll('#root .lab')].find((x) => (text instanceof RegExp ? text.test(x.textContent) : x.textContent === text)); return l ? l.closest('.card') || l : null; }
function demoCard(key) {
  if (!demoInfo) return null;
  return [...document.querySelectorAll('#root .dcard')].find((c) => { const s = c.querySelector('.dhead span'); return s && s.textContent === demoInfo[key]; }) || null;
}
const demoTwo = (x) => String(x).padStart(2, '0');
function demoLabel(ts) { const d = new Date(ts); return DAYS[d.getDay() || 7] + ' ' + demoTwo(d.getDate()) + '.' + demoTwo(d.getMonth() + 1) + ' ' + hm(d.getHours() * 60 + d.getMinutes()); }

/* Builds the whole sample world relative to now. */
function demoModel() {
  const now = Date.now(), t0 = new Date(now); t0.setHours(0, 0, 0, 0);
  const dayAt = (n) => new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + n);
  const wdOf = (d) => d.getDay() || 7, two = demoTwo, lab = demoLabel;
  const dm = (d) => two(d.getDate()) + '.' + two(d.getMonth() + 1);
  let busyN = 1; while (wdOf(dayAt(busyN)) > 5) busyN++;
  const busyWd = wdOf(dayAt(busyN)), planOf = { 6: DEMO_SAT, 7: [] };
  planOf[busyWd] = DEMO_PLANS[0];
  [1, 2, 3, 4, 5].filter((w) => w !== busyWd).forEach((w, i) => (planOf[w] = DEMO_PLANS[i + 1]));

  const S = DEMO_PEOPLE.map((p, i) => ({ id: i + 1, name: p[0], price: p[1], balance: p[2], dur: p[3], icon: p[4], note: p[5], joined: i % 6 === 4 ? 0 : i % 4 === 0 ? 2 : 1, link: 'https://t.me/dzvonyk_na_urok_bot?start=demo' }));
  S.forEach((s) => {
    s.slots = [];
    for (let w = 1; w <= 7; w++) planOf[w].forEach(([id, m]) => { if (id === s.id) s.slots.push({ day: w, time: m }); });
    s.sched = s.slots.map((x) => DAYS[x.day] + ' ' + hm(x.time)).join(', ');
  });
  const byId = (id) => S[id - 1];
  let lid = 1;
  const mk = (d, id, m, extra) => { const s = byId(id); return { id: lid++, sid: id, m, ts: d.getTime() + m * 60000, t: hm(m), name: s.name, icon: s.icon, dur: s.dur, extra: !!extra }; };

  const days = [];
  for (let n = 0; n < 7; n++) {
    const d = dayAt(n), wd = wdOf(d), les = planOf[wd].map(([id, m]) => mk(d, id, m));
    if (wd === 7) les.push(mk(d, 5, 720, true)); // Sunday off, one extra lesson before the exam
    days.push({ n, d, wd, hours: DEMO_HOURS[wd], les, res: [] });
  }
  // The tutor is away one busy weekday; the lighter days keep free time for moves.
  const away = [2, 3, 4, 5, 6].filter((n) => days[n].wd <= 5 && n !== busyN);
  const absentN = away.find((n) => planOf[days[n].wd] === DEMO_PLANS[1]) || away.find((n) => planOf[days[n].wd] === DEMO_PLANS[2]) || away[0];
  days[absentN].les.forEach((l) => (l.absent = true));

  const clash = (day, m, dur, skip) => day.les.some((l) => l !== skip && m < l.m + l.dur && l.m < m + dur) || day.res.some((r) => m < r[0] + r[1] && r[0] < m + dur);
  const freeIn = (day, dur, skip, avoid) => {
    if (!day.hours || day.n === absentN) return null;
    for (let m = day.hours[0]; m + dur <= day.hours[1]; m += 15) {
      if (avoid != null && Math.abs(m - avoid) < 60) continue;
      if (day.d.getTime() + m * 60000 < now + 2 * 3600000) continue;
      if (!clash(day, m, dur, skip)) return m;
    }
    return null;
  };
  // Two lessons moved to another time the same day.
  const calm = days.filter((x) => x.n >= 1 && x.n !== busyN && x.n !== absentN && x.wd <= 5);
  [12, 6].forEach((sid, k) => {
    for (const day of calm.slice(k).concat(calm.slice(0, k))) {
      const l = day.les.find((x) => x.sid === sid && !x.moved); if (!l) continue;
      const m = freeIn(day, l.dur, l, l.m); if (m == null) continue;
      Object.assign(l, { m, t: hm(m), ts: day.d.getTime() + m * 60000, moved: true });
      break;
    }
  });
  // Pending move requests: two from students, one from the tutor.
  const pending = [];
  const ask = (sid, by, nth) => {
    const c = days.filter((x) => x.n >= 1 && x.n !== absentN).flatMap((x) => x.les.filter((l) => l.sid === sid && !l.moved && !l.extra).map((l) => ({ l, day: x })))[nth];
    if (!c) return;
    for (const x of days) {
      if (x.n < 1 || x === c.day) continue;
      const m = freeIn(x, c.l.dur); if (m == null) continue;
      const to = x.d.getTime() + m * 60000, p = { id: pending.length + 1, lesson: c.l.id, name: c.l.name, icon: c.l.icon, dur: c.l.dur, from: lab(c.l.ts), to: lab(to), ts: to, by };
      x.res.push([m, c.l.dur, p]);
      if (by === 'student') c.l.asks = true;
      c.l.pend = p; pending.push(p);
      return;
    }
  };
  ask(3, 'student', 0); ask(9, 'student', 0); ask(2, 'tutor', 1);
  days.forEach((x) => {
    x.les.sort((a, b) => a.ts - b.ts);
    if (x.n <= 1) x.les.forEach((l) => { if ([1, 5, 8, 10, 11, 13].includes(l.sid) && !l.absent) l.confirmed = true; });
  });

  // The past, from the same weekly plan: Olia's latest lesson was a no-show, an older one did not happen and was returned.
  const pastOn = (n) => { const d = dayAt(n); return planOf[wdOf(d)].map(([sid, m]) => ({ sid, m, ts: d.getTime() + m * 60000, d, n })); };
  const olPast = [];
  for (let n = -1; n > -35 && olPast.length < 7; n--) pastOn(n).filter((x) => x.sid === 2).forEach((x) => olPast.push(x));
  const noshow = olPast[0], returned = olPast[2];
  const isOla = (x, ref) => x.sid === 2 && x.n === ref.n;
  const recent = [];
  for (let n = -1; n >= -3; n--) pastOn(n).forEach((x) => { if (!isOla(x, noshow) && !isOla(x, returned)) recent.push(x); });
  recent.push(noshow);
  recent.sort((a, b) => b.ts - a.ts);

  // This month in money.
  let done = 0, earned = 0;
  for (let n = -1; dayAt(n).getMonth() === t0.getMonth(); n--) pastOn(n).forEach((x) => { if (!isOla(x, returned)) { done++; earned += byId(x.sid).price; } });
  days[0].les.forEach((l) => { if (!l.absent && l.ts + l.dur * 60000 <= now) { done++; earned += byId(l.sid).price; } });
  const debt = S.reduce((a, s) => a + (s.balance < 0 ? -s.balance * s.price : 0), 0);

  const busy = days[busyN], wend = days.find((x) => x.wd >= 6);
  demoInfo = {
    busyHead: DAYS[busy.wd].toUpperCase() + ' ' + busy.d.getDate() + '.' + two(busy.d.getMonth() + 1),
    weekendHead: DAYS[wend.wd].toUpperCase() + ' ' + wend.d.getDate() + '.' + two(wend.d.getMonth() + 1),
    busy: busy.les.map((l) => ({ t: l.t, name: l.name, asks: !!l.asks, confirmed: [1, 5, 8, 10, 11, 13].includes(l.sid) })), // as that morning's digest would show it
    olaNext: days.flatMap((x) => x.les).find((l) => l.sid === 2 && !l.absent && l.ts > now + 3600000) || null,
    ask: pending.find((p) => p.by === 'student') || null,
    noshow: lab(noshow.ts), deadline: 12,
  };
  return { now, lab, dm, two, dayAt, wdOf, planOf, S, byId, days, absentN, pending, noshow, returned, olPast, recent, done, earned, debt };
}

function demoData(role) {
  const M = demoModel(), { now, lab, dm, S } = M;
  const out = (l) => ({ ts: l.ts, t: l.t, name: l.name, kind: 'lesson', id: l.id, dur: l.dur, icon: l.icon, started: l.ts <= now, confirmed: !!l.confirmed, moved: !!l.moved, extra: !!l.extra, absent: !!l.absent, asks: !!l.asks });
  if (role === 'student') {
    const o = M.byId(2);
    const lessons = M.days.flatMap((x) => x.les).filter((l) => l.sid === 2 && l.ts > now).map((l) => ({ id: l.id, ts: l.ts, when: lab(l.ts), dur: l.dur, confirmed: !!l.confirmed, moved: !!l.moved, extra: !!l.extra, absent: !!l.absent,
      pending: l.pend ? { id: l.pend.id, to: l.pend.to, mine: l.pend.by === 'student' } : null }));
    const P = M.olPast, history = [
      { ts: P[0].ts, kind: 'noshow', text: 'Пропуск без попередження, ' + dm(new Date(P[0].ts)), n: -1 },
      { ts: P[1].ts, kind: 'lesson', text: 'Урок ' + lab(P[1].ts), n: -1 },
      { ts: P[2].ts, kind: 'lesson', text: 'Урок ' + lab(P[2].ts) + ' не відбувся, повернуто', n: 0 },
      { ts: P[3].ts, kind: 'lesson', text: 'Урок ' + lab(P[3].ts), n: -1 },
      { ts: P[3].ts - 86400000, kind: 'pay', text: 'Оплата, ' + dm(new Date(P[3].ts - 86400000)), n: 4 },
      { ts: P[4].ts, kind: 'lesson', text: 'Урок ' + lab(P[4].ts), n: -1 },
      { ts: P[5].ts, kind: 'lesson', text: 'Урок ' + lab(P[5].ts), n: -1 },
    ];
    return { role: 'student', students: [{ id: 2, name: o.name, balance: o.balance, price: o.price, sched: o.sched, icon: o.icon, dur: o.dur, icons: DEMO_ICONS.slice(), lessons, history }] };
  }
  const days = M.days.map((x) => {
    const items = x.les.filter((l) => l.ts + l.dur * 60000 > now).map(out)
      .concat(x.res.map(([m, , p]) => ({ ts: p.ts, t: hm(m), name: p.name + ', чекає «так»', icon: p.icon, dur: p.dur, kind: 'wait', id: p.lesson })));
    if (x.hours && x.n !== M.absentN) for (let m = x.hours[0]; m + 60 <= x.hours[1]; m += 60) {
      const ts = x.d.getTime() + m * 60000;
      if (ts > now && !x.les.some((l) => m < l.m + l.dur && l.m < m + 60) && !x.res.some((r) => m < r[0] + r[1] && r[0] < m + 60)) items.push({ ts, t: hm(m), name: 'вільно', kind: 'free', id: 0 });
    }
    return { d: DAYS[x.wd], date: x.d.getDate() + '.' + M.two(x.d.getMonth() + 1), md: M.two(x.d.getMonth() + 1) + '-' + M.two(x.d.getDate()), ds: x.d.getTime(), items: items.sort((a, b) => a.ts - b.ts) };
  });
  const students = S.map((s) => ({ id: s.id, name: s.name, price: s.price, balance: s.balance, note: s.note, dur: s.dur, icon: s.icon, slots: s.slots, sched: s.sched, joined: s.joined, link: s.link }));
  return { role: 'tutor', name: 'Ірина', dur: 60, days, students,
    pending: M.pending.map((p) => ({ id: p.id, lesson: p.lesson, name: p.name, icon: p.icon, from: p.from, to: p.to, by: p.by })),
    recent: M.recent.map((x, i) => ({ id: 900 + i, name: M.byId(x.sid).name, icon: M.byId(x.sid).icon, dur: M.byId(x.sid).dur, when: lab(x.ts), status: x === M.noshow ? 'noshow' : 'done' })),
    money: { month: 'Цей місяць', done: M.done, earned: M.earned, debt: M.debt },
    settings: { deadline_h: 12, dur: 60, work_start: 480, work_end: 1260, remind_day: 1, hours: Object.assign({}, DEMO_HOURS) },
    opts: { deadline_h: [6, 12, 24], dur: [45, 60, 90], work_start: [480, 540, 600, 720, 840], work_end: [1080, 1200, 1260, 1320], remind_day: [1, 0] } };
}

function demoMonth() {
  const M = demoModel(), off = typeof monthOff === 'number' ? monthOff : 0;
  const first = M.dayAt(0); first.setDate(1); first.setMonth(first.getMonth() + off);
  const m = first.getMonth(), today = M.dayAt(0).getTime(), win = M.dayAt(7).getTime(), out = [];
  const item = (sid, min, st) => { const s = M.byId(sid); return { t: hm(min), name: s.name, icon: s.icon, dur: s.dur, st }; };
  for (const d = new Date(first); d.getMonth() === m; d.setDate(d.getDate() + 1)) {
    const wd = M.wdOf(d), ts = d.getTime();
    let items;
    if (ts >= today && ts < win) {
      const day = M.days.find((x) => x.d.getTime() === ts);
      items = day.les.map((l) => ({ t: l.t, name: l.name, icon: l.icon, dur: l.dur, st: l.absent ? 'absent' : l.ts + l.dur * 60000 <= M.now ? 'done' : 'planned' }));
    } else if (ts < today) {
      items = M.planOf[wd].filter(([sid]) => !(sid === 2 && ts === M.returned.d.getTime())).map(([sid, min]) => item(sid, min, sid === 2 && ts === M.noshow.d.getTime() ? 'noshow' : 'done'));
    } else items = M.planOf[wd].map(([sid, min]) => item(sid, min, 'plan'));
    out.push({ d: d.getDate(), wd, md: M.two(m + 1) + '-' + M.two(d.getDate()), today: ts === today, past: ts < today, items });
  }
  const MN = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
  return { title: MN[m] + ' ' + first.getFullYear(), days: out };
}

/* ---------- statistics ---------- */
// Copy of RANKS in src/stats.ts for the offline demo; test/stats.test.ts keeps them equal.
const DEMO_RANKS = [
  ['Кошеня', '🍼', 0, 0],
  ['Мурчик-початківець', '🐾', 5, 10],
  ['Клубочок знань', '🧶', 12, 50],
  ['Вусатий хорошист', '🎒', 25, 150],
  ['Кіт-відмінник', '📐', 45, 400],
  ['Магістр Мяу', '🎓', 75, 800],
  ['Професор Мурчало', '🧪', 120, 1500],
  ['Верховний Котяра', '👑', 200, 3000],
];
// Days since each student's first lesson, by id: a few old-timers, a few newcomers.
const DEMO_SINCE = [420, 300, 260, 35, 200, 90, 15, 400, 150, 25, 75, 560, 8, 120, 45];
function demoLevel(n, kind) {
  let i = 0;
  while (i + 1 < DEMO_RANKS.length && n >= DEMO_RANKS[i + 1][kind]) i++;
  const from = DEMO_RANKS[i][kind], nx = DEMO_RANKS[i + 1], to = nx ? nx[kind] : null;
  return { i, name: DEMO_RANKS[i][0], emoji: DEMO_RANKS[i][1], n, from, to, next: nx ? nx[0] : null, pct: to === null ? 1 : Math.max(0, Math.min(1, (n - from) / (to - from))) };
}
function demoStats(role) {
  const M = demoModel(), now = M.now, day = 86400000;
  const perWeek = (sid) => [1, 2, 3, 4, 5, 6, 7].reduce((a, w) => a + M.planOf[w].filter(([id]) => id === sid).length, 0);
  if (role === 'student') {
    const o = M.byId(2), first = now - DEMO_SINCE[1] * day, done = Math.round((DEMO_SINCE[1] / 7) * perWeek(2) * 0.93), noshow = 4;
    const months = [];
    const pm = Math.round(perWeek(2) * 4.3), today = new Date(now);
    for (let k = 5; k >= 0; k--) { const d = new Date(today.getFullYear(), today.getMonth() - k, 1); months.push({ m: d.getMonth() + 1, n: k ? pm - ((k * 5) % 3) : Math.round((pm * today.getDate()) / 31) }); }
    months[1].n = Math.round(pm / 2); // a sick month
    return { role: 'student', now, ranks: DEMO_RANKS, students: [{ id: 2, name: o.name, icon: o.icon, tutor: 'Ірина', level: demoLevel(done, 2), done, noshow, streak: { now: 0, best: 23 }, first, days: DEMO_SINCE[1], months }] };
  }
  const ws0 = M.dayAt(1 - (M.wdOf(M.dayAt(0)))), weeks = [], heat = Array.from({ length: 7 }, () => new Array(24).fill(0));
  for (let k = 7; k >= 0; k--) {
    let held = 0, planned = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(ws0.getFullYear(), ws0.getMonth(), ws0.getDate() - 7 * k + i), n = Math.round((d - M.dayAt(0)) / day), wd = M.wdOf(d);
      M.planOf[wd].forEach(([sid, m]) => {
        const dur = M.byId(sid).dur, ts = d.getTime() + m * 60000;
        if (k === 3 && wd === 3) return; // a day off three weeks ago
        if (ts + dur * 60000 <= now) { if ((k === 1 && sid % 4 === 0) || (k && (sid * 3 + k * wd) % 7 < 2)) return; held += dur; heat[wd - 1][Math.floor(m / 60)]++; } // a lighter week: some cancelled
        else if (n !== M.absentN) planned += dur;
      });
    }
    const w0 = new Date(ws0.getFullYear(), ws0.getMonth(), ws0.getDate() - 7 * k);
    weeks.push({ label: demoTwo(w0.getDate()) + '.' + demoTwo(w0.getMonth() + 1), held: Math.round(held / 6) / 10, planned: k ? 0 : Math.round(planned / 6) / 10, now: !k });
  }
  const students = M.S.map((s) => {
    const days = DEMO_SINCE[s.id - 1], all = Math.max(1, Math.round((days / 7) * perWeek(s.id) * 0.95)), noshow = s.id === 2 ? 4 : (s.id * 5) % 7 === 0 ? 3 : s.id % 3 === 0 ? 1 : 0, done = all - noshow;
    return { id: s.id, name: s.name, icon: s.icon, first: now - days * day, days, tag: days >= 180 ? 'old' : days < 30 ? 'new' : '', done, noshow, att: Math.round((100 * done) / all), level: demoLevel(done, 2), min: all * s.dur };
  }).sort((a, b) => b.done - a.done || a.first - b.first);
  const hours = Math.round(students.reduce((a, s) => a + s.min, 0) / 6) / 10; // students who already finished are not in the list
  students.forEach((s) => delete s.min);
  const cur = weeks[weeks.length - 1];
  return { role: 'tutor', now, ranks: DEMO_RANKS, level: demoLevel(hours, 3), hours, lessons: students.reduce((a, s) => a + s.done + s.noshow, 0), week: { held: cur.held, planned: cur.planned }, weeks, heat, students };
}

/* ---------- Telegram mocks ---------- */
function demoStyle() {
  if ($('demoCss')) return;
  const s = el('style');
  s.id = 'demoCss';
  s.textContent = `
#coach{padding:8px 10px;gap:8px;align-items:flex-start}
#coach .cat{width:40px}
#coach .ctop{display:flex;justify-content:space-between;align-items:center;gap:6px}
#coach .ctext{font-size:14px;line-height:1.35}
#coach .btn{padding:7px 10px}
#coach .cmin{flex:none;width:30px;height:26px;padding:0;border:2px solid var(--ink);border-radius:8px;background:var(--card);font-weight:900;line-height:1}
#coach.min{padding:6px 8px}#coach.min .cat,#coach.min .ctext{display:none}#coach.min>div{gap:6px}
body.nonav #coach{bottom:12px}
body:has(#sheet.on) #coach{display:none}
.tgph{border:2.5px solid var(--ink);border-radius:24px;box-shadow:var(--hard);overflow:hidden;background:#e4ebf7}
.tgbar{display:flex;align-items:center;gap:10px;background:var(--ink);color:var(--paper);padding:10px 14px}
.tgbar .av{width:38px;height:38px;flex:none;border-radius:50%;background:var(--bell);border:2px solid var(--paper);overflow:hidden}
.tgbar .av img{width:100%;height:100%;object-fit:cover}
.tgbar b{display:block;font-family:"Unbounded",sans-serif;font-size:14px;font-weight:600}
.tgbar small{font-size:12px;opacity:.75}
.tgchat{padding:10px 10px 14px;display:flex;flex-direction:column;gap:6px;background-image:linear-gradient(var(--grid) 1px,transparent 1px),linear-gradient(90deg,var(--grid) 1px,transparent 1px);background-size:24px 24px}
.tgsys{align-self:center;background:var(--ink);color:var(--paper);font-size:12px;font-weight:700;border-radius:99px;padding:2px 10px;margin:8px 0 2px;text-align:center}
.tgmsg{align-self:flex-start;width:86%;max-width:340px;display:flex;flex-direction:column;gap:4px;animation:rise .4s cubic-bezier(.2,.9,.3,1.2) both}
.tgbub{background:var(--card);border:2px solid var(--ink);border-radius:16px 16px 16px 4px;overflow:hidden;font-size:15px;line-height:1.4}
.tgbub img{display:block;width:100%;height:150px;object-fit:contain;background:var(--mint);border-bottom:2px solid var(--ink)}
.tgbub p{margin:0;padding:8px 10px 0;white-space:pre-line;overflow-wrap:anywhere}
.tgbub time{display:block;text-align:right;font-size:11px;color:var(--soft);padding:0 10px 5px}
.tgkb{display:flex;gap:4px}
.tgkb button{flex:1;border:2px solid var(--ink);border-radius:10px;background:var(--card);font-weight:700;font-size:14px;padding:7px 4px}
.tgkb button:active{background:var(--bell)}
`;
  document.head.appendChild(s);
}
function tgMsg(parts, time, opts) {
  const o = opts || {}, p = el('p');
  parts.forEach((x) => p.appendChild(typeof x === 'string' ? document.createTextNode(x) : el('b', '', x[0])));
  let pic = null;
  if (o.cat) { pic = el('img'); pic.src = '/cats/' + o.cat + '.png'; pic.alt = ''; }
  const kb = o.keys ? el('div', 'tgkb', null, o.keys.map(([t, msg]) => { const b = el('button', '', t); b.type = 'button'; b.onclick = () => toast(msg); return b; })) : null;
  return el('div', 'tgmsg', null, [el('div', 'tgbub', null, [pic, p, el('time', '', time)]), kb]);
}
function tgPhone(who, kids) {
  const img = el('img'); img.src = '/cats/kadet.png'; img.alt = '';
  return el('div', 'tgph', null, [el('div', 'tgbar', null, [el('div', 'av', null, [img]), el('div', '', null, [el('b', '', 'Дзвоник'), el('small', '', 'бот · ' + who)])]), el('div', 'tgchat', null, kids)]);
}
function tgScreen(key) {
  if (!demoInfo) demoModel();
  const I = demoInfo, sys = (t) => el('div', 'tgsys', t);
  const clock = (ts) => { const d = new Date(ts); return hm(d.getHours() * 60 + d.getMinutes()); };
  let title, sub, phone, after;
  if (key === 'noshow') {
    title = 'Пропуск'; sub = 'Ніхто не попередив вчасно.';
    phone = tgPhone('чат сім\'ї Олі', [sys('Після уроку'),
      tgMsg([['Оля'], ': урок ' + I.noshow + ' зараховано. Ніхто не попередив хоча б за ' + I.deadline + ' год, тому він іде в оплату, як домовлялись із репетитором.'], '21:05'),
      tgMsg(['Наступного разу натисни «Перенести» в нагадуванні або напиши заздалегідь, і урок не згорить.'], '21:05')]);
    after = 'Скільки годин до уроку можна попередити, задаєш ти в ⚙. Якщо урок не відбувся з твоєї вини, на екрані «Сьогодні» є кнопка «Урок не відбувся»: він повернеться на рахунок учня.';
  } else if (key === 'student') {
    const l = I.olaNext, ts = l ? l.ts : Date.now() + 86400000, when = demoLabel(ts);
    title = 'Нагадування'; sub = 'Учень і батьки отримують однакові.';
    phone = tgPhone('чат Олі', [sys('За день до уроку'),
      tgMsg([['Оля'], ': нагадую про урок ' + when + '. Білий стежить. Будеш?'], clock(ts - 86400000), { cat: 'bilyi', keys: [['Буду', 'Репетитор побачить ✓ біля уроку.'], ['Перенести', 'Відкриються вільні години репетитора.']] }),
      sys('За годину'),
      tgMsg([['Оля'], ': через годину урок, ' + when + '.'], clock(ts - 3600000))]);
    after = 'Нагадування за день можна вимкнути в ⚙, тоді лишиться тільки за годину.';
  } else {
    const p = I.ask, lines = I.busy.map((x) => x.t + ' ' + x.name + (x.asks ? ', просить перенести' : '') + (x.confirmed ? ' ✓' : '')).join('\n');
    title = 'Тобі в чат'; sub = 'Усе важливе приходить само.';
    phone = tgPhone('твій чат', [sys('Учень просить перенос'),
      tgMsg(p ? [[p.name], ' хоче перенести урок із ' + p.from + ' на ', [p.to], '. Киця чекає на твою відповідь.'] : ['Запитів на перенос нема.'], '18:20', { cat: 'kytsia', keys: [['Так', 'Урок переїде, учень отримає підтвердження.'], ['Ні', 'Урок лишиться на місці, учень дізнається.']] }),
      sys('Щоранку о 08:00'),
      tgMsg([['Сьогодні уроків: ' + I.busy.length], '\n' + lines], '08:00')]);
    after = 'Галочка ✓ означає, що учень уже натиснув «Буду».';
  }
  return [hero(title, sub, 'kadet', 'bob'), phone, el('p', 'soft', after)];
}

/* ---------- coach ---------- */
function coach() {
  const old = $('coach'); if (old) old.remove();
  if (!DEMO) return;
  demoStyle();
  const step = TOUR[demoStep], opt = step[3] || {}, last = demoStep === TOUR.length - 1;
  if (opt.tg) queueMicrotask(() => { root.replaceChildren(...tgScreen(opt.tg)); nav.classList.remove('on'); });
  document.body.classList.toggle('nonav', step[0] !== 'tutor' || !!opt.tg);
  const go = (n) => () => {
    demoStep = Math.max(0, Math.min(TOUR.length - 1, demoStep + n));
    closeSheet();
    const s = TOUR[demoStep];
    if (s[1]) tab = s[1];
    month = null; monthOff = 0;
    load().then(() => { if (tab === 'month' && TOUR[demoStep][0] === 'tutor' && !month) loadMonth(); });
  };
  const exit = () => { if (init || !(W && W.close)) location.search = ''; else W.close(); };
  const mini = el('button', 'cmin', demoMini ? '▴' : '▾');
  mini.type = 'button'; mini.setAttribute('aria-label', 'Згорнути або розгорнути підказку');
  const c = el('div', 'card ask' + (demoMini ? ' min' : ''), null, [cat('kadet', 'bob'), el('div', '', null, [
    el('div', 'ctop', null, [el('span', 'lab', 'Демо · ' + (demoStep + 1) + ' з ' + TOUR.length), mini]),
    el('span', 'ctext', step[2]),
    el('div', 'btns', null, [demoStep ? btn('Назад', '', go(-1)) : null, last ? btn('Закрити демо', 'main', exit) : btn('Далі', 'main', go(1))])])]);
  mini.onclick = () => { demoMini = !demoMini; c.classList.toggle('min', demoMini); mini.textContent = demoMini ? '▴' : '▾'; };
  c.id = 'coach';
  document.body.appendChild(c);
  if (demoScrolled !== demoStep) requestAnimationFrame(() => {
    const a = opt.at ? opt.at() : null;
    if (opt.at && !a) return; // not rendered yet: the month arrives a moment later
    demoScrolled = demoStep;
    let y = 0; for (let e = a; e; e = e.offsetParent) y += e.offsetTop; // layout position, unaffected by the entry animations
    window.scrollTo({ top: a ? Math.max(0, y - 12) : 0, behavior: a ? 'smooth' : 'auto' });
  });
}
