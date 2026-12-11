// Animated cat scenes. window.CatScenes.decorate(root, ctx) is called after every render.
// All markup below is static and built here; no external data goes into innerHTML.
(function () {
  'use strict';
  var INK = '#131c45', PINK = '#ff9aa2', WH = '#fff';

  // ---------- the cast ----------
  // b: base fur, m: marking type, c1/c2: marking colours, eye: iris colour (else ink dots),
  // paw / belly / muz: white parts, fold: folded ears, bow: lilac bow tie, rings: tail rings
  var C = {
    kytsia: { n: 'Киця', a: 'Старша з переносів. Хабарі бере лише тунцем.', b: WH, m: 'calico', c1: '#f28c28', c2: '#7a5536', eye: '#d8c24a' },
    bilyi: { n: 'Білий', a: 'Відділ нагадувань. Дихає в камеру, поки ти не згадаєш про урок.', b: '#fff6e6', m: 'cream', c1: '#f6c48a' },
    kadet: { n: 'Кадет', a: 'Віддає честь після кожної команди. Платня смаколиками.', b: '#f5a742', m: 'stripes', c1: '#d9842a', belly: 1, muz: 1, paw: WH },
    bantyk: { n: 'Пан Бантик', a: 'Головний бухгалтер. Рахує монетки і збивається на четвертій.', b: '#3a3357', m: 'plain', eye: '#ffd84a', fold: 1, bow: 1 },
    spliukh: { n: 'Сплюх', a: 'Відповідає за вільні дні. Працює лежачи.', b: '#9aa3c0', m: 'plain', c1: '#7d87a8', rings: 1 },
    shpyhun: { n: 'Шпигун', a: 'Стежить за розкладом з-за краю. Офіційно його тут нема.', b: '#c98b4f', m: 'stripes', c1: '#8a5a2b', rings: 1 },
    kava: { n: 'Кава', a: 'Сіамка з блакитними очима. Без неї ранок не починається, і вона це знає.', b: '#f3e2c4', m: 'points', c1: '#5a3b2e', eye: '#7fc8ff' },
    frak: { n: 'Фрак', a: 'Завжди при параді. Приходить на урок раніше за вчителя і сідає на зошит.', b: '#2b2f45', m: 'tux', eye: '#9be37a', belly: 1, muz: 1, paw: WH },
    pliamka: { n: 'Плямка', a: 'Біла, з однією плямою. Скидає зі столу все, що погано лежить.', b: WH, m: 'spot', c1: '#3a3357', eye: '#ffb347' },
    tyhryk: { n: 'Тигрик', a: 'Смугастий спринтер. Ганяє клубок, мишу і всіх, хто повільніший.', b: '#ff8a3d', m: 'stripes', c1: '#b8480f', eye: '#9be37a', rings: 1, thick: 1 }
  };
  var IDS = Object.keys(C);

  function shade(hex, k) {
    if (hex.length === 4) hex = '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    var m = function (x, y) { return Math.round(x + (y - x) * k); };
    return 'rgb(' + m(r, 19) + ',' + m(g, 28) + ',' + m(b, 69) + ')';
  }
  function P(d, f, st) { return '<path d="' + d + '" fill="' + (f || 'none') + '"' + (st ? ' style="' + st + '"' : '') + '/>'; }
  function E(cx, cy, rx, ry, f, st) { return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="' + f + '"' + (st ? ' style="' + st + '"' : '') + '/>'; }
  function O(cx, cy, r, f, st) { return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + f + '"' + (st ? ' style="' + st + '"' : '') + '/>'; }
  function G(cls, ox, oy, inner) { return '<g class="' + cls + '" style="transform-origin:' + ox + 'px ' + oy + 'px">' + inner + '</g>'; }
  var NS = 'stroke:none', ES = 'stroke-width:4';

  // eyes: iris + pupil, or ink dots. Pupils sit in .cpu so they can look around; .ce blinks.
  function eyes(c, pts, r, cx, cy) {
    var o = '', pu = '';
    pts.forEach(function (p) { if (c.eye) o += O(p[0], p[1], r * 1.3, c.eye, 'stroke-width:' + (r * 0.55)); });
    pts.forEach(function (p) {
      pu += O(p[0], p[1] + 0.4, c.eye ? r * 0.72 : r, INK, NS) + O(p[0] - r * 0.3, p[1] - r * 0.4, r * 0.32, WH, NS);
    });
    return G('ce', cx, cy, o + G('cpu', cx, cy, pu));
  }
  function face(x, y, s) { // nose + mouth + whiskers below the nose point x,y
    return P('M' + (x - 4 * s) + ' ' + y + 'h' + 8 * s + 'l' + (-4 * s) + ' ' + 4.5 * s + 'z', PINK, 'stroke-width:' + 2.6 * s) +
      P('M' + x + ' ' + (y + 4.5 * s) + 'q' + (-4 * s) + ' ' + 5 * s + ' ' + (-8 * s) + ' ' + 1.5 * s + 'M' + x + ' ' + (y + 4.5 * s) + 'q' + 4 * s + ' ' + 5 * s + ' ' + 8 * s + ' ' + 1.5 * s, 0, 'stroke-width:' + 2.2 * s) +
      P('M' + (x - 9 * s) + ' ' + (y + 1 * s) + 'l' + (-14 * s) + ' ' + (-2 * s) + 'M' + (x - 9 * s) + ' ' + (y + 5 * s) + 'l' + (-13 * s) + ' ' + 3 * s +
        'M' + (x + 9 * s) + ' ' + (y + 1 * s) + 'l' + 14 * s + ' ' + (-2 * s) + 'M' + (x + 9 * s) + ' ' + (y + 5 * s) + 'l' + 13 * s + ' ' + 3 * s, 0, 'stroke-width:' + 1.6 * s);
  }
  // happy arcs for eyes and an open smile, shown with .cs-happy or in the idle loop; pink cheeks for .cs-shy
  function happy(eyesD, mouthD) { return '<g class="cy" opacity="0">' + P(eyesD, 0, 'stroke-width:3.2') + P(mouthD, PINK, 'stroke-width:2') + '</g>'; }
  function blush(x1, y1, x2, y2) { return '<g class="cbl" opacity="0">' + E(x1, y1, 5, 3, PINK, NS) + E(x2, y2, 5, 3, PINK, NS) + '</g>'; }
  function legC(c) { return c.m === 'points' ? c.c1 : c.b; }
  function earC(c, i) { return c.m === 'points' || c.m === 'cream' ? c.c1 : c.m === 'calico' ? (i ? c.c2 : c.c1) : c.m === 'spot' && i ? c.c1 : c.b; }
  function tail(c, d, w, s) {
    var tc = c.m === 'points' ? c.c1 : c.b, o = P(d, 0, 'stroke-width:' + (w + 2 * s)) + P(d, 0, 'stroke:' + tc + ';stroke-width:' + w);
    if (c.rings) o += P(d, 0, 'stroke:' + (c.c1 || shade(c.b, 0.3)) + ';stroke-width:' + w + ';stroke-dasharray:' + (w * 0.6) + ' ' + (w * 0.9) + ';stroke-linecap:butt');
    return o;
  }
  function bow(x, y, k) {
    return P('M' + x + ' ' + y + 'l' + (-9 * k) + ' ' + (-6 * k) + 'v' + 12 * k + 'zM' + x + ' ' + y + 'l' + 9 * k + ' ' + (-6 * k) + 'v' + 12 * k + 'z', '#c9a7ff', 'stroke-width:' + 2.4 * k) + O(x, y, 3.2 * k, '#c9a7ff', 'stroke-width:' + 2.4 * k);
  }
  function svgOpen(cls, vb, s, w, h) {
    return '<svg class="cs-svg ' + cls + '" width="' + w + '" height="' + h + '" viewBox="' + vb + '" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" fill="none" stroke="' + INK + '" stroke-width="' + s + '" stroke-linejoin="round" stroke-linecap="round">';
  }

  // ---------- SIDE: walk, run, pounce, stretch. Faces right. 150x100, paws touch 97.5 ----------
  function side(c, s) {
    var lc = legC(c), lf = shade(lc, 0.22), pw = c.paw || lc, pf = shade(pw, 0.22), mc = c.c1, o = '';
    function leg(cls, x, f, pf2) {
      return G('L ' + cls, x, 62, '<rect x="' + (x - 7) + '" y="58" width="14" height="34" rx="7" fill="' + f + '"/>' + E(x + 2, 92, 9, 5.5, pf2));
    }
    o += svgOpen('cs-side', '0 0 150 100', s, 64, 43) + '<g class="cs-all" style="transform-origin:48px 97px">';
    o += leg('L2', 58, lf, pf) + leg('L4', 104, lf, pf) + leg('L1', 46, lc, pw) + leg('L3', 94, lc, pw);
    o += G('ct', 40, 56, tail(c, 'M40 56C22 54 12 40 18 20', 8, s));
    var marks = '';
    if (c.m === 'stripes') marks += P('M58 41v12M70 39.5v13M82 40v12M94 42v10', 0, 'stroke:' + mc + ';stroke-width:' + (c.thick ? 6 : 4.5));
    if (c.m === 'calico') marks += E(60, 52, 14, 10, c.c1, NS) + E(90, 50, 12, 8, c.c2, NS);
    if (c.m === 'cream') marks += E(72, 48, 22, 7, c.c1, NS);
    if (c.m === 'spot') marks += E(70, 50, 12, 8, c.c1, NS);
    if (c.belly) marks += E(80, 70, 24, 9, WH, NS);
    o += G('cb', 74, 80, E(74, 60, 40, 21, c.b) + marks + E(74, 60, 40, 21, 'none'));
    var h = P('M100 31L96 6L116 20Z', earC(c, 0), ES) + P('M121 19L140 7L138 33Z', earC(c, 1), ES);
    if (c.fold) h = P('M100 30q2-14 16-10q-8 3-16 10z', c.b) + P('M136 30q-2-14-16-10q8 3 16 10z', c.b);
    else h += P('M102.5 24l-1.5-10l7 5zM127 20l8-5l-.5 9z', PINK, NS);
    h += O(118, 42, 24, c.b);
    if (c.m === 'stripes') h += P('M112 20v8M118 18.5v9M124 20v8', 0, 'stroke:' + mc + ';stroke-width:' + (c.thick ? 5 : 4));
    if (c.m === 'calico') h += O(108, 34, 9, c.c1, NS) + O(129, 33, 8, c.c2, NS);
    if (c.m === 'points') h += E(121, 50, 12, 10, c.c1, NS);
    if (c.m === 'spot') h += O(128, 40, 8, c.c1, NS);
    if (c.m === 'cream') h += E(118, 26, 12, 5, c.c1, NS);
    if (c.muz) h += E(121, 53, 10, 7, WH, NS);
    h += O(118, 42, 24, 'none') + eyes(c, [[110, 40], [128, 40]], 4.2, 119, 40) + face(119, 49, 0.9) + happy('M105 41q5-6 10 0M123 41q5-6 10 0', 'M115 54q4 5 8 0z') + blush(105, 50, 134, 49);
    o += G('ch', 104, 54, h);
    if (c.bow) o += bow(100, 64, 0.9);
    return o + '</g></svg>';
  }

  // ---------- SIT: front view. 100x110, ground 107. .cp is the right paw that bats things ----------
  function sit(c, s) {
    var lc = legC(c), pw = c.paw || lc, body = 'M28 104C22 80 30 56 50 54C70 56 78 80 72 104Z';
    var o = svgOpen('cs-sit', '0 0 100 110', s, 42, 46) + '<g class="cs-all" style="transform-origin:50px 106px">';
    o += G('ct', 68, 100, tail(c, 'M66 100C92 102 98 80 86 64', 8, s));
    o += P(body, c.b);
    if (c.m === 'stripes') o += P('M34 74h9M33 85h10M66 74h-9M67 85h-10', 0, 'stroke:' + c.c1 + ';stroke-width:' + (c.thick ? 5 : 4));
    if (c.m === 'calico') o += E(37, 86, 7, 11, c.c1, NS) + E(63, 76, 6, 9, c.c2, NS);
    if (c.m === 'spot') o += E(63, 86, 7, 9, c.c1, NS);
    if (c.belly) o += E(50, 82, 12, 18, WH, NS);
    o += P(body);
    o += '<rect x="34" y="78" width="13" height="25" rx="6.5" fill="' + lc + '"/>' + E(40, 102, 9, 5, pw);
    o += G('cp', 59, 80, '<rect x="53" y="78" width="13" height="25" rx="6.5" fill="' + lc + '"/>' + E(60, 102, 9, 5, pw));
    var h = P('M29 31L24 4L47 18Z', earC(c, 0), ES) + P('M71 31L76 4L53 18Z', earC(c, 1), ES);
    if (c.fold) h = P('M27 31q0-15 17-12q-9 4-17 12z', c.b) + P('M73 31q0-15-17-12q9 4 17 12z', c.b);
    else h += P('M31 24l-2-11l8 5zM69 24l2-11l-8 5z', PINK, NS);
    h += O(50, 40, 25, c.b);
    if (c.m === 'stripes') h += P('M44 18v8M50 16v9M56 18v8', 0, 'stroke:' + c.c1 + ';stroke-width:' + (c.thick ? 5 : 4));
    if (c.m === 'calico') h += O(40, 30, 9, c.c1, NS) + O(61, 30, 9, c.c2, NS);
    if (c.m === 'points') h += E(50, 47, 14, 12, c.c1, NS);
    if (c.m === 'spot') h += O(59, 38, 9, c.c1, NS);
    if (c.m === 'cream') h += E(50, 26, 14, 6, c.c1, NS);
    if (c.muz) h += E(50, 51, 11, 8, WH, NS);
    h += O(50, 40, 25, 'none') + eyes(c, [[41, 38], [59, 38]], 4.4, 50, 38) + face(50, 47, 0.9) + happy('M35 39q6-7 12 0M53 39q6-7 12 0', 'M46 52q4 5 8 0z') + blush(34, 47, 66, 47);
    o += G('ch', 50, 62, h);
    if (c.bow) o += bow(50, 64, 1);
    return o + '</g></svg>';
  }

  // ---------- CURL: asleep. 120x70, ground 67 ----------
  function curl(c, s) {
    var g = E(66, 44, 44, 22, c.b);
    if (c.m === 'stripes') g += P('M60 25v10M74 24v11M88 26v10', 0, 'stroke:' + c.c1 + ';stroke-width:4.5');
    if (c.m === 'calico') g += E(60, 34, 12, 8, c.c1, NS) + E(88, 38, 11, 8, c.c2, NS);
    if (c.m === 'cream') g += E(70, 32, 22, 7, c.c1, NS);
    if (c.m === 'spot') g += E(80, 34, 11, 7, c.c1, NS);
    g += E(66, 44, 44, 22, 'none');
    var h = P('M19 35L12 13L32 26Z', earC(c, 0), ES) + P('M37 26L49 8L53 32Z', earC(c, 1), ES);
    if (c.fold) h = P('M18 34q-1-12 12-11q-5 4-12 11z', c.b) + P('M51 31q1-12-11-11q5 3 11 11z', c.b);
    h += O(34, 44, 19, c.b);
    if (c.m === 'stripes') h += P('M29 28v6M35 27v7', 0, 'stroke:' + c.c1 + ';stroke-width:3.5');
    if (c.m === 'calico') h += O(28, 38, 8, c.c1, NS);
    if (c.m === 'points') h += O(35, 49, 10, c.c1, NS);
    if (c.m === 'spot') h += O(41, 42, 7, c.c1, NS);
    if (c.muz) h += E(35, 51, 8, 6, WH, NS);
    h += O(34, 44, 19, 'none') + P('M24 44q4 4 8 0M38 44q4 4 8 0', 0, 'stroke-width:2.6') + P('M32 49h6l-3 3.5z', PINK, 'stroke-width:2');
    var o = svgOpen('cs-curl', '0 0 120 70', s, 62, 36) + G('cb', 66, 67, g + G('ch', 34, 60, h) + E(52, 61, 8, 5, c.paw || legC(c)));
    o += G('ct', 104, 52, tail(c, 'M104 52C112 70 80 70 58 66', 7, s));
    return o + '</svg>';
  }

  // ---------- PEEK: head and paws over an edge. 100x64, edge at 64 ----------
  function peek(c, s) {
    var o = svgOpen('cs-peekc', '0 0 100 64', s, 54, 35), h = P('M29 39L23 11L46 26Z', earC(c, 0), ES) + P('M71 39L77 11L54 26Z', earC(c, 1), ES), pw = c.paw || legC(c);
    if (c.fold) h = P('M27 38q0-15 17-12q-9 4-17 12z', c.b) + P('M73 38q0-15-17-12q9 4 17 12z', c.b);
    else h += P('M31 31l-2-11l8 5zM69 31l2-11l-8 5z', PINK, NS);
    h += O(50, 48, 25, c.b);
    if (c.m === 'stripes') h += P('M44 26v7M50 24.5v8M56 26v7', 0, 'stroke:' + c.c1 + ';stroke-width:4');
    if (c.m === 'calico') h += O(40, 36, 8, c.c1, NS) + O(61, 36, 8, c.c2, NS);
    if (c.m === 'points') h += E(50, 55, 14, 11, c.c1, NS);
    if (c.m === 'spot') h += O(61, 45, 10, c.c1, NS);
    if (c.m === 'cream') h += E(50, 31, 13, 5, c.c1, NS);
    if (c.muz) h += E(50, 58, 11, 7, WH, NS);
    h += O(50, 48, 25, 'none') + O(40, 46, 8, c.eye || WH, 'stroke-width:2.6') + O(60, 46, 8, c.eye || WH, 'stroke-width:2.6');
    h += G('ce', 50, 46, G('cpu', 50, 46, O(41, 47, 4.4, INK, NS) + O(61, 47, 4.4, INK, NS) + O(39.5, 45, 1.5, WH, NS) + O(59.5, 45, 1.5, WH, NS)));
    h += P('M46 55h8l-4 4z', PINK, 'stroke-width:2.4');
    o += G('ch', 50, 64, h) + E(27, 61, 11, 6, pw) + E(73, 61, 11, 6, pw) + P('M24 59v4M30 59v4M70 59v4M76 59v4', 0, 'stroke-width:2');
    return o + '</svg>';
  }

  var DRAW = { side: side, sit: sit, curl: curl, peek: peek }, cache = {};
  function svg(id, kind, s) {
    var k = id + kind + (s || 5);
    if (!cache[k]) { ES = 'stroke-width:' + (s || 5) * 0.8; cache[k] = DRAW[kind](C[id] || C.kytsia, s || 5); }
    return cache[k];
  }

  // ---------- props ----------
  function psvg(vb, w, inner, pw, ph) { return '<svg class="cs-svg" width="' + pw + '" height="' + ph + '" viewBox="' + vb + '" fill="none" stroke="' + INK + '" stroke-width="' + w + '" stroke-linejoin="round" stroke-linecap="round">' + inner + '</svg>'; }
  var PROP = {
    mouse: psvg('0 0 54 30', 3, P('M9 22C2 22-1 14 4 9') + P('M8 26C6 14 22 6 36 12C42 14 48 20 50 24Z', '#b7bfd9') + O(32, 10, 5, PINK) + O(42, 18, 1.8, INK, NS) + O(50, 24, 2, PINK, 'stroke-width:2') + O(18, 27, 3, INK, NS) + O(36, 27, 3, INK, NS), 30, 17),
    yarn: psvg('0 0 40 40', 3, '<g class="cs-spin" style="transform-origin:20px 20px">' + O(20, 20, 15, '#ff4b3a') + P('M8 12q14 6 22 24M14 6q14 10 16 30M6 22q16-4 28-14', 0, 'stroke:#ffd9d4;stroke-width:2.4') + O(20, 20, 15, 'none') + '</g>', 22, 22),
    mug: psvg('0 0 30 30', 2.6, P('M21 12h3a4 4 0 0 1 0 8h-3') + '<rect x="5" y="9" width="17" height="19" rx="3" fill="#cfdcff"/>' + P('M10 2q-3 2 0 4M15 1q-3 2 0 4', 0, 'stroke-width:2'), 22, 22),
    pot: psvg('0 0 30 34', 2.6, P('M15 18C8 14 6 6 10 3C12 8 15 12 15 18C15 12 20 6 24 6C24 12 20 16 15 18Z', '#bdf0d0') + P('M6 18h18l-3 14H9Z', '#ff4b3a'), 22, 25),
    apple: psvg('0 0 30 30', 2.6, P('M15 9C9 4 2 8 4 17C6 26 12 28 15 26C18 28 24 26 26 17C28 8 21 4 15 9Z', '#ff4b3a') + P('M15 9C15 6 16 4 18 2') + P('M17 6C20 3 24 4 25 6C22 8 19 8 17 6Z', '#bdf0d0', 'stroke-width:2'), 22, 22)
  };

  // ---------- helpers ----------
  var timers = [], memo = null, rnd = Math.random;
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }
  function chance(p) { return rnd() < p; }
  function range(a, b) { return a + rnd() * (b - a); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function later(fn, ms) {
    var t = setTimeout(function () {
      var i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1);
      if (document.hidden) return later(fn, 1000);
      try { fn(); } catch (e) {}
    }, ms);
    timers.push(t);
  }
  function mk(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; }
  function txt(tag, cls, t) { var e = mk(tag, cls); e.textContent = t; return e; }
  function buzz(kind) {
    try { var h = window.Telegram && Telegram.WebApp && Telegram.WebApp.HapticFeedback; if (h) h.impactOccurred(kind || 'light'); } catch (e) {}
  }
  // an actor: .cs-a (placement, travel) > .cs-f (facing) > .cs-r (tap reactions) > svg
  function actor(id, kind, pose, opt) {
    opt = opt || {};
    var a = mk('div', 'cs-a cs-' + kind + 'w ' + (pose || '')), f = mk('div', 'cs-f'), r = mk('div', 'cs-r', svg(id, kind));
    if (opt.alt) r.insertAdjacentHTML('beforeend', svg(id, opt.alt));
    if (opt.left) { f.style.transform = 'scaleX(-1)'; a.classList.add('cs-L'); }
    f.appendChild(r); a.appendChild(f);
    a.dataset.cat = id;
    if (opt.tap) { a.classList.add('cs-tap'); a.dataset.tap = opt.tap; a.setAttribute('role', 'img'); a.setAttribute('aria-label', C[id].n); }
    return a;
  }
  function bubble(a, text) {
    var b = txt('span', 'cs-bub', text); a.appendChild(b);
    setTimeout(function () { b.remove(); }, 1500);
  }
  function hearts(a) {
    for (var i = 0; i < 3; i++) {
      var h = txt('span', 'cs-heart', '♥');
      h.style.left = (20 + i * 24) + '%'; h.style.animationDelay = (i * 0.15) + 's';
      a.appendChild(h); setTimeout(h.remove.bind(h), 1700);
    }
  }
  function temp(a, cls, ms) {
    a.classList.add(cls); clearTimeout(a['_' + cls]);
    a['_' + cls] = setTimeout(function () { a.classList.remove(cls); }, ms);
  }
  function hop(a) {
    var r = a.querySelector('.cs-r');
    if (!r || r.classList.contains('cs-jump')) return;
    r.classList.add('cs-jump'); setTimeout(function () { r.classList.remove('cs-jump'); }, 650);
  }
  function tailSvg(id) {
    return svgOpen('cs-tailc', '0 0 30 50', 5, 26, 43) + G('cw', 15, 50, tail(C[id] || C.kytsia, 'M15 54C15 38 5 32 8 20C10 10 22 8 21 3', 8, 5)) + '</svg>';
  }
  // petted too much: say something shy, run off, hide behind a card edge or the bottom menu with the tail out
  function hide(a) {
    var st = a.closest('.cs-stage'), id = a.dataset.cat;
    if (!st || !id) return;
    buzz('medium'); temp(a, 'cs-shy', 900);
    bubble(a, pick(['ну досить!', 'соромно!', 'ой, все!', 'фрр!']));
    setTimeout(function () { a.classList.add('cs-gone'); }, 380);
    var nav = document.getElementById('nav'), pill = nav && nav.classList.contains('on') && nav.firstElementChild;
    var box = mk('div', 'cs-tailbox cs-tap', tailSvg(id));
    box.dataset.tap = 'tail'; box._cat = a; box.setAttribute('role', 'button'); box.setAttribute('aria-label', C[id].n + ' сховався');
    if (pill && (st.classList.contains('cs-floor') || chance(0.5))) {
      var pr = pill.getBoundingClientRect();
      box.classList.add('cs-navtail');
      box.style.bottom = Math.round(window.innerHeight - pr.top - 3) + 'px';
      box.style.left = Math.round(range(pr.left + 24, Math.max(pr.left + 30, pr.right - 60))) + 'px';
      document.body.appendChild(box);
    } else {
      var sr = st.getBoundingClientRect(), ar = a.getBoundingClientRect(), dir = a.classList.contains('cs-L') ? -1 : 1;
      box.style.left = Math.round(Math.max(8, Math.min(sr.width - 34, ar.left - sr.left + ar.width / 2 + dir * 120))) + 'px';
      st.appendChild(box);
    }
    box._t = setTimeout(function () { comeBack(box); }, range(4500, 7000));
  }
  // the hider peeks out from where the tail was, then returns to its spot
  function comeBack(box) {
    if (box._done) return;
    box._done = 1; clearTimeout(box._t);
    var a = box._cat;
    box.classList.remove('cs-tap'); box.classList.add('cs-peekout');
    box.style.left = (parseFloat(box.style.left) - 14) + 'px';
    box.innerHTML = svg(a.dataset.cat, 'peek');
    setTimeout(function () {
      box.remove();
      if (!a.isConnected) return;
      a.classList.remove('cs-gone'); a.classList.add('cs-back');
      bubble(a, pick(['я тут', 'мяу?', 'вже не сердюсь', 'мур']));
      temp(a, 'cs-happy', 1600);
      setTimeout(function () { a.classList.remove('cs-back'); }, 700);
    }, 1400);
  }
  // 1 tap: meow, smile, hop. 2 quick taps: purr and hearts. 3+ quick taps (petting): shy, runs off and hides.
  function react(a) {
    var kind = a.dataset.tap;
    if (kind === 'tail') { buzz('light'); return comeBack(a); }
    if (!a.querySelector('.cs-r') || a.classList.contains('cs-gone')) return;
    if (kind === 'peek') { buzz('light'); bubble(a, pick(['!', 'ой', 'мяу?'])); a.classList.add('cs-ducked'); setTimeout(function () { a.classList.remove('cs-ducked'); }, 2400); return; }
    var now = Date.now();
    a._taps = (a._taps || []).filter(function (t) { return now - t < 1600; });
    a._taps.push(now);
    var n = a._taps.length;
    if (n >= 3) { a._taps = []; return hide(a); }
    if (n === 2) { buzz('soft'); hearts(a); temp(a, 'cs-happy', 1500); temp(a.querySelector('.cs-r'), 'cs-purr', 1300); return; }
    buzz('light');
    bubble(a, kind === 'sleep' ? pick(['мрр?', 'мяу?', 'ще 5 хвилин']) : pick(['мяу', 'мур', 'мрр?', 'мяу!', 'мур-мур']));
    temp(a, 'cs-happy', 1400);
    hop(a);
  }

  // ---------- stages ----------
  // A stage goes between two children of a flex column; a negative margin cancels the column gap,
  // so actors standing at bottom:-gap are on the top edge of the next child. 'shelf' adds 14px of room.
  // stages scrolled out of view stop animating
  var io = window.IntersectionObserver ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { e.target.classList.toggle('cs-off', !e.isIntersecting); });
  }, { rootMargin: '90px 0px' }) : null;
  function stage(parent, before, kind, gap) {
    var s = mk('div', 'cs-stage cs-' + kind);
    s.style.setProperty('--g', gap + 'px');
    parent.insertBefore(s, before || null);
    if (io) io.observe(s);
    if (parent.classList.contains('stack')) parent.insertBefore(mk('i', 'cs-dummy'), before || null); // keeps :nth-child parity
    return s;
  }

  // ---------- scenes ----------
  var S = {};
  // chase: something runs along the top edge of a card every few seconds
  S.chase = function (st, cats, w) {
    var used = 0;
    function cross() {
      if (!st.isConnected) return;
      if (st.classList.contains('cs-off') || st.querySelector('.cs-train')) return later(cross, 2500);
      var dirL = chance(0.4), v = rnd(), tr = mk('div', 'cs-train'), inner = mk('div', 'cs-tin'), a = cats[used++ % cats.length], b = cats[used % cats.length], items;
      if (v < 0.24) items = [actor(a, 'side', 'cs-run'), mk('div', 'cs-prop cs-mousew', PROP.mouse)];
      else if (v < 0.42) items = [actor(a, 'side', 'cs-hopper')];
      else if (v < 0.62) items = [actor(a, 'side', 'cs-run'), actor(b, 'side', 'cs-run cs-lead')];
      else if (v < 0.8) items = [actor(a, 'side', 'cs-run'), mk('div', 'cs-prop cs-yarnw', PROP.yarn)];
      else if (v < 0.9) { items = [mk('div', 'cs-prop cs-mousew', PROP.mouse), actor(a, 'side', 'cs-run cs-scared')]; items[1].appendChild(txt('span', 'cs-bub cs-stay', 'аааа!')); }
      else items = [actor(a, 'side', 'cs-run'), actor(b, 'side', 'cs-run cs-lead'), actor(cats[(used + 1) % cats.length], 'side', 'cs-run cs-lead2')];
      items.forEach(function (i) { inner.appendChild(i); });
      if (dirL) inner.classList.add('cs-mirror');
      tr.appendChild(inner);
      var len = 78 * items.length, d = (w + len + 60) / (v >= 0.24 && v < 0.42 ? 120 : 175);
      tr.style.setProperty('--x0', (dirL ? w + 20 : -len - 30) + 'px');
      tr.style.setProperty('--x1', (dirL ? -len - 30 : w + 20) + 'px');
      tr.style.animationDuration = d.toFixed(2) + 's';
      tr.addEventListener('animationend', function (e) { if (e.target === tr) tr.remove(); });
      st.appendChild(tr);
      later(cross, d * 1000 + range(4500, 10000));
    }
    later(cross, range(800, 3000));
  };
  // sleeper on top of a card edge
  S.sleep = function (st, cats) {
    var a = actor(cats[0], 'curl', 'cs-sleep', { tap: 'sleep', left: chance(0.5) });
    a.style[chance(0.5) ? 'right' : 'left'] = range(10, 34).toFixed(0) + 'px';
    a.style.setProperty('--zd', range(0, 2).toFixed(1) + 's');
    a.appendChild(txt('span', 'cs-z', 'z')); a.appendChild(txt('span', 'cs-z cs-z2', 'z'));
    st.appendChild(a);
  };
  // peek over the top edge of the card under the hero, look around, duck
  S.peek = function (st, cats) {
    var box = mk('div', 'cs-peekbox'), a = actor(cats[0], 'peek', 'cs-peeking', { tap: 'peek' });
    box.style[chance(0.8) ? 'left' : 'right'] = range(14, 44).toFixed(0) + 'px';
    a.style.setProperty('--pd', (-range(0, 6)).toFixed(1) + 's');
    box.appendChild(a); st.appendChild(box);
  };
  // mischief: sit by a thing on the edge, look at it, look at you, swat it off
  S.knock = function (st, cats) {
    var right = chance(0.6), a = actor(cats[0], 'sit', 'cs-sitting', { tap: 'sit', left: !right }), thing = mk('div', 'cs-thing', PROP[pick(['mug', 'pot', 'apple'])]);
    a.style[right ? 'right' : 'left'] = '30px'; thing.style[right ? 'right' : 'left'] = '4px';
    st.style.setProperty('--dir', right ? 1 : -1);
    st.appendChild(thing); st.appendChild(a);
    function cycle() {
      if (!st.isConnected) return;
      a.classList.add('cs-look');
      later(function () {
        a.classList.remove('cs-look'); a.classList.add('cs-smug');
        later(function () {
          a.classList.remove('cs-smug'); a.classList.add('cs-swat'); thing.classList.remove('cs-pop'); thing.classList.add('cs-fall');
          later(function () {
            a.classList.remove('cs-swat');
            if (chance(0.6)) bubble(a, pick(['упс', 'так і було', 'гравітація', 'воно саме']));
            later(function () { thing.classList.remove('cs-fall'); thing.classList.add('cs-pop'); later(cycle, range(4000, 9000)); }, range(3000, 5000));
          }, 700);
        }, 1300);
      }, 1700);
    }
    later(cycle, range(1500, 4000));
  };
  // walk in along a card edge, stretch, maybe sit a while, walk off
  S.walk = function (st, cats, w) {
    var a = actor(cats[0], 'side', '', { alt: 'sit', tap: 'walk' }), f = a.firstChild, fromL = chance(0.5);
    a.style.transform = 'translateX(-200px)';
    st.appendChild(a);
    function pose(p) { a.className = a.className.replace(/ cs-(walk|stretch|sitting)/g, '') + (p ? ' cs-' + p : ''); }
    function go(x, ms, cb) { a.style.transition = ms ? 'transform ' + Math.round(ms) + 'ms linear' : 'none'; a.style.transform = 'translateX(' + Math.round(x) + 'px)'; later(cb, ms || 40); }
    function cycle() {
      if (!st.isConnected) return;
      var mid = range(0.25, 0.6) * w, x0 = fromL ? -90 : w + 20, x1 = fromL ? w + 20 : -90;
      f.style.transform = fromL ? '' : 'scaleX(-1)';
      pose('walk');
      go(x0, 0, function () {
        go(mid, Math.abs(mid - x0) / 0.065, function () {
          pose('stretch');
          later(function () {
            var sitT = chance(0.7) ? range(2500, 5000) : 0;
            pose(sitT ? 'sitting' : 'walk');
            later(function () {
              pose('walk');
              go(x1, Math.abs(x1 - mid) / 0.075, function () { fromL = !fromL; pose(''); later(cycle, range(4000, 9000)); });
            }, sitT || 100);
          }, 1900);
        });
      });
    }
    later(cycle, range(300, 2500));
  };
  // floor: two cats and a ball of yarn (bat, roll, pounce, roll back)
  S.yarn = function (st, cats) {
    var yard = mk('div', 'cs-yard'), A = actor(cats[0], 'sit', 'cs-sitting cs-batter', { tap: 'sit' }), B = actor(cats[1], 'side', 'cs-pouncer', { tap: 'sit', left: true });
    yard.appendChild(mk('div', 'cs-rug')); yard.appendChild(A); yard.appendChild(mk('div', 'cs-prop cs-ball', PROP.yarn)); yard.appendChild(B);
    st.appendChild(yard);
  };
  // floor: Pan Bantyk counts coins and loses count; someone naps beside him
  S.coins = function (st, cats) {
    var yard = mk('div', 'cs-yard cs-bank'), A = actor('bantyk', 'sit', 'cs-sitting cs-counter', { tap: 'sit' }), stack = mk('div', 'cs-stack'), coin = txt('span', 'cs-coin', '₴'), say = txt('span', 'cs-bub cs-stay cs-say', 'раз');
    for (var i = 0; i < 4; i++) stack.appendChild(mk('i', i === 3 ? 'cs-new' : ''));
    var words = ['раз', 'два', 'три', 'чотири', 'е-е…', 'спочатку!'], n = 0;
    coin.addEventListener('animationiteration', function () { n = (n + 1) % words.length; say.textContent = words[n]; });
    A.appendChild(say);
    yard.appendChild(mk('div', 'cs-rug')); yard.appendChild(A); yard.appendChild(stack); yard.appendChild(coin);
    if (cats[0]) { var z = actor(cats[0], 'curl', 'cs-sleep cs-floornap', { tap: 'sleep', left: true }); yard.appendChild(z); }
    st.appendChild(yard);
  };
  // floor nap: one or two cats asleep on a rug
  S.nap = function (st, cats) {
    var yard = mk('div', 'cs-yard'), a = actor(cats[0], 'curl', 'cs-sleep cs-floornap', { tap: 'sleep' });
    yard.appendChild(mk('div', 'cs-rug'));
    a.appendChild(txt('span', 'cs-z', 'z')); a.appendChild(txt('span', 'cs-z cs-z2', 'z'));
    yard.appendChild(a);
    if (cats[1] && chance(0.7)) { var b = actor(cats[1], 'curl', 'cs-sleep cs-floornap cs-nap2', { tap: 'sleep', left: true }); b.style.setProperty('--zd', '1.4s'); yard.appendChild(b); }
    st.appendChild(yard);
  };
  // idle sitter: looks at you, blinks, smiles now and then, tail swish, and an occasional little hop
  S.sitter = function (st, cats) {
    var a = actor(cats[0], 'sit', 'cs-sitting cs-idle', { tap: 'sit', left: chance(0.5) });
    a.style[chance(0.5) ? 'left' : 'right'] = range(16, 70).toFixed(0) + 'px';
    st.appendChild(a);
    function tick() {
      if (!st.isConnected) return;
      if (!a.classList.contains('cs-gone')) { var r = rnd(); if (r < 0.35) hop(a); else if (r < 0.7) temp(a, 'cs-happy', 1700); else temp(a, chance(0.5) ? 'cs-lookl' : 'cs-lookr', 1500); }
      later(tick, range(6000, 12000));
    }
    if (!reduce) later(tick, range(3000, 7000));
  };

  // slots: 'edge' (moving, on any edge), 'shelf' (stays on an edge), 'hero' (edge under the hero), 'floor' (after the last child)
  var SLOT = { chase: 'edge', sleep: 'shelf', knock: 'shelf', walk: 'shelf', sitter: 'shelf', peek: 'hero', yarn: 'floor', coins: 'floor', nap: 'floor' };
  var STILL = { sleep: 1, peek: 1, nap: 1, sitter: 1 };
  var MIX = { // [always, pick from]
    today: [['chase'], ['sitter', 'peek', 'walk', 'knock', 'yarn']],
    week: [['chase'], ['sitter', 'sleep', 'knock', 'peek', 'nap', 'walk']],
    month: [[], ['sitter', 'sleep', 'walk', 'peek', 'chase', 'nap']],
    students: [['yarn'], ['sitter', 'chase', 'peek', 'walk', 'knock']],
    money: [['coins'], ['sitter', 'knock', 'sleep', 'chase']],
    student: [[], ['sitter', 'sleep', 'yarn', 'chase', 'peek', 'walk']],
    none: [['nap'], ['sitter', 'sleep', 'peek']]
  };
  function keyOf(ctx) { return ctx.role === 'tutor' ? (MIX[ctx.tab] ? ctx.tab : 'today') : ctx.role === 'student' ? 'student' : 'none'; }

  function plan(key, kids) {
    var mix = MIX[key], quiet = kids <= 2 || key === 'none';
    var list = mix[0].slice(), want = quiet ? 2 : chance(0.5) ? 3 : 2;
    shuffle(mix[1]).forEach(function (s) { if (list.length < want && list.indexOf(s) < 0) list.push(s); });
    if (quiet && list.indexOf('nap') < 0 && list.indexOf('sleep') < 0) list[list.length - 1] = chance(0.5) ? 'nap' : 'sleep';
    if (reduce) list = list.map(function (s) { return STILL[s] ? s : s === 'yarn' || s === 'coins' ? 'nap' : s === 'chase' ? 'sleep' : 'sitter'; });
    var floor = 0, out = [];
    list.forEach(function (s) { if (SLOT[s] === 'floor' && floor++) return; if (out.indexOf(s) < 0) out.push(s); });
    return { key: key, kids: kids, scenes: out, cast: shuffle(IDS), at: Date.now() };
  }

  function castFor(scene, cast, i) {
    var c = cast.slice(i * 3).concat(cast).slice(0, 3);
    if ((scene === 'sleep' || scene === 'nap') && chance(0.4)) c.unshift('spliukh');
    if (scene === 'peek' && chance(0.4)) c.unshift('shpyhun');
    if (scene === 'knock' && chance(0.4)) c.unshift('pliamka');
    if (scene === 'chase' && chance(0.3)) c.unshift('tyhryk');
    if (scene === 'coins') c = c.filter(function (x) { return x !== 'bantyk'; });
    return c.filter(function (x, j) { return c.indexOf(x) === j; });
  }

  function clear(root) {
    timers.forEach(clearTimeout); timers = [];
    var tails = document.querySelectorAll('.cs-navtail');
    for (var j = 0; j < tails.length; j++) { clearTimeout(tails[j]._t); tails[j].remove(); }
    var old = root.querySelectorAll('.cs-stage,.cs-dummy');
    for (var i = 0; i < old.length; i++) { if (io) io.unobserve(old[i]); old[i].remove(); }
  }

  function decorate(root, ctx) {
    try {
      if (!root || !root.children) return;
      ctx = ctx || {};
      clear(root);
      var kids = [].slice.call(root.children);
      if (!kids.length || root.querySelector(':scope > .skel')) return;
      var key = keyOf(ctx);
      var p = memo && memo.key === key && memo.kids === kids.length && Date.now() - memo.at < 90000 ? memo : plan(key, kids.length);
      memo = p;
      var w = Math.max(260, Math.min(520, root.clientWidth - 32 || 330)), hero = kids[0].classList.contains('hero');
      // edges: before child k (k >= 1); inside a .stack the gaps between day cards count too
      var edges = [], taken = {};
      for (var k = 1; k < kids.length; k++) edges.push({ parent: root, before: kids[k], gap: 16, i: k });
      var stk = root.querySelector(':scope > .stack');
      if (stk) [].slice.call(stk.children, 1).forEach(function (c, j) { edges.push({ parent: stk, before: c, gap: 14, i: 100 + j }); });
      if (hero && edges[0] && p.scenes.indexOf('peek') >= 0) taken[edges[0].i] = 1;
      p.scenes.forEach(function (name, i) {
        var slot = SLOT[name], cats = castFor(name, p.cast, i), e, st;
        if (slot === 'floor') st = stage(root, null, 'floor', 16);
        else {
          if (slot === 'hero') { if (!hero || !edges[0]) return; e = edges[0]; }
          else {
            var free = edges.filter(function (x) { return !taken[x.i]; });
            if (!free.length) return;
            e = free[Math.floor(rnd() * Math.min(free.length, 4))]; // stay near the top, where people look
            taken[e.i] = 1;
          }
          st = stage(e.parent, e.before, slot === 'edge' ? 'edge' : 'shelf', e.gap);
        }
        S[name](st, cats, w);
      });
    } catch (err) { /* cats never break the app */ }
  }

  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('.cs-tap');
    if (a) { try { react(a); } catch (er) {} }
  });
  document.addEventListener('visibilitychange', function () { document.documentElement.classList.toggle('cs-paused', document.hidden); });

  window.CatScenes = {
    decorate: decorate,
    svg: svg, // svg(id, 'side'|'sit'|'curl'|'peek', strokeWidth?) for static use
    cast: IDS.map(function (id) { return { id: id, name: C[id].n, about: C[id].a }; })
  };
})();
