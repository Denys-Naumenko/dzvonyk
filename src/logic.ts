// Pure rules: parsing what a tutor types and finding free hours. No I/O here, so it is unit tested.
// Apple keyboards expand the typed shortcut "сб" into "Скоро буду!"; undo that before parsing.
const norm = (s: string) => s.toLowerCase().replace(/[’`ʼ‘]/g, "'").replace(/скоро буду!?/g, 'сб').trim();

const DAY_STEMS: [string, number][] = [
  ['понеділ', 1], ['вівтор', 2], ['серед', 3], ['четвер', 4], ["п'ятниц", 5], ['пятниц', 5], ['субот', 6], ['неділ', 7],
];
const DAY_CODES: Record<string, number> = { пн: 1, вт: 2, ср: 3, чт: 4, пт: 5, сб: 6, нд: 7 };
/** A student's name in a command: one to three words ("Марк", "Марія К", "Анна Марія П"). The shortest that fits wins, the rest is the command. */
const NAME = String.raw`(\S+(?:\s+\S+){0,2}?)`;
const re = (src: string, flags = 'i') => new RegExp(src, flags);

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
  for (const tok of norm(text).split(/[\s,;/]+/).filter(Boolean)) {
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

/** Lesson lengths a tutor can pick, in minutes. */
export const DURS = [30, 45, 60, 90, 120];
const DUR_RE = /^(\d{2,3})\s*(?:хв|хвилин\S*|min)\.?$/i;

/** A name a tutor types for a student without a weekly time: letters, spaces, apostrophes, dots and dashes only. */
const NAME_ONLY = /^[\p{L}'][\p{L}' .-]*$/u;
/** "Марк, вт чт 16:00, 450", "Оля, вт 16:00 чт 17:30, 500", "Марк, вт 16:00, 450, 90 хв".
 *  "Марк, 450" and "Марк, 450, 90 хв": a student without a weekly time (`slots` is empty), who picks a lesson every week. */
export function parseStudent(text: string): { name: string; slots: Slot[]; price: number; dur?: number } | null {
  const p = text.split(',').map((x) => x.trim()).filter(Boolean);
  const d = p.length ? DUR_RE.exec(p[p.length - 1]) : null;
  if (d) p.pop();
  if (p.length < 2 || p[0].length > 40) return null;
  const last = p[p.length - 1];
  if (!/^\d[\d\s]*(грн|₴)?\.?$/i.test(last)) return null;
  if (p.length === 2 && !NAME_ONLY.test(p[0])) return null;
  const slots = p.length === 2 ? [] : parseSlots(p.slice(1, -1).join(' '));
  if (!slots) return null;
  const out: { name: string; slots: Slot[]; price: number; dur?: number } = { name: p[0], slots, price: parseInt(last.replace(/\D/g, ''), 10) };
  if (d) out.dur = +d[1];
  return out;
}

/** "Марк тривалість 90", "Марк тривалість 45 хв" */
export function parseDuration(text: string) {
  const m = re(String.raw`^${NAME}\s+тривал\S*\s*:?\s*(\d{2,3})\s*(?:хв\S*|min)?\.?$`).exec(norm(text));
  return m ? { name: m[1], dur: +m[2] } : null;
}

/** "Марк тепер вт 17:00 чт 18:00": a new permanent schedule */
export function parseReschedule(text: string) {
  const m = re(String.raw`^${NAME}\s+тепер\s+(.+)$`).exec(norm(text));
  if (!m) return null;
  const slots = parseSlots(m[2]);
  return slots ? { name: m[1], slots } : null;
}

/** "Марк без розкладу", "Марк без постійного часу": the student stops having a weekly time and picks lessons every week. */
export function parseFlex(text: string) {
  const m = re(String.raw`^${NAME}\s+без\s+(?:постійного\s+)?(?:розкладу|часу)\.?$`).exec(norm(text));
  return m ? m[1] : null;
}

/** "додай Марку урок у суботу о 12": one extra lesson */
export function parseExtra(text: string) {
  const m = re(String.raw`^дода\S*\s+${NAME}\s+урок\S*\s+(?:в\s+|у\s+|на\s+)?(\S+)\s+(?:о\s+|об\s+)?(\d{1,2}(?:[:.\-]\d{2})?)$`).exec(norm(text));
  if (!m) return null;
  const day = parseDay(m[2]), time = parseTime(m[3]);
  return day && time !== null ? { name: m[1], day, time } : null;
}

/** "перенеси Марка з вівторка на четвер о 17", "перенеси Марка на завтра о 15". Anything left over means "not understood". */
export function parseMove(text: string) {
  const m = re(String.raw`^перен\S*\s+${NAME}(?:\s+і?з\s+(\S+))?\s+на\s+(\S+)(?:\s+(?:о\s+|об\s+|на\s+)?(\d{1,2}(?:[:.\-]\d{2})?))?$`).exec(norm(text));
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

/** "у п'ятницю мене не буде", "завтра мене нема", "завтра я не буду", "у мене в пт вихідний". Needs "мене" or "я",
 *  so talk about a student is not read as absence. */
export function parseAbsent(text: string): { wd?: number; offset?: number } | null {
  const t = norm(text);
  if (!/(не буде|не буду|нема|вихідн|не працю)/.test(t) || !/(^|\s)(мене|я)(\s|$)/.test(t)) return null;
  const rel: Record<string, number> = { сьогодні: 0, завтра: 1, післязавтра: 2 };
  for (const w of t.split(/\s+/)) {
    if (w in rel) return { offset: rel[w] };
    const d = parseDay(w);
    if (d) return { wd: d };
  }
  return null;
}

/** "Марк заплатив 8", "Марк заплатив 4 000", "Марія К заплатила 4к", "Марк оплатив 1200 грн". The number is returned as a whole number;
 *  `money` says the text itself calls it hryvnias (грн, ₴, к, тис), `lessons` that it calls it lessons. Otherwise the caller decides. */
export function parsePaid(text: string): { name: string; n: number; money?: boolean; lessons?: boolean } | null {
  const m = re(String.raw`^${NAME}\s+(?:за|о|с)плати\S*\s*(?:за\s+)?(\d{1,3}(?:\s\d{3})+|\d{1,7}(?:[.,]\d{1,2})?)\s*(к|тис\S*|тисяч\S*)?\s*(грн\S*|₴|гривен\S*|гривн\S*|ур\S*)?(?:\s.*)?$`).exec(norm(text));
  if (!m) return null;
  const k = !!m[3], v = +m[2].replace(/\s/g, '').replace(',', '.') * (k ? 1000 : 1);
  if (!Number.isInteger(v)) return null;
  const unit = m[4] ?? '';
  return { name: m[1], n: v, ...(k || /^(грн|₴|гривен|гривн)/.test(unit) ? { money: true } : {}), ...(/^ур/.test(unit) ? { lessons: true } : {}) };
}

/** "Марк мінус 3", "Марк плюс 2", "Марк баланс 5": fixing the lesson balance by hand */
export function parseAdjust(text: string) {
  const m = re(String.raw`^${NAME}\s+(мінус|плюс|баланс)\s+(-?\d{1,3})$`).exec(norm(text));
  return m ? { name: m[1], op: m[2] as 'мінус' | 'плюс' | 'баланс', n: +m[3] } : null;
}

/** "Марк помітка: 7 клас, готуємось до НМТ". An empty text clears the note. */
export function parseNote(text: string) {
  const m = re(String.raw`^${NAME}\s+(?:помітка|помітку|нотатка|нотатку|примітка|примітку)(?:\s*:\s*|\s+|$)([\s\S]*)$`).exec(text.trim());
  return m ? { name: m[1].toLowerCase(), note: m[2].trim().slice(0, 200) } : null;
}

/** "Марк ціна 500" */
export function parsePrice(text: string) {
  const m = re(String.raw`^${NAME}\s+ціна\s+(\d{2,5})`).exec(norm(text));
  return m ? { name: m[1], price: +m[2] } : null;
}

/** "Марк і Оля", "Марк та Оля", "Марк+Оля": two first names of a pair, or null. */
export function pairNames(text: string): [string, string] | null {
  const m = /^([\p{L}'][\p{L}'-]*)(?:\s*\+\s*|\s+(?:і|та|й|и)\s+)([\p{L}'][\p{L}'-]*)$/iu.exec(text.trim().replace(/[’`ʼ‘]/g, "'"));
  return m && m[1].toLowerCase() !== m[2].toLowerCase() ? [m[1], m[2]] : null;
}

/** "пара Марк і Оля", "пара Марк+Оля", "пара Марк Оля", "пара Марія К і Оля" */
export function parsePair(text: string): [string, string] | null {
  const m = /^пара\s+(.+)$/i.exec(norm(text));
  if (!m) return null;
  const two = pairNames(m[1]) ?? (/^(\S+)\s+(\S+)$/.exec(m[1]) && m[1].split(/\s+/)[0] !== m[1].split(/\s+/)[1] ? (m[1].split(/\s+/) as [string, string]) : null);
  if (two) return two;
  // Longer names need "і", "та" or "+" between them.
  const x = /^(\S+(?:\s+\S+){0,2}?)\s*(?:\+|\s(?:і|та|й)\s)\s*(\S+(?:\s+\S+){0,2})$/.exec(m[1]);
  return x && x[1] !== x[2] ? [x[1], x[2]] : null;
}

/** "розпарувати Марк", "розпаруй Марка" */
export function parseUnpair(text: string) {
  const m = re(String.raw`^розпар\S*\s+${NAME}$`).exec(norm(text));
  return m ? m[1] : null;
}

/** A birthday as stored: "MM-DD" or "YYYY-MM-DD". Typed as "14.03" or "14.03.2012". Null when it is not a real date. */
export function readBday(v: string): string | null {
  const m = /^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{4}))?$/.exec(v.trim());
  if (!m) return null;
  const d = +m[1], mo = +m[2], y = m[3] ? +m[3] : 0;
  if (mo < 1 || mo > 12 || d < 1) return null;
  // 29.02 is allowed without a year; with a year it must be a leap one.
  const max = [31, y && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 28 : 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  if (d > max || (y && (y < 1900 || y > 2100))) return null;
  const md = `${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return y ? `${y}-${md}` : md;
}
/** "14.03" or "14.03.2012" for people. */
export const bdayText = (v: string | null | undefined) => {
  if (!v) return '';
  const [y, mo, d] = v.length > 5 ? v.split('-') : ['', ...v.split('-')];
  return `${d}.${mo}${y ? `.${y}` : ''}`;
};
/** Is the stored birthday on this Kyiv date? 29.02 falls on 28.02 in other years. */
export function isBday(v: string | null | undefined, y: number, m: number, d: number) {
  if (!v) return false;
  const md = v.slice(-5), leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const today = `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return md === today || (md === '02-29' && !leap && today === '02-28');
}

/** "Марк день народження 14.03", "Марк др 14.03.2012", "Марк день народження прибрати". `bday` is '' to clear. */
export function parseBirthday(text: string): { name: string; bday: string } | null {
  const m = re(String.raw`^${NAME}\s+(?:день\s+народження|д\.?\s?р\.?|днюха)\s*:?\s*(.+)$`).exec(norm(text));
  if (!m) return null;
  if (/^(прибра\S*|видал\S*|нема|-)$/.test(m[2])) return { name: m[1], bday: '' };
  const v = readBday(m[2]);
  return v ? { name: m[1], bday: v } : null;
}

/** "вікно ср 17:00", "вільне вікно завтра о 17": the tutor offers a free hour to families. */
export function parseWindow(text: string): { day?: number; offset?: number; time: number } | null {
  const m = /^(?:вільне\s+)?вікно\s+(?:в\s+|у\s+|на\s+)?(\S+)\s+(?:о\s+|об\s+)?(\d{1,2}(?:[:.\-]\d{2})?)$/i.exec(norm(text));
  if (!m) return null;
  const rel: Record<string, number> = { сьогодні: 0, завтра: 1, післязавтра: 2 };
  const time = parseTime(m[2]);
  if (time === null) return null;
  if (m[1] in rel) return { offset: rel[m[1]], time };
  const day = parseDay(m[1]);
  return day ? { day, time } : null;
}

/** Every student the typed name may mean, best first: the exact full name ("Марія К"), else the first name in any grammatical case
 *  ("Марка" -> "Марк Петренко", "Олю" -> "Оля") with any further typed words starting the rest of the name ("Марію К" -> "Марія К.").
 *  More than one result means "ask which". "#12" is student 12 (the answer to that question). */
export function matchNames<T extends { name: string; id?: number }>(list: T[], word: string): T[] {
  const w = norm(word).replace(/\s+/g, ' ');
  const byId = /^#(\d+)$/.exec(w);
  if (byId) return list.filter((s) => s.id === +byId[1]);
  const exact = list.filter((s) => norm(s.name).replace(/\s+/g, ' ') === w);
  if (exact.length) return exact;
  const [first, ...rest] = w.split(' ');
  let best: T[] = [], bestLen = 0;
  for (const s of list) {
    const parts = norm(s.name).split(/\s+/), n = parts[0];
    if (rest.some((r, i) => !(parts[i + 1] ?? '').replace(/\.$/, '').startsWith(r.replace(/\.$/, '')))) continue;
    let i = 0;
    while (i < n.length && i < first.length && n[i] === first[i]) i++;
    if (i < Math.max(2, n.length - 1)) continue;
    if (i > bestLen) { best = [s]; bestLen = i; } else if (i === bestLen) best.push(s);
  }
  return best;
}
/** The one student the typed name means, or null when there is none or more than one. */
export function matchName<T extends { name: string; id?: number }>(list: T[], word: string): T | null {
  const r = matchNames(list, word);
  return r.length === 1 ? r[0] : null;
}

/** A taken stretch of time: start in ms, length in minutes. */
export type Busy = { ts: number; dur: number };

/** Two lessons clash when [start, start + length) of one meets the other. */
export const overlaps = (a: number, aDur: number, b: number, bDur: number) => a < b + bDur * 60000 && b < a + aDur * 60000;

/** Free start times on one day: working hours minus everything in `busy`, never in the past.
 *  A bare number in `busy` is a start that lasts as long as the lesson being placed. */
export function freeSlots(o: { dayStart: number; workStart: number; workEnd: number; dur: number; busy: (number | Busy)[]; now: number; step?: number }): number[] {
  const out: number[] = [];
  const busy = o.busy.map((b) => (typeof b === 'number' ? { ts: b, dur: o.dur } : b));
  for (let m = o.workStart; m + o.dur <= o.workEnd; m += o.step ?? 30) {
    const ts = o.dayStart + m * 60000;
    if (ts <= o.now) continue;
    if (busy.some((b) => overlaps(b.ts, b.dur, ts, o.dur))) continue;
    out.push(ts);
  }
  return out;
}

/** The first item that overlaps the one before it, or null. Sorting by start is enough: any overlap shows up between neighbours. */
export function firstOverlap<T extends Busy>(items: T[]): T | null {
  const s = [...items].sort((a, b) => a.ts - b.ts);
  for (let i = 1; i < s.length; i++) if (overlaps(s[i - 1].ts, s[i - 1].dur, s[i].ts, s[i].dur)) return s[i];
  return null;
}

/** Working hours per weekday, 1 = Monday: [start, end] in minutes from midnight, or null for a day off. */
export type Hours = Record<string, [number, number] | null>;
export const HOURS_MIN = 7 * 60, HOURS_MAX = 22 * 60;

/** The stored JSON (or nothing) turned into all seven days. A missing or broken day falls back to the global hours. */
export function hoursOf(raw: string | null | undefined, workStart: number, workEnd: number): Hours {
  let h: any = null;
  try { h = raw ? JSON.parse(raw) : null; } catch { h = null; }
  const out: Hours = {};
  for (let d = 1; d <= 7; d++) {
    const v = h && typeof h === 'object' ? h[d] : undefined;
    out[d] = v === null ? null : Array.isArray(v) && v.length === 2 && Number.isInteger(v[0]) && Number.isInteger(v[1]) ? [v[0], v[1]] : [workStart, workEnd];
  }
  return out;
}

/** Checks hours sent by the Mini App. All seven days are required; at least one must be a working day. */
export function checkHours(v: unknown): Hours | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out: Hours = {};
  let working = 0;
  for (let d = 1; d <= 7; d++) {
    const x = (v as any)[d];
    if (x === null) { out[d] = null; continue; }
    if (!Array.isArray(x) || x.length !== 2) return null;
    const [s, e] = x;
    if (!Number.isInteger(s) || !Number.isInteger(e) || s % 5 || e % 5 || s < HOURS_MIN || e > HOURS_MAX || e - s < 30) return null;
    out[d] = [s, e];
    working++;
  }
  return working ? out : null;
}

/** Icons a student can pick. The server accepts nothing else. */
export const ICONS = ['🐱', '🐶', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐸', '🐵', '🦄', '🐙', '🦉', '🐢', '🐝', '⭐', '🌟', '🌈', '🚀', '⚽', '🏀', '🎾', '🎨', '🎸', '📚'];
export const okIcon = (v: unknown): v is string => typeof v === 'string' && (v === '' || ICONS.includes(v));

// ---------- Importing a whole timetable pasted from notes ----------

/** One student found in a pasted timetable. `price` and `dur` are absent when the text did not give them. */
export type ImportItem = { name: string; slots: Slot[]; price?: number; dur?: number; pair?: [string, string] };
export type Timetable = { items: ImportItem[]; bad: string[] };

type Tok =
  | { k: 'sep' | 'skip' | 'bad' | 'stop' | 'to' | 'and'; raw: string }
  | { k: 'day'; raw: string; v: number }
  | { k: 'time'; raw: string; v: number; d?: number }
  | { k: 'price' | 'dur'; raw: string; v: number }
  | { k: 'word'; raw: string; w: string };

const IMPORT_FILLER = new Set(['о', 'об', 'у', 'в', 'на', 'з', 'із', 'зі', 'і', 'та', 'й', 'по', 'урок', 'уроки', 'уроків', 'заняття', 'занять', 'ціна', 'грн', 'грн.', '₴', 'uah', 'гривень', 'тривалість', 'щотижня']);
// Words that mean the line is a command or a note, not a lesson: such a line is reported, never imported.
const IMPORT_STOP = /^(перен|запла|оплат|сплат|мінус|плюс|баланс|тепер|дода|мене|нема|буде|поміт|скасу|відмін|завтра|сьогодні|післязавтра|клас|борг|мам|тат|бабус|батьк|проси|онлайн|офлайн|не$)/;
const UNIT_MIN = /^(хв|хв\.|хвил\S*|min|мін\S*)$/;
const UNIT_H = /^(год|год\.|годин\S*|г|г\.|h)$/;
const isHour = (h: number) => h >= 6 && h <= 23;

/** Glues and unglues what people type, so that every number, time or word becomes one token. */
function prepLine(line: string) {
  return line
    .replace(/[’`ʼ‘]/g, "'")
    .replace(/скоро буду!?/gi, 'сб')
    .replace(/[()[\]{}]/g, ' ')
    // "вт/чт 16:00": two days.
    .replace(/(^|[^\p{L}])(пн|вт|ср|чт|пт|сб|нд)\s*\/\s*(?=(?:пн|вт|ср|чт|пт|сб|нд)(?![\p{L}]))/giu, '$1$2 ')
    .replace(/(?<!\d)\d{1,2}\s*-?\s*(?:й\s*)?клас\S*/gi, ' ')
    .replace(/(\d|грн\.?|₴)\s*\/\s*(?:год|урок|заняття)\S*/gi, '$1')
    .replace(/(\d),(\d)(?=\s*(?:год|г(?![а-яіїєґa-z])))/gi, '$1.$2')
    .replace(/(?<![\d:.])(\d{1,2}(?:[:.]\d{2})?)\s*(?:[-–—]|до)\s*(\d{1,2}(?:[:.]\d{2})?)(?![\d:.])/g, '$1-$2')
    .replace(/(\d)(грн|₴|хв|хвилин|год|min)/gi, '$1 $2')
    .replace(/(\p{L})\s*\+\s*(\p{L})/gu, '$1 + $2')
    .replace(/[,;]/g, ' , ');
}

function timeTok(n: string, raw: string): Tok | null {
  const r = /^(\d{1,2})(?:[:.](\d{2}))?-(\d{1,2})(?:[:.](\d{2}))?$/.exec(n);
  if (r) {
    const [, h1, m1, h2s, m2] = r, a = +h1, h2 = +h2s;
    // "9-00" and "9-30" are a time, "10-11" is an hour from 10 to 11.
    if (m1 === undefined && m2 === undefined && h2s.length === 2 && (h2 <= a || h2 - a > 3) && h2 < 60)
      return isHour(a) ? { k: 'time', raw, v: a * 60 + h2 } : null;
    const s = a * 60 + +(m1 ?? 0), e = h2 * 60 + +(m2 ?? 0);
    if (!isHour(a) || h2 > 24 || +(m1 ?? 0) > 59 || +(m2 ?? 0) > 59 || e - s < 15 || e - s > 240) return null;
    return { k: 'time', raw, v: s, d: e - s };
  }
  const t = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(n);
  if (t && isHour(+t[1]) && +(t[2] ?? 0) <= 59) return { k: 'time', raw, v: +t[1] * 60 + +(t[2] ?? 0) };
  return null;
}

function tokenize(line: string): Tok[] {
  const raws = prepLine(line).split(/\s+/).filter(Boolean);
  const out: Tok[] = [];
  for (let i = 0; i < raws.length; i++) {
    const raw = raws[i];
    if (raw === ',') { out.push({ k: 'sep', raw }); continue; }
    // "Марк і Оля", "Марк+Оля": may be a pair; entriesOf decides by what stands around it.
    if (raw === '+' || ['і', 'та', 'й'].includes(raw.toLowerCase())) { out.push({ k: 'and', raw }); continue; }
    const n = raw.toLowerCase().replace(/^[:.!?"«»*•–—-]+|[:.!?"«»*•–—-]+$/g, '');
    if (!n || !/[\p{L}\p{N}]/u.test(n)) { out.push({ k: 'skip', raw }); continue; }
    const next = (raws[i + 1] ?? '').toLowerCase().replace(/[.,:]+$/, '');
    if (/^\d+(?:\.\d+)?$/.test(n) && UNIT_MIN.test(next)) {
      const v = +n; i++;
      out.push(Number.isInteger(v) && v >= 15 && v <= 240 ? { k: 'dur', raw, v } : { k: 'bad', raw });
      continue;
    }
    if (/^\d+(?:\.\d+)?$/.test(n) && UNIT_H.test(next)) {
      const v = +n; i++;
      if (v > 0 && v <= 4) out.push({ k: 'dur', raw, v: Math.round(v * 60) });
      else if (Number.isInteger(v) && isHour(v)) out.push({ k: 'time', raw, v: v * 60 }); // "о 16 год"
      else out.push({ k: 'bad', raw });
      continue;
    }
    if (n === 'півтори' && /^годин/.test(next)) { i++; out.push({ k: 'dur', raw, v: 90 }); continue; }
    if (n === 'півгодини') { out.push({ k: 'dur', raw, v: 30 }); continue; }
    if (n === 'година' || n === 'годину') { out.push({ k: 'dur', raw, v: 60 }); continue; }
    const day = parseDay(n.replace(/:$/, ''));
    if (day) { out.push({ k: 'day', raw, v: day }); continue; }
    const tm = timeTok(n, raw);
    if (tm) { out.push(tm); continue; }
    if (/^\d+$/.test(n)) {
      const v = +n;
      out.push(v >= 100 && v <= 5000 ? { k: 'price', raw, v } : { k: 'bad', raw });
      continue;
    }
    if (n === 'до') { out.push({ k: 'to', raw }); continue; }
    if (IMPORT_FILLER.has(n)) { out.push({ k: 'skip', raw }); continue; }
    if (IMPORT_STOP.test(n)) { out.push({ k: 'stop', raw }); continue; }
    if (/^[\p{L}'][\p{L}'-]*$/u.test(n)) { out.push({ k: 'word', raw, w: raw.replace(/^[^\p{L}']+|[^\p{L}']+$/gu, '') }); continue; }
    out.push({ k: 'bad', raw });
  }
  return out;
}

type Entry = { raw: string[]; name: string[]; seq: ({ d: number } | { t: number; dur?: number })[]; price?: number; dur?: number; bad: boolean; closable: boolean; and?: number; andNext?: boolean };
const newEntry = (): Entry => ({ raw: [], name: [], seq: [], bad: false, closable: false });
const hasTime = (e: Entry) => e.seq.some((x) => 't' in x);

/** Splits the tokens of one line (after its leading days) into student entries. */
function entriesOf(toks: Tok[]): Entry[] {
  const first = toks.find((x) => x.k !== 'sep' && x.k !== 'skip');
  const timeFirst = first?.k === 'time';
  const out: Entry[] = [];
  let cur = newEntry();
  const start = () => { if (cur.raw.length) out.push(cur); cur = newEntry(); };
  for (let i = 0; i < toks.length; i++) {
    const x = toks[i];
    if (x.k === 'sep') { if (cur.name.length && hasTime(cur)) cur.closable = true; continue; }
    if (x.k === 'skip') continue;
    if (x.k === 'and') {
      // Only a name right before and a name right after make a pair; "вт і чт" stays two days.
      if (cur.name.length === 1 && cur.and === undefined && toks[i - 1]?.k === 'word' && toks[i + 1]?.k === 'word') { cur.raw.push(x.raw); cur.andNext = true; }
      continue;
    }
    const prev = out[out.length - 1];
    const empty = !cur.name.length && !cur.seq.length;
    if (x.k === 'price' || x.k === 'dur') {
      // "9:00 Марк, 450": a number alone after a comma belongs to the student before it.
      const target = empty && prev ? prev : cur;
      target.raw.push(x.raw);
      const key = x.k === 'price' ? 'price' : 'dur';
      if (target[key] !== undefined && target[key] !== x.v) target.bad = true;
      target[key] = x.v;
      continue;
    }
    if (x.k === 'time') {
      if (timeFirst && hasTime(cur)) start();
      cur.raw.push(x.raw);
      const n = toks[i + 1];
      if (n?.k === 'to' && toks[i + 2]?.k === 'time') {
        const e = toks[i + 2] as { v: number }, d = e.v - x.v;
        cur.raw.push(n.raw, toks[i + 2].raw);
        i += 2;
        if (d < 15 || d > 240) cur.bad = true;
        cur.seq.push({ t: x.v, dur: d });
        continue;
      }
      cur.seq.push({ t: x.v, dur: x.d });
      continue;
    }
    if (x.k === 'word') {
      if (!cur.andNext && ((!timeFirst && (hasTime(cur) || cur.price !== undefined)) || (timeFirst && cur.closable))) start();
      if (cur.andNext) { cur.and = cur.name.length; cur.andNext = false; }
      cur.raw.push(x.raw);
      cur.name.push(x.w);
      continue;
    }
    if (x.k === 'day') {
      // "9:00 Марк, ср 10:30 Оля": in a time-first line a day after a full entry starts the next one.
      if (timeFirst && hasTime(cur) && cur.name.length) start();
      cur.raw.push(x.raw); cur.seq.push({ d: x.v }); continue;
    }
    cur.raw.push(x.raw);
    cur.bad = true;
  }
  start();
  return out;
}

/** The weekly slots of one entry: each time applies to the days written before it, or to the days of the line. */
function slotsOf(e: Entry, ctx: number[]): { slots: Slot[]; dur?: number } | null {
  const slots: Slot[] = [];
  let pending: number[] = [], last: number | null = null, orphan: number | null = null, dur: number | undefined;
  for (const s of e.seq) {
    if ('d' in s) { pending.push(s.d); continue; }
    if (s.dur !== undefined) dur ??= s.dur;
    const days = pending.length ? pending : ctx;
    if (!days.length) { if (orphan !== null) return null; orphan = s.t; continue; }
    for (const d of days) slots.push({ day: d, time: s.t });
    pending = [];
    last = s.t;
  }
  if (pending.length) {
    const t = orphan ?? last;
    if (t === null) return null;
    for (const d of pending) slots.push({ day: d, time: t });
    if (orphan !== null) orphan = null;
  }
  if (orphan !== null || !slots.length) return null;
  return { slots, dur };
}

/** A timetable as tutors keep it in their notes: "Пн: 9:00 Марк, 10:30 Оля (500)" or "Марк пн ср 16:00 450", mixed freely.
 *  Returns null when the text does not look like a timetable at all. Lines it cannot read go to `bad`, never guessed. */
export function parseTimetable(text: string): Timetable | null {
  const lines = text.split('\n').map((x) => x.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  const map = new Map<string, ImportItem>();
  const bad: string[] = [];
  let header: number[] = [], linesWithTime = 0, anyDay = false;
  for (const line of lines) {
    const toks = tokenize(line);
    if (toks.some((x) => x.k === 'time')) linesWithTime++;
    if (toks.some((x) => x.k === 'day')) anyDay = true;
    let i = 0;
    const lead: number[] = [];
    for (; i < toks.length; i++) {
      const x = toks[i];
      if (x.k === 'day') lead.push(x.v);
      else if (x.k !== 'sep' && x.k !== 'skip') break;
    }
    const rest = toks.slice(i);
    if (lead.length) header = lead;
    if (!rest.some((x) => x.k !== 'sep' && x.k !== 'skip')) {
      if (!lead.length) bad.push(line);
      continue;
    }
    for (const e of entriesOf(rest)) {
      const s = e.bad || !e.name.length || e.name.length > 2 ? null : slotsOf(e, header);
      const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
      const pair = e.and === 1 && e.name.length === 2 ? [cap(e.name[0]), cap(e.name[1])] as [string, string] : undefined;
      const name = pair ? `${pair[0]} і ${pair[1]}` : e.name.join(' ');
      if (!s || name.length > 40) { bad.push(e.raw.join(' ') || line); continue; }
      const key = name.toLowerCase();
      const it: ImportItem = map.get(key) ?? { name: name[0].toUpperCase() + name.slice(1), slots: [], ...(pair ? { pair } : {}) };
      for (const x of s.slots) if (!it.slots.some((y) => y.day === x.day && y.time === x.time)) it.slots.push(x);
      it.price ??= e.price;
      it.dur ??= e.dur ?? s.dur;
      map.set(key, it);
    }
  }
  if (!anyDay || linesWithTime < 2 || !map.size) return null;
  const items = [...map.values()];
  for (const it of items) it.slots.sort((a, b) => a.day - b.day || a.time - b.time);
  return { items, bad: [...new Set(bad)] };
}

/** The answer to "what price?" during an import: one number for everyone, or "Марк 450, Оля 500". Null when it is something else. */
export function parseImportPrices(text: string, names: string[]): { all?: number; each?: Record<string, number> } | null {
  const one = /^(\d{2,5})\s*(?:грн|₴)?\.?$/i.exec(text.trim());
  if (one) return +one[1] >= 50 ? { all: +one[1] } : null;
  const each: Record<string, number> = {};
  const parts = text.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return null;
  for (const p of parts) {
    const m = /^(.+?)\s*[:\-–—]?\s*(\d{2,5})\s*(?:грн|₴)?\.?$/i.exec(p);
    if (!m) return null;
    // One word may be any case of a first name ("Марку 450"); several words must be the full name, so "Марк заплатив 10" is not a price.
    const w = m[1].trim();
    const hit = names.find((n) => n.toLowerCase() === w.toLowerCase()) ?? (/\s/.test(w) ? null : matchName(names.map((name) => ({ name })), w)?.name);
    if (!hit || +m[2] < 50) return null;
    each[hit] = +m[2];
  }
  return { each };
}

/** One CSV cell: quoted when needed, and a leading = + - @ is neutralised so a spreadsheet never runs it as a formula. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
/** Rows to CSV with ";" between cells (what Excel in a Ukrainian locale expects) and CRLF line ends. */
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';

/** "1 урок", "3 уроки", "5 уроків" */
export function plural(n: number, forms: [string, string, string]) {
  const a = Math.abs(n) % 100, b = a % 10;
  return `${n} ${a > 10 && a < 20 ? forms[2] : b === 1 ? forms[0] : b >= 2 && b <= 4 ? forms[1] : forms[2]}`;
}
