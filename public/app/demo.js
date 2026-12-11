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
  ['Іванка', 450, 2, 60, '🦄', 'однокласниця Марка, теж НМТ'],
  ['Мирося', 350, 0, 45, '🐝', 'сестра Тимофія'],
];
// Pairs: [first member, second member, how they pay]. The second member shares the first one's slots; with one account the money lives on the smaller id.
const DEMO_PAIRS = [[1, 16, 'each'], [7, 17, 'shared']];
const DEMO_MATE = Object.fromEntries(DEMO_PAIRS.flatMap(([a, b]) => [[a, b], [b, a]]));
const DEMO_LEAD = Object.fromEntries(DEMO_PAIRS.map(([a, b]) => [b, a]));
const DEMO_MODE = Object.fromEntries(DEMO_PAIRS.flatMap(([a, b, m]) => [[a, m], [b, m]]));
const DEMO_OK = [1, 5, 8, 10, 11, 13, 16]; // pressed «Буду» for today and tomorrow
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

// [role, tab, text, {at: element to scroll to, pad: room above it in px, tg: Telegram mock}]
const TOUR = [
  ['tutor', 'today', 'Привіт! Це твій день: скільки уроків, хто просить перенос і найближчий урок із відліком.'],
  ['tutor', 'week', 'Найщільніший день тижня: 12 уроків з 08:00 до 21:00, різної довжини і без накладок. Тисни на урок, щоб перенести.', { at: () => demoCard('busyHead') }],
  ['tutor', 'week', 'Вихідні мають свої години: субота коротша, неділя вихідна, лише один разовий урок. Години на кожен день задаєш у ⚙.', { at: () => demoCard('weekendHead') }],
  ['tutor', 'week', 'Пари: двоє учнів на одному уроці, один рядок з двома іменами. Марк та Іванка платять кожен за себе, у Тимофія й Миросі один рахунок. Мирося не зможе: тисни на урок і обери «Провести з одним» чи «Перенести обох».', { at: () => document.querySelector('#root .les.cant') || document.querySelector('#root .les.pair'), pad: 150 }],
  ['tutor', 'week', 'Так це виглядає в чаті: нагадування каже, з ким урок. Учень у парі сам не переносить, а тисне «Не зможу», і тобі приходять дві кнопки.', { tg: 'pair' }],
  ['tutor', 'week', 'Урок скасували, і час звільнився. Тисни на вільний час унизу дня: надішлеш вікно всім підключеним або лише обраним. Рядок 📣 означає, що вікно вже чекає.', { at: () => document.querySelector('#root .les.offer'), pad: 150 }],
  ['tutor', 'week', 'Хто перший натисне «Беру додатковий» чи «Перенести мій урок сюди», того й вікно. Решта бачить «вже зайнято», а ти підтверджуєш одним натиском.', { tg: 'window' }],
  ['tutor', 'month', 'Місяць: цифра означає кількість уроків. Тисни на день, щоб побачити, що проведено, що в плані і де був пропуск.', { at: () => document.querySelector('#root .cal') }],
  ['tutor', 'students', 'Учні: у кожного іконка, ціна, довжина уроку і помітка, яку бачиш лише ти. 👥 означає пару, 🎂 день народження сьогодні. Тисни на учня, щоб записати оплату.', { at: () => [...document.querySelectorAll('#root .row b')].find((b) => b.textContent.startsWith('🎂'))?.closest('.row') || null }],
  ['tutor', 'money', 'Гроші: скільки заробив за місяць і хто винен. Боржникам нагадаєш однією кнопкою.', { at: () => demoLab('Не оплачено') }],
  ['tutor', 'stats', 'Статистика: години по тижнях, коли ти найзайнятіша і хто з учнів найвірніший. Кожен росте в рівнях від Кошеняти до Верховного Котяри, і ти теж.'],
  ['tutor', 'today', 'Оля не прийшла і не попередила вчасно, тож урок пішов в оплату. Ось що отримала сім\'я.', { tg: 'noshow' }],
  ['tutor', 'today', 'Так бот нагадує учню: за день із кнопками «Буду» і «Перенести» і ще раз за годину.', { tg: 'student' }],
  ['tutor', 'today', 'А це тобі: запит на перенос із «Так» і «Ні» та ранковий список уроків.', { tg: 'tutor' }],
  ['tutor', 'today', 'Дні народження учнів бачиш лише ти. Зранку бот нагадає, у кого свято сьогодні і в кого завтра, а в застосунку біля імені стоїть 🎂.', { tg: 'bday' }],
  ['student', '', 'Тепер очима учня або батьків. Зверху пропозиція переносу, нижче найближчий урок із відліком і кнопкою «Буду».', { at: () => document.querySelector('#root .card.ask') }],
  ['student', '', 'Оплата й історія: скільки уроків оплачено, де був пропуск без попередження і який урок повернули.', { at: () => demoLab('Історія') }],
  ['student', '', 'Учень обирає собі іконку і пише тобі прямо звідси. Це все: закрий демо й додай першого учня.', { at: () => demoLab(/^Твоя іконка/i) || demoLab(/^Написати /) }],
];

// The demo tutor is Ірина, so the family screens and chat mocks say «репетиторка». tnOf() and gf() live in index.html.
const DEMO_FORM = 'f';
const DN = () => tnOf(DEMO_FORM);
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
    const src = DEMO_LEAD[s.id] || s.id; // the second member of a pair has the first one's slots
    for (let w = 1; w <= 7; w++) planOf[w].forEach(([id, m]) => { if (id === src) s.slots.push({ day: w, time: m }); });
    s.sched = s.slots.map((x) => DAYS[x.day] + ' ' + hm(x.time)).join(', ');
  });
  const byId = (id) => S[id - 1];
  // "Марк і Іванка" for a pair (smaller id first, as the server orders them), the name otherwise.
  const nameOf = (sid) => (DEMO_MATE[sid] ? [sid, DEMO_MATE[sid]].sort((a, b) => a - b).map((x) => byId(x).name).join(' і ') : byId(sid).name);
  let lid = 1;
  // A pair lesson is one lesson of the first member with `mate`: the second member's own row (id, «Буду», «не зможу»).
  const mk = (d, id, m, extra) => {
    const s = byId(id), l = { id: lid++, sid: id, m, ts: d.getTime() + m * 60000, t: hm(m), name: s.name, icon: s.icon, dur: s.dur, extra: !!extra };
    if (DEMO_MATE[id] && !extra) l.mate = { id: lid++, sid: DEMO_MATE[id], confirmed: false, cant: false };
    return l;
  };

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
    if (x.n <= 1) x.les.forEach((l) => {
      if (DEMO_OK.includes(l.sid) && !l.absent) l.confirmed = true;
      if (l.mate && DEMO_OK.includes(l.mate.sid) && !l.absent) l.mate.confirmed = true;
    });
  });
  // Myrosia cannot come to the next pair lesson with Tymofii; the tutor has not decided yet.
  const cantC = days.filter((x) => x.n >= 1 && x.n !== absentN).flatMap((x) => x.les.filter((l) => l.mate && l.mate.sid === 17 && !l.moved).map((l) => ({ l, day: x })))[0] || null;
  if (cantC) cantC.l.mate.cant = true;
  // A cancelled lesson on a calm day left a free window; the tutor offered it and is waiting for someone to take it.
  let offer = null;
  for (const day of days.filter((x) => x.n >= 1 && x.n !== busyN && x.n !== absentN && x.wd <= 5)) {
    const c = day.les.filter((l) => !l.moved && !l.pend && !l.mate && !l.extra && l.dur >= 60 && ![2, 10, 13].includes(l.sid)).sort((a, b) => b.dur - a.dur || a.m - b.m)[0];
    if (!c) continue;
    day.les.splice(day.les.indexOf(c), 1);
    const next = Math.min(day.hours[1], ...day.les.filter((l) => l.m > c.m).map((l) => l.m), ...day.res.filter((r) => r[0] > c.m).map((r) => r[0]));
    offer = { id: 1, ts: c.ts, m: c.m, t: c.t, gap: next - c.m, n: day.n, who: c.name, sid: c.sid };
    break;
  }
  // Birthdays: today for someone with a lesson today, tomorrow for someone with a lesson tomorrow (others if those days are empty).
  const firstOf = (day, not) => { const ls = day.les.filter((l) => !l.absent && l.sid !== 2 && l.sid !== not); return (ls.find((l) => l.ts + l.dur * 60000 > now) || ls[0] || {}).sid; };
  const bdToday = firstOf(days[0]) || 12, bdTomorrow = firstOf(days[1], bdToday) || (bdToday === 10 ? 14 : 10);
  const bdays = {};
  bdays[bdToday] = { m: t0.getMonth() + 1, d: t0.getDate() };
  bdays[bdTomorrow] = { m: dayAt(1).getMonth() + 1, d: dayAt(1).getDate() };
  S.forEach((s) => { const b = bdays[s.id]; s.bday = b ? two(b.d) + '.' + two(b.m) + (b.y ? '.' + b.y : '') : ''; });
  const isBd = (sid, d) => { const b = bdays[sid]; return !!b && b.m === d.getMonth() + 1 && b.d === d.getDate(); };
  const cakeOf = (l, d) => isBd(l.sid, d) || (!!l.mate && isBd(l.mate.sid, d));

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
  // A pair lesson is one lesson; a pair where each pays brings both prices, one account brings one.
  const priceOf = (sid) => byId(sid).price + (DEMO_MATE[sid] && DEMO_MODE[sid] === 'each' ? byId(DEMO_MATE[sid]).price : 0);
  let done = 0, earned = 0;
  for (let n = -1; dayAt(n).getMonth() === t0.getMonth(); n--) pastOn(n).forEach((x) => { if (!isOla(x, returned)) { done++; earned += priceOf(x.sid); } });
  days[0].les.forEach((l) => { if (!l.absent && l.ts + l.dur * 60000 <= now) { done++; earned += l.mate ? priceOf(l.sid) : byId(l.sid).price; } });
  const debt = S.reduce((a, s) => a + (s.balance < 0 ? -s.balance * s.price : 0), 0);

  const busy = days[busyN], wend = days.find((x) => x.wd >= 6);
  demoInfo = {
    busyHead: DAYS[busy.wd].toUpperCase() + ' ' + busy.d.getDate() + '.' + two(busy.d.getMonth() + 1),
    weekendHead: DAYS[wend.wd].toUpperCase() + ' ' + wend.d.getDate() + '.' + two(wend.d.getMonth() + 1),
    busy: busy.les.map((l) => ({ t: l.t, name: l.mate ? nameOf(l.sid) : l.name, asks: !!l.asks, confirmed: DEMO_OK.includes(l.sid) && (!l.mate || DEMO_OK.includes(l.mate.sid)) })), // as that morning's digest would show it
    olaNext: days.flatMap((x) => x.les).find((l) => l.sid === 2 && !l.absent && l.ts > now + 3600000) || null,
    ask: pending.find((p) => p.by === 'student') || null,
    noshow: lab(noshow.ts), deadline: 12,
    cant: cantC ? { ts: cantC.l.ts, lead: byId(7).name, mate: byId(17).name } : null,
    offer: offer ? { ts: offer.ts, gap: offer.gap, who: offer.who } : null,
    bdToday: byId(bdToday).name, bdTomorrow: byId(bdTomorrow).name, bdTodayText: byId(bdToday).bday,
    // This morning's digest: every lesson of today, in the server's words.
    today: days[0].les.filter((l) => !l.absent).map((l) => hm(l.m) + ' ' + (l.mate ? [l.sid, l.mate.sid].sort((a, b) => a - b).map((x) => (byId(x).icon ? byId(x).icon + ' ' : '') + byId(x).name).join(' і ') : (l.icon ? l.icon + ' ' : '') + l.name)
      + (l.dur !== 60 ? ', ' + l.dur + ' хв' : '') + (l.mate && l.mate.cant ? ' (' + byId(l.mate.sid).name + ' не зможе)' : '') + (l.asks ? ', просить перенести' : '') + (l.confirmed && (!l.mate || l.mate.confirmed) ? ' ✓' : '')),
    asksN: pending.filter((p) => p.by === 'student').length, mineN: pending.filter((p) => p.by === 'tutor').length,
  };
  return { now, lab, dm, two, dayAt, wdOf, planOf, S, byId, nameOf, days, absentN, pending, noshow, returned, olPast, recent, done, earned, debt, offer, isBd, cakeOf };
}

function demoData(role) {
  const M = demoModel(), { now, lab, dm, S } = M;
  const member = (id, sid, confirmed, cant, d) => { const s = M.byId(sid); return { id, sid, name: s.name, icon: s.icon, confirmed: !!confirmed, cant: !!cant, cake: M.isBd(sid, d) }; };
  // A pair lesson is one item with both members, as tutorState sends it; its id acts on the whole pair.
  const out = (l, d) => Object.assign({ ts: l.ts, t: l.t, name: l.mate ? M.nameOf(l.sid) : l.name, kind: 'lesson', id: l.id, dur: l.dur, icon: l.mate ? '' : l.icon, started: l.ts <= now, confirmed: !!l.confirmed, moved: !!l.moved, extra: !!l.extra, absent: !!l.absent, asks: !!l.asks, cake: M.cakeOf(l, d) },
    l.mate ? { mode: DEMO_MODE[l.sid], members: [member(l.id, l.sid, l.confirmed, false, d), member(l.mate.id, l.mate.sid, l.mate.confirmed, l.mate.cant, d)].sort((a, b) => a.sid - b.sid) } : {});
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
    return { role: 'student', students: [{ tn: DN(), id: 2, name: o.name, balance: o.balance, price: o.price, sched: o.sched, icon: o.icon, dur: o.dur, icons: DEMO_ICONS.slice(), lessons, history }] };
  }
  const days = M.days.map((x) => {
    const items = x.les.filter((l) => l.ts + l.dur * 60000 > now).map((l) => out(l, x.d))
      .concat(x.res.map(([m, , p]) => ({ ts: p.ts, t: hm(m), name: p.name + ', чекає «так»', icon: p.icon, dur: p.dur, kind: 'wait', id: p.lesson })));
    if (x.hours && x.n !== M.absentN) for (let m = x.hours[0]; m + 60 <= x.hours[1]; m += 60) {
      const ts = x.d.getTime() + m * 60000;
      if (ts > now && !x.les.some((l) => m < l.m + l.dur && l.m < m + 60) && !x.res.some((r) => m < r[0] + r[1] && r[0] < m + 60)) items.push({ ts, t: hm(m), name: 'вільно', kind: 'free', id: 0 });
    }
    const o = M.offer && M.offer.n === x.n ? [{ id: M.offer.id, ts: M.offer.ts, t: M.offer.t, status: 'open', kind: null, name: '', gap: M.offer.gap }] : [];
    return { d: DAYS[x.wd], date: x.d.getDate() + '.' + M.two(x.d.getMonth() + 1), md: M.two(x.d.getMonth() + 1) + '-' + M.two(x.d.getDate()), ds: x.d.getTime(), off: !x.hours, items: items.sort((a, b) => a.ts - b.ts), offers: o };
  });
  const today = M.dayAt(0);
  const students = S.map((s) => {
    const mate = DEMO_MATE[s.id] ? M.byId(DEMO_MATE[s.id]) : null, mode = DEMO_MODE[s.id];
    return { id: s.id, name: s.name, price: s.price, balance: s.balance, note: s.note, dur: s.dur, icon: s.icon, slots: s.slots, sched: s.sched, joined: s.joined, link: s.link,
      pair: mate ? { id: mate.id, name: mate.name, mode } : null, account: mate && mode === 'shared' ? Math.min(s.id, mate.id) : s.id, bday: s.bday, cake: M.isBd(s.id, today) };
  });
  return { role: 'tutor', name: 'Ірина', dur: 60, days, students,
    pending: M.pending.map((p) => ({ id: p.id, lesson: p.lesson, name: p.name, icon: p.icon, from: p.from, to: p.to, by: p.by })),
    recent: M.recent.map((x, i) => ({ id: 900 + i, name: M.byId(x.sid).name, icon: M.byId(x.sid).icon, dur: M.byId(x.sid).dur, when: lab(x.ts), status: x === M.noshow ? 'noshow' : 'done' })),
    money: { month: 'Цей місяць', done: M.done, earned: M.earned, debt: M.debt },
    settings: { deadline_h: 12, dur: 60, work_start: 480, work_end: 1260, remind_day: 1, hours: Object.assign({}, DEMO_HOURS), form: DEMO_FORM },
    opts: { deadline_h: [6, 12, 24], dur: [45, 60, 90], work_start: [480, 540, 600, 720, 840], work_end: [1080, 1200, 1260, 1320], remind_day: [1, 0] } };
}

function demoMonth() {
  const M = demoModel(), off = typeof monthOff === 'number' ? monthOff : 0;
  const first = M.dayAt(0); first.setDate(1); first.setMonth(first.getMonth() + off);
  const m = first.getMonth(), today = M.dayAt(0).getTime(), win = M.dayAt(7).getTime(), out = [];
  // Both members of a pair lesson are one item "Марк і Іванка" without an icon, as monthState joins them.
  const item = (sid, min, st) => { const s = M.byId(sid); return { t: hm(min), name: M.nameOf(sid), icon: DEMO_MATE[sid] ? '' : s.icon, dur: s.dur, st }; };
  for (const d = new Date(first); d.getMonth() === m; d.setDate(d.getDate() + 1)) {
    const wd = M.wdOf(d), ts = d.getTime();
    let items;
    if (ts >= today && ts < win) {
      const day = M.days.find((x) => x.d.getTime() === ts);
      items = day.les.map((l) => ({ t: l.t, name: l.mate ? M.nameOf(l.sid) : l.name, icon: l.mate ? '' : l.icon, dur: l.dur, st: l.absent ? 'absent' : l.ts + l.dur * 60000 <= M.now ? 'done' : 'planned' }));
    } else if (ts < today) {
      items = M.planOf[wd].filter(([sid]) => !(sid === 2 && ts === M.returned.d.getTime())).map(([sid, min]) => item(sid, min, sid === 2 && ts === M.noshow.d.getTime() ? 'noshow' : 'done'));
    } else items = M.planOf[wd].map(([sid, min]) => item(sid, min, 'plan'));
    out.push({ d: d.getDate(), wd, md: M.two(m + 1) + '-' + M.two(d.getDate()), today: ts === today, past: ts < today, items });
  }
  const MN = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
  return { title: MN[m] + ' ' + first.getFullYear(), days: out };
}

/* The free window under a tap, like the server's «gap»: minutes until the next lesson or the end of the day, and who fits. */
function demoGap(ts) {
  const M = demoModel(), day = M.days.find((x) => ts >= x.d.getTime() && ts < x.d.getTime() + 86400000);
  const no = { ok: true, gap: 0, when: '', ids: [] };
  if (!day || !day.hours || ts <= M.now) return no;
  const m = Math.round((ts - day.d.getTime()) / 60000);
  if (m < day.hours[0] || m >= day.hours[1]) return no;
  const busy = day.les.map((l) => [l.m, l.dur]).concat(day.res.map((r) => [r[0], r[1]]));
  if (busy.some(([a, d]) => a <= m && m < a + d)) return no;
  const gap = Math.min(day.hours[1], ...busy.filter(([a]) => a > m).map(([a]) => a)) - m;
  return { ok: true, gap, when: DAYS[day.wd] + ' ' + M.dm(day.d) + ' о ' + hm(m), ids: M.S.filter((s) => s.joined && s.dur <= gap).map((s) => s.id) };
}
// The page's api() answers every action of the demo with one generic line; the window sheet also needs «gap». Wrapped once, demo only.
function demoHook() {
  if (!DEMO || demoHook.done || typeof window.api !== 'function') return;
  demoHook.done = true;
  const base = window.api;
  window.api = (path, body) => (body && body.a === 'gap' ? Promise.resolve(demoGap(+body.ts)) : base(path, body));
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
const DEMO_SINCE = [420, 300, 260, 35, 200, 90, 15, 400, 150, 25, 75, 560, 8, 120, 45, 110, 15];
function demoLevel(n, kind) {
  let i = 0;
  while (i + 1 < DEMO_RANKS.length && n >= DEMO_RANKS[i + 1][kind]) i++;
  const from = DEMO_RANKS[i][kind], nx = DEMO_RANKS[i + 1], to = nx ? nx[kind] : null;
  return { i, name: DEMO_RANKS[i][0], emoji: DEMO_RANKS[i][1], n, from, to, next: nx ? nx[0] : null, pct: to === null ? 1 : Math.max(0, Math.min(1, (n - from) / (to - from))) };
}
function demoStats(role) {
  const M = demoModel(), now = M.now, day = 86400000;
  const perWeek = (sid) => [1, 2, 3, 4, 5, 6, 7].reduce((a, w) => a + M.planOf[w].filter(([id]) => id === (DEMO_LEAD[sid] || sid)).length, 0);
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
.tgkb.col{flex-direction:column}
`;
  document.head.appendChild(s);
}
function tgMsg(parts, time, opts) {
  const o = opts || {}, p = el('p');
  parts.forEach((x) => p.appendChild(typeof x === 'string' ? document.createTextNode(x) : el('b', '', x[0])));
  let pic = null;
  if (o.cat) { pic = el('img'); pic.src = '/cats/' + o.cat + '.png'; pic.alt = ''; }
  const kb = o.keys ? el('div', 'tgkb' + (o.col ? ' col' : ''), null, o.keys.map(([t, msg]) => { const b = el('button', '', t); b.type = 'button'; b.onclick = () => toast(msg); return b; })) : null;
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
      tgMsg([['Оля'], ': урок ' + I.noshow + ' зараховано. Ніхто не попередив хоча б за ' + I.deadline + ' год, тому він іде в оплату, як домовлялись із ' + DN().ins + '.'], '21:05'),
      tgMsg(['Наступного разу натисни «Перенести» в нагадуванні або напиши заздалегідь, і урок не згорить.'], '21:05')]);
    after = 'Скільки годин до уроку можна попередити, задаєш ти в ⚙. Якщо урок не відбувся з твоєї вини, на екрані «Сьогодні» є кнопка «Урок не відбувся»: він повернеться на рахунок учня.';
  } else if (key === 'student') {
    const l = I.olaNext, ts = l ? l.ts : Date.now() + 86400000, when = demoLabel(ts);
    title = 'Нагадування'; sub = 'Учень і батьки отримують однакові.';
    phone = tgPhone('чат Олі', [sys('За день до уроку'),
      tgMsg([['Оля'], ': нагадую про урок ' + when + '. Білий стежить. Будеш?'], clock(ts - 86400000), { cat: 'bilyi', keys: [['Буду', cap(DN().nom) + ' побачить ✓ біля уроку.'], ['Перенести', 'Відкриються вільні години ' + DN().gen + '.']] }),
      sys('За годину'),
      tgMsg([['Оля'], ': через годину урок, ' + when + '.'], clock(ts - 3600000))]);
    after = 'Нагадування за день можна вимкнути в ⚙, тоді лишиться тільки за годину.';
  } else if (key === 'pair') {
    // Strings from cron's reminder with withMates(), cantCome() and holdWithOne() in src/core.ts.
    const c = I.cant || { ts: Date.now() + 2 * 86400000, lead: 'Тимофій', mate: 'Мирося' }, when = demoLabel(c.ts), at = c.ts - 86400000;
    title = 'Урок у парі'; sub = 'Двоє учнів, один урок.';
    phone = [tgPhone('чат Миросі', [sys('За день до уроку'),
      tgMsg([[c.mate], ': нагадую про урок ' + when + '. Урок у парі, з тобою буде ' + c.lead + '. Білий стежить. Будеш?'], clock(at), { cat: 'bilyi', keys: [['Буду', cap(DN().nom) + ' побачить ✓ біля імені.'], ['Не зможу', cap(DN().nom) + ' отримає вибір: провести з одним чи перенести обох.']] }),
      tgMsg(['Передав ' + DN().dat + '. ' + gf(DEMO_FORM, 'Він', 'Вона', 'Далі') + ' вирішить: провести урок без тебе чи перенести обох. Поки що урок у силі.'], clock(at + 120000))]),
    tgPhone('твій чат', [sys('Учень у парі не зможе'),
      tgMsg([[c.mate], ' не зможе на урок у парі ' + when + ' (пара: ' + c.lead + ' і ' + c.mate + '). Що робимо?'], clock(at + 120000), { cat: 'kytsia', col: true,
        keys: [['Провести з одним (' + c.lead + ')', 'Урок буде з ' + c.lead + ', обом сім\'ям напишу.'], ['Перенести обох', 'Відкриються вільні години, урок переїде для обох.']] }),
      sys('Якщо тиснеш «Провести з одним»'),
      tgMsg(['Урок ' + when + ' проведеш з: ' + c.lead + '. ' + c.mate + ' не буде, в оплату не рахую. Обом сім\'ям написав.'], clock(at + 300000))])];
    after = 'Якщо попередили пізніше, ніж ти дозволяєш у ⚙, я ще спитаю, чи рахувати урок тому, хто не прийшов. Пару створюєш у картці учня: «Кожен за себе» чи «Один рахунок на пару».';
  } else if (key === 'window') {
    // Strings from cancelLesson(), windowAsk() in src/bot.ts, offerWindow() and claimOffer() in src/core.ts.
    const o = I.offer || { ts: Date.now() + 2 * 86400000, gap: 60, who: 'Остап' }, d = new Date(o.ts);
    const whenAt = demoLabel(o.ts).slice(0, 8) + ' о ' + hm(d.getHours() * 60 + d.getMinutes()), sent = '18:10';
    const ask = (who) => tgMsg([[who], ': звільнилось місце: ', [whenAt], '. Хочеш додатковий урок або перенести свій?'], sent, { col: true,
      keys: [['Беру додатковий', 'Хто перший, того й вікно. ' + cap(DN().nom) + ' підтвердить.'], ['Перенести мій урок сюди', 'Твій урок переїде сюди після «так» ' + DN().gen + '.']] });
    title = 'Вільне вікно'; sub = 'Хто перший, того й вікно.';
    phone = [tgPhone('твій чат', [sys('Учень скасував урок'),
      tgMsg([[o.who], ' скасував урок ' + demoLabel(o.ts) + '. Час звільнився, можна запропонувати його іншим.'], '18:02', { keys: [['Запропонувати вікно', 'Спитаю, кому надіслати.']] }),
      tgMsg(['Вільне вікно ', [whenAt], ', ' + o.gap + ' хв. Кому запропонувати? Отримають лише підключені учні, чий урок вміщається у вікно.'], '18:03', { col: true,
        keys: [['Усім підключеним', 'Надішлю всім, кому вікно підходить.'], ['Обрати учнів', 'Позначиш учнів галочками.'], ['Ні', 'Вікно лишиться вільним.']] }),
      sys('Обрала Зоряну й Назара'),
      tgMsg(['Надіслав вікно ' + whenAt + ' (' + o.gap + ' хв): Зоряна, Назар. Хто перший натисне, того й вікно, а ти підтвердиш одним натиском.'], sent, { keys: [['Забрати вікно', 'Вікно закриється, кнопки в сімей перестануть діяти.']] }),
      tgMsg([['Зоряна'], ' бере вікно ', [whenAt], ' як додатковий урок (60 хв). Підтвердити?'], '18:12', { cat: 'kytsia', keys: [['Так', 'Урок з\'явиться в розкладі, Зоряна отримає підтвердження.'], ['Ні', 'Вікно знову відкриється для інших.']] })]),
    tgPhone('чати сімей', [sys('Чат Зоряни'), ask('Зоряна'),
      tgMsg(['Вікно твоє! Урок ' + whenAt + ' з\'явиться, щойно ' + DN().nom + ' підтвердить.'], '18:12'),
      sys('Чат Назара: натиснув на хвилину пізніше'),
      tgMsg(['Вже зайнято: це вікно взяв хтось інший.'], '18:13')])];
    after = 'У застосунку тисни на вільний час у дні: там же обираєш, кому надіслати. Поки вікно чекає, у дні стоїть рядок 📣, його можна відкликати.';
  } else if (key === 'bday') {
    // Strings from the birthday command in src/bot.ts and digest() in src/core.ts.
    const lines = I.today.join('\n'), need = [I.asksN ? 'Запити на перенос чекають твоєї відповіді: ' + I.asksN + '.' : '', I.mineN ? 'Твої пропозиції переносу чекають відповіді учня: ' + I.mineN + '.' : ''].filter(Boolean);
    title = 'Дні народження'; sub = 'Бачиш лише ти.';
    phone = tgPhone('твій чат', [sys('Коли записуєш'),
      tgMsg(['Записав день народження ' + I.bdToday + ': ', [I.bdTodayText], '. Нагадаю в ранковому підсумку напередодні і в сам день. Бачиш лише ти.'], '20:40'),
      sys('Щоранку о 08:00'),
      tgMsg([['Доброго ранку!'], '\n'].concat(I.today.length ? [['Сьогодні уроків: ' + I.today.length], '\n' + lines] : ['Сьогодні уроків нема.'])
        .concat(['\n\nСьогодні день народження: ' + I.bdToday + ' 🎂\nЗавтра день народження: ' + I.bdTomorrow])
        .concat(need.length ? ['\n\n', ['Потребує уваги'], '\n' + need.join('\n')] : []), '08:00', { keys: [['Відкрити Дзвоник', 'Відкриється застосунок.']] })]);
    after = 'У застосунку в сам день 🎂 стоїть біля учня і біля його уроку. Записати дату можна в картці учня або повідомленням: «Марк день народження 14.03».';
  } else {
    const p = I.ask, lines = I.busy.map((x) => x.t + ' ' + x.name + (x.asks ? ', просить перенести' : '') + (x.confirmed ? ' ✓' : '')).join('\n');
    title = 'Тобі в чат'; sub = 'Усе важливе приходить само.';
    phone = tgPhone('твій чат', [sys('Учень просить перенос'),
      tgMsg(p ? [[p.name], ' хоче перенести урок із ' + p.from + ' на ', [p.to], '. Киця чекає на твою відповідь.'] : ['Запитів на перенос нема.'], '18:20', { cat: 'kytsia', keys: [['Так', 'Урок переїде, учень отримає підтвердження.'], ['Ні', 'Урок лишиться на місці, учень дізнається.']] }),
      sys('Щоранку о 08:00'),
      tgMsg([['Сьогодні уроків: ' + I.busy.length], '\n' + lines], '08:00')]);
    after = 'Галочка ✓ означає, що учень уже натиснув «Буду».';
  }
  return [hero(title, sub, 'kadet', 'bob')].concat(phone, [el('p', 'soft', after)]);
}

/* ---------- coach ---------- */
function coach() {
  const old = $('coach'); if (old) old.remove();
  if (!DEMO) return;
  demoStyle(); demoHook();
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
    window.scrollTo({ top: a ? Math.max(0, y - (opt.pad || 12)) : 0, behavior: a ? 'smooth' : 'auto' });
  });
}
