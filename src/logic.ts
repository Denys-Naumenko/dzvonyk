// Pure rules: parsing what a tutor types and finding free hours. No I/O here, so it is unit tested.
// Apple keyboards expand the typed shortcut "сб" into "Скоро буду!"; undo that before parsing.
const norm = (s: string) => s.toLowerCase().replace(/[’`ʼ‘]/g, "'").replace(/скоро буду!?/g, 'сб').trim();

const DAY_STEMS: [string, number][] = [
  ['понеділ', 1], ['вівтор', 2], ['серед', 3], ['четвер', 4], ["п'ятниц", 5], ['пятниц', 5], ['субот', 6], ['неділ', 7],
];
const DAY_CODES: Record<string, number> = { пн: 1, вт: 2, ср: 3, чт: 4, пт: 5, сб: 6, нд: 7 };

export function parseDay(word: string): number | null {
  const w = norm(word).replace(/[.,]/g, '');
  if (DAY_CODES[w]) return DAY_CODES[w];
  for (const [stem, n] of DAY_STEMS) if (w.startsWith(stem)) return n;
  return null;
}

export function parseTime(word: string): number | null {
  const m = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(word.trim());
  if (!m) return null;
  const h = +m[1], mi = +(m[2] ?? 0);
  return h > 23 || mi > 59 ? null : h * 60 + mi;
}

/** "Марк, вт чт 16:00, 450" */
export function parseStudent(text: string) {
  const p = text.replace(/скоро буду!?/gi, 'сб').split(',').map((s) => s.trim());
  if (p.length !== 3 || !p[0] || p[0].length > 40) return null;
  const days: number[] = [];
  let time: number | null = null;
  for (const tok of p[1].split(/\s+/)) {
    const d = parseDay(tok);
    if (d) { if (!days.includes(d)) days.push(d); continue; }
    const t = parseTime(tok);
    if (t !== null) time = t;
  }
  const price = parseInt(p[2].replace(/\D/g, ''), 10);
  if (!days.length || time === null || !Number.isFinite(price)) return null;
  return { name: p[0], days, time, price };
}

/** "перенеси Марка з вівторка на четвер о 17" */
export function parseMove(text: string) {
  const m = /^перен\S*\s+(\S+)(?:\s+і?з\s+(\S+))?\s+на\s+(\S+)(?:\s+(?:о|об|на)?\s*(\d{1,2}(?:[:.]\d{2})?))?/i.exec(norm(text));
  if (!m) return null;
  const toDay = parseDay(m[3]);
  if (!toDay) return null;
  return { name: m[1], fromDay: m[2] ? parseDay(m[2]) : null, toDay, time: m[4] ? parseTime(m[4]) : null };
}

/** "у п'ятницю мене не буде" / "мене нема в середу" */
export function parseAbsent(text: string): number | null {
  const t = norm(text);
  if (!/(не буде|нема)/.test(t)) return null;
  for (const w of t.split(/\s+/)) { const d = parseDay(w); if (d) return d; }
  return null;
}

/** "Марк заплатив 8" / "Соня оплатила за 4" */
export function parsePaid(text: string) {
  const m = /^(\S+)\s+(?:за|о)плати\S*\s*(?:за\s+)?(\d{1,3})/i.exec(norm(text));
  return m ? { name: m[1], n: +m[2] } : null;
}

/** Finds a student by a name typed in any grammatical case: "Марка" -> "Марк", "Олю" -> "Оля". */
export function matchName<T extends { name: string }>(list: T[], word: string): T | null {
  const w = norm(word);
  let best: T | null = null, bestLen = 0, tie = false;
  for (const s of list) {
    const n = norm(s.name);
    let i = 0;
    while (i < n.length && i < w.length && n[i] === w[i]) i++;
    if (i < Math.max(2, n.length - 1)) continue;
    if (i > bestLen) { best = s; bestLen = i; tie = false; } else if (i === bestLen) tie = true;
  }
  return tie ? null : best;
}

export const overlaps = (a: number, b: number, durMin: number) => Math.abs(a - b) < durMin * 60000;

/** Free start times on one day: working hours minus everything in `busy`, never in the past. */
export function freeSlots(o: { dayStart: number; workStart: number; workEnd: number; dur: number; busy: number[]; now: number; step?: number }): number[] {
  const out: number[] = [];
  for (let m = o.workStart; m + o.dur <= o.workEnd; m += o.step ?? 30) {
    const ts = o.dayStart + m * 60000;
    if (ts <= o.now) continue;
    if (o.busy.some((b) => overlaps(b, ts, o.dur))) continue;
    out.push(ts);
  }
  return out;
}
