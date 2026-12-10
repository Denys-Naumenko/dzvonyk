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
  const m = /^(\d{1,2})(?:[:.\-](\d{2}))?$/.exec(word.trim());
  if (!m) return null;
  const h = +m[1], mi = +(m[2] ?? 0);
  return h > 23 || mi > 59 ? null : h * 60 + mi;
}

export type Slot = { day: number; time: number };

/** "вт чт 16:00" or "вт 16:00 чт 17:30": each time applies to the days written before it. */
export function parseSlots(text: string): Slot[] | null {
  const out: Slot[] = [];
  let days: number[] = [];
  let last: number | null = null;
  for (const tok of norm(text).split(/[\s,;]+/).filter(Boolean)) {
    if (['о', 'об', 'і', 'та', 'й'].includes(tok)) continue;
    const d = parseDay(tok);
    if (d) { days.push(d); continue; }
    const t = parseTime(tok);
    if (t === null || !days.length) return null;
    for (const x of days) out.push({ day: x, time: t });
    days = [];
    last = t;
  }
  if (days.length) {
    if (last === null) return null;
    for (const x of days) out.push({ day: x, time: last });
  }
  const seen = new Set<string>();
  const uniq = out.filter((x) => !seen.has(`${x.day}:${x.time}`) && !!seen.add(`${x.day}:${x.time}`));
  return uniq.length ? uniq.sort((a, b) => a.day - b.day || a.time - b.time) : null;
}

/** "Марк, вт чт 16:00, 450" or "Оля, вт 16:00 чт 17:30, 500" */
export function parseStudent(text: string) {
  const p = text.split(',').map((x) => x.trim()).filter(Boolean);
  if (p.length < 3 || p[0].length > 40) return null;
  const last = p[p.length - 1];
  if (!/^\d[\d\s]*(грн|₴)?\.?$/i.test(last)) return null;
  const slots = parseSlots(p.slice(1, -1).join(' '));
  if (!slots) return null;
  return { name: p[0], slots, price: parseInt(last.replace(/\D/g, ''), 10) };
}

/** "Марк тепер вт 17:00 чт 18:00": a new permanent schedule */
export function parseReschedule(text: string) {
  const m = /^(\S+)\s+тепер\s+(.+)$/i.exec(norm(text));
  if (!m) return null;
  const slots = parseSlots(m[2]);
  return slots ? { name: m[1], slots } : null;
}

/** "додай Марку урок у суботу о 12": one extra lesson */
export function parseExtra(text: string) {
  const m = /^дода\S*\s+(\S+)\s+урок\S*\s+(?:в\s+|у\s+|на\s+)?(\S+)\s+(?:о\s+|об\s+)?(\d{1,2}(?:[:.\-]\d{2})?)$/i.exec(norm(text));
  if (!m) return null;
  const day = parseDay(m[2]), time = parseTime(m[3]);
  return day && time !== null ? { name: m[1], day, time } : null;
}

/** "перенеси Марка з вівторка на четвер о 17", "перенеси Марка на завтра о 15". Anything left over means "not understood". */
export function parseMove(text: string) {
  const m = /^перен\S*\s+(\S+)(?:\s+і?з\s+(\S+))?\s+на\s+(\S+)(?:\s+(?:о\s+|об\s+|на\s+)?(\d{1,2}(?:[:.\-]\d{2})?))?$/i.exec(norm(text));
  if (!m) return null;
  const rel: Record<string, number> = { сьогодні: 0, завтра: 1, післязавтра: 2 };
  const toOffset = m[3] in rel ? rel[m[3]] : null, toDay = parseDay(m[3]);
  if (toOffset === null && !toDay) return null;
  const time = m[4] ? parseTime(m[4]) : null;
  if (m[4] && time === null) return null;
  const fromDay = m[2] ? parseDay(m[2]) : null;
  if (m[2] && !fromDay) return null;
  return { name: m[1], fromDay, toDay, toOffset, time };
}

/** "у п'ятницю мене не буде", "завтра мене нема". Needs "мене" or "я", so talk about a student is not read as absence. */
export function parseAbsent(text: string): { wd?: number; offset?: number } | null {
  const t = norm(text);
  if (!/(не буде|нема)/.test(t) || !/(^|\s)(мене|я)(\s|$)/.test(t)) return null;
  const rel: Record<string, number> = { сьогодні: 0, завтра: 1, післязавтра: 2 };
  for (const w of t.split(/\s+/)) {
    if (w in rel) return { offset: rel[w] };
    const d = parseDay(w);
    if (d) return { wd: d };
  }
  return null;
}

/** "Марк заплатив 8". The number is returned as typed; the caller decides whether it is lessons or money. */
export function parsePaid(text: string) {
  const m = /^(\S+)\s+(?:за|о|с)плати\S*\s*(?:за\s+)?(\d{1,7})/i.exec(norm(text));
  return m ? { name: m[1], n: +m[2] } : null;
}

/** "Марк мінус 3", "Марк плюс 2", "Марк баланс 5": fixing the lesson balance by hand */
export function parseAdjust(text: string) {
  const m = /^(\S+)\s+(мінус|плюс|баланс)\s+(-?\d{1,3})$/i.exec(norm(text));
  return m ? { name: m[1], op: m[2] as 'мінус' | 'плюс' | 'баланс', n: +m[3] } : null;
}

/** "Марк помітка: 7 клас, готуємось до НМТ". An empty text clears the note. */
export function parseNote(text: string) {
  const m = /^(\S+)\s+(?:помітка|помітку|нотатка|нотатку|примітка|примітку)\s*:?\s*([\s\S]*)$/i.exec(text.trim());
  return m ? { name: m[1].toLowerCase(), note: m[2].trim().slice(0, 200) } : null;
}

/** "Марк ціна 500" */
export function parsePrice(text: string) {
  const m = /^(\S+)\s+ціна\s+(\d{2,5})/i.exec(norm(text));
  return m ? { name: m[1], price: +m[2] } : null;
}

/** Finds a student by first name typed in any grammatical case: "Марка" -> "Марк Петренко", "Олю" -> "Оля". */
export function matchName<T extends { name: string }>(list: T[], word: string): T | null {
  const w = norm(word);
  let best: T | null = null, bestLen = 0, tie = false;
  for (const s of list) {
    const full = norm(s.name), n = full.split(/\s+/)[0];
    if (full === w) return s;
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
