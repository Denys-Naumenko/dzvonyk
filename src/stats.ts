// Statistics for the Mini App: pure functions over plain rows, so they are easy to test. Kyiv time throughout.
import { dayStart, parts } from './time';

/** One table for every rank: [name, emoji, held lessons a student needs, hours a tutor needs]. Grows from a kitten to the grand cat. */
export const RANKS: [string, string, number, number][] = [
  ['Кошеня', '🍼', 0, 0],
  ['Мурчик-початківець', '🐾', 5, 10],
  ['Клубочок знань', '🧶', 12, 50],
  ['Вусатий хорошист', '🎒', 25, 150],
  ['Кіт-відмінник', '📐', 45, 400],
  ['Магістр Мяу', '🎓', 75, 800],
  ['Професор Мурчало', '🧪', 120, 1500],
  ['Верховний Котяра', '👑', 200, 3000],
];
/** A student whose first held lesson is this many days old is an "олд"; younger than NEW_DAYS is a "новачок". */
export const OLD_DAYS = 180, NEW_DAYS = 30;
export const WEEKS = 8, MONTHS_BACK = 6;
const DAY = 86400000;

/** A lesson as the database gives it; `dur` already falls back to the student's or tutor's length. */
export type Row = { student_id: number; start_ts: number; dur: number; status: string };
/** All-time totals of one student, one row per student from a GROUP BY. */
export type Agg = { sid: number; name: string; icon: string; first: number; done: number; noshow: number; min: number };
export type Level = { i: number; name: string; emoji: string; n: number; from: number; to: number | null; next: string | null; pct: number };

/** Charged lessons: the tutor was there, whether or not the student came. */
export const isHeld = (s: string) => s === 'done' || s === 'noshow';

/** Kyiv Monday midnight of the week that contains `ts`. */
export function weekStart(ts: number) { return dayStart(ts, 1 - parts(ts).wd); }

/** A level from a count: `kind` 2 counts held lessons (students), 3 counts hours (tutor). */
export function levelOf(n: number, kind: 2 | 3): Level {
  let i = 0;
  while (i + 1 < RANKS.length && n >= RANKS[i + 1][kind]) i++;
  const from = RANKS[i][kind], nx = RANKS[i + 1];
  const to = nx ? nx[kind] : null;
  return { i, name: RANKS[i][0], emoji: RANKS[i][1], n, from, to, next: nx ? nx[0] : null, pct: to === null ? 1 : Math.max(0, Math.min(1, (n - from) / (to - from))) };
}

const dm = (ts: number) => { const p = parts(ts); return `${String(p.d).padStart(2, '0')}.${String(p.m).padStart(2, '0')}`; };
const hrs = (min: number) => Math.round(min / 6) / 10;

/** Hours per Kyiv week for the last `weeks` weeks, the current one last; planned hours only for the current week. */
export function weekBars(rows: Row[], now: number, weeks = WEEKS) {
  const cur = weekStart(now), starts: number[] = [];
  for (let k = weeks - 1; k >= 0; k--) starts.push(dayStart(cur, -7 * k));
  const held = starts.map(() => 0);
  let planned = 0;
  for (const r of rows) {
    const ws = weekStart(r.start_ts), i = starts.indexOf(ws);
    if (i < 0) continue;
    if (isHeld(r.status)) held[i] += r.dur;
    else if (r.status === 'planned' && ws === cur) planned += r.dur;
  }
  return starts.map((ws, i) => ({ ws, label: dm(ws), held: hrs(held[i]), planned: ws === cur ? hrs(planned) : 0, now: ws === cur }));
}

/** Held lessons by Kyiv weekday (rows 0..6 = пн..нд) and starting hour (0..23), from `from` on. */
export function heatmap(rows: Row[], from: number) {
  const grid = Array.from({ length: 7 }, () => new Array(24).fill(0) as number[]);
  for (const r of rows) {
    if (!isHeld(r.status) || r.start_ts < from) continue;
    const p = parts(r.start_ts);
    grid[p.wd - 1][p.h]++;
  }
  return grid;
}

/** Held lessons in a row without a no-show, counted back from the newest; and the best such run. Rows in any order. */
export function streaks(rows: Row[]) {
  const held = rows.filter((r) => isHeld(r.status)).sort((a, b) => a.start_ts - b.start_ts);
  let run = 0, best = 0;
  for (const r of held) { run = r.status === 'done' ? run + 1 : 0; best = Math.max(best, run); }
  return { now: run, best };
}

/** Lessons the student attended, per Kyiv calendar month, oldest first, the current month last. */
export function monthCounts(rows: Row[], now: number, months = MONTHS_BACK) {
  const p = parts(now), base = p.y * 12 + p.m - 1, out: { key: number; m: number; n: number }[] = [];
  for (let k = months - 1; k >= 0; k--) { const idx = base - k; out.push({ key: idx, m: (idx % 12) + 1, n: 0 }); }
  for (const r of rows) {
    if (r.status !== 'done') continue;
    const q = parts(r.start_ts), o = out.find((x) => x.key === q.y * 12 + q.m - 1);
    if (o) o.n++;
  }
  return out.map(({ m, n }) => ({ m, n }));
}

/** "old", "new" or "" by the age of the first held lesson. */
export function seniority(first: number, now: number) {
  const days = Math.floor((now - first) / DAY);
  return days >= OLD_DAYS ? 'old' : days < NEW_DAYS ? 'new' : '';
}

/** Per-student lines for the tutor, most lessons first. Only students still on the list. */
export function studentLines(aggs: Agg[], now: number) {
  return aggs.filter((a) => a.done + a.noshow > 0).map((a) => ({
    id: a.sid, name: a.name, icon: a.icon ?? '', first: a.first, days: Math.max(0, Math.floor((now - a.first) / DAY)), tag: seniority(a.first, now),
    done: a.done, noshow: a.noshow, att: Math.round((100 * a.done) / (a.done + a.noshow)), level: levelOf(a.done, 2),
  })).sort((x, y) => y.done - x.done || x.first - y.first);
}

/** Everything the tutor's statistics screen shows. `rows` cover the last WEEKS weeks; `aggs` are all-time, `allMin` includes removed students. */
export function tutorStats(rows: Row[], aggs: Agg[], allMin: number, now: number, lessons?: number) {
  const weeks = weekBars(rows, now), students = studentLines(aggs, now), cur = weeks[weeks.length - 1];
  const hours = hrs(allMin);
  return {
    role: 'tutor', now, level: levelOf(hours, 3), hours,
    // A pair lesson is one lesson of tutor time; the caller counts those, per student lines count each member.
    lessons: lessons ?? students.reduce((a, s) => a + s.done + s.noshow, 0),
    week: { held: cur.held, planned: cur.planned },
    weeks: weeks.map(({ label, held, planned, now: n }) => ({ label, held, planned, now: n })),
    heat: heatmap(rows, dayStart(weekStart(now), -7 * (WEEKS - 1))),
    students,
  };
}

/** One student's own statistics. Nothing about money or other students. */
export function studentStats(s: { id: number; name: string; icon: string | null }, tutor: string, rows: Row[], now: number) {
  const held = rows.filter((r) => isHeld(r.status)), done = held.filter((r) => r.status === 'done').length;
  const first = held.length ? Math.min(...held.map((r) => r.start_ts)) : null;
  return {
    id: s.id, name: s.name, icon: s.icon ?? '', tutor, level: levelOf(done, 2), done, noshow: held.length - done,
    streak: streaks(rows), first, days: first === null ? 0 : Math.max(0, Math.floor((now - first) / DAY)),
    months: monthCounts(rows, now),
  };
}
