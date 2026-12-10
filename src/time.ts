// All times are stored as UTC milliseconds; people see Kyiv time.
export const TZ = 'Europe/Kiev';
const WD: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
export const DAY_SHORT = ['', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд'];
const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
});

export function parts(ts: number) {
  const p: Record<string, string> = {};
  for (const x of fmt.formatToParts(new Date(ts))) p[x.type] = x.value;
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, wd: WD[p.weekday] };
}

export function localToUtc(y: number, m: number, d: number, min: number): number {
  const guess = Date.UTC(y, m - 1, d, 0, min);
  const p = parts(guess);
  const seen = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi);
  return guess - (seen - guess);
}

/** Kyiv midnight of the day `n` days after the day that contains `ts`. */
export function dayStart(ts: number, n = 0): number {
  const p = parts(ts);
  return localToUtc(p.y, p.m, p.d + n, 0);
}

export const hm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export function minutesOf(ts: number) { const p = parts(ts); return p.h * 60 + p.mi; }
export function label(ts: number) { const p = parts(ts); return `${DAY_SHORT[p.wd]} ${String(p.d).padStart(2, '0')}.${String(p.m).padStart(2, '0')} ${hm(p.h * 60 + p.mi)}`; }
export function dateKey(ts: number) { const p = parts(ts); return `${p.y}-${p.m}-${p.d}`; }

/** A Kyiv wall-clock time on the day that starts at `ds`. Correct on days when the clocks change. */
export function atDay(ds: number, min: number): number {
  const p = parts(ds + 12 * 3600000);
  return localToUtc(p.y, p.m, p.d, min);
}

/** First moment at or after `now` that falls on weekday `wd` at `min` minutes, Kyiv time. */
export function nextWeekday(now: number, wd: number, min: number): number {
  for (let n = 0; n < 8; n++) {
    const ds = dayStart(now, n);
    if (parts(ds).wd === wd && atDay(ds, min) > now) return atDay(ds, min);
  }
  return 0;
}
