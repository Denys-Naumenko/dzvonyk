import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { heatmap, levelOf, monthCounts, RANKS, Row, seniority, streaks, studentLines, studentStats, tutorStats, weekBars, weekStart } from '../src/stats';
import { localToUtc, parts } from '../src/time';

const at = (y: number, m: number, d: number, h: number, mi = 0) => localToUtc(y, m, d, h * 60 + mi);
const row = (ts: number, status = 'done', dur = 60, sid = 1): Row => ({ student_id: sid, start_ts: ts, dur, status });

describe('weeks in Kyiv', () => {
  it('a week starts on Monday midnight Kyiv time', () => {
    // Sunday 23:30 Kyiv is still the old week, Monday 00:10 is the new one.
    const sun = at(2026, 3, 22, 23, 30), mon = at(2026, 3, 23, 0, 10);
    expect(weekStart(sun)).toBe(at(2026, 3, 16, 0));
    expect(weekStart(mon)).toBe(at(2026, 3, 23, 0));
    expect(parts(weekStart(mon)).wd).toBe(1);
  });
  it('works across the clock change (29 March 2026)', () => {
    const ws = weekStart(at(2026, 4, 1, 12));
    expect(ws).toBe(at(2026, 3, 30, 0));
    expect(parts(ws)).toMatchObject({ h: 0, mi: 0, wd: 1 });
    expect(weekStart(at(2026, 3, 29, 12))).toBe(at(2026, 3, 23, 0));
  });
  it('sums held hours per week and planned only for this week', () => {
    const now = at(2026, 12, 10, 12); // Thursday
    const bars = weekBars([
      row(at(2026, 12, 7, 10)), row(at(2026, 12, 8, 10), 'noshow', 90), row(at(2026, 12, 8, 12), 'cancelled'),
      row(at(2026, 12, 11, 10), 'planned', 45), row(at(2026, 12, 6, 22)), // Sunday of the previous week
      row(at(2026, 12, 1, 10), 'planned'), // an old planned lesson is not counted as planned
      row(at(2026, 9, 1, 10)), // too old
    ], now);
    expect(bars).toHaveLength(8);
    expect(bars[7]).toMatchObject({ label: '07.12', held: 2.5, planned: 0.8, now: true });
    expect(bars[6]).toMatchObject({ label: '30.11', held: 1, planned: 0, now: false });
    expect(bars[0].label).toBe('19.10');
    expect(bars.slice(0, 6).every((b) => b.held === 0)).toBe(true);
  });
});

describe('heatmap', () => {
  it('counts held lessons by Kyiv weekday and hour', () => {
    const g = heatmap([row(at(2026, 12, 7, 16)), row(at(2026, 12, 7, 16, 30), 'noshow'), row(at(2026, 12, 13, 9)), row(at(2026, 12, 8, 10), 'planned'), row(at(2026, 1, 5, 16))], at(2026, 11, 1, 0));
    expect(g[0][16]).toBe(2);
    expect(g[6][9]).toBe(1);
    expect(g[1][10]).toBe(0);
    expect(g.flat().reduce((a, b) => a + b, 0)).toBe(3);
  });
  it('an hour that is 23:00 UTC is a Kyiv hour of the next day', () => {
    const g = heatmap([row(Date.UTC(2026, 11, 6, 22, 30))], 0); // Sunday 22:30 UTC = Monday 00:30 Kyiv
    expect(g[0][0]).toBe(1);
  });
});

describe('levels', () => {
  it('thresholds come from the one table', () => {
    expect(levelOf(0, 2)).toMatchObject({ i: 0, name: RANKS[0][0], from: 0, to: RANKS[1][2], pct: 0 });
    expect(levelOf(RANKS[1][2] - 1, 2).i).toBe(0);
    expect(levelOf(RANKS[1][2], 2)).toMatchObject({ i: 1, pct: 0 });
    const mid = levelOf(RANKS[2][2] + (RANKS[3][2] - RANKS[2][2]) / 2, 2);
    expect(mid.i).toBe(2);
    expect(mid.pct).toBeCloseTo(0.5);
    expect(levelOf(10000, 2)).toMatchObject({ i: RANKS.length - 1, to: null, next: null, pct: 1 });
    expect(levelOf(RANKS[3][3], 3).i).toBe(3);
  });
  it('the table grows and has 6 to 8 ranks', () => {
    expect(RANKS.length).toBeGreaterThanOrEqual(6);
    expect(RANKS.length).toBeLessThanOrEqual(8);
    for (let i = 1; i < RANKS.length; i++) { expect(RANKS[i][2]).toBeGreaterThan(RANKS[i - 1][2]); expect(RANKS[i][3]).toBeGreaterThan(RANKS[i - 1][3]); }
  });
  it('the offline demo copy matches the table', () => {
    const js = readFileSync(new URL('../public/app/demo.js', import.meta.url), 'utf8');
    const copy = JSON.parse(/const DEMO_RANKS = (\[[\s\S]*?\]);/.exec(js)![1].replace(/'/g, '"').replace(/,\s*\]/g, ']'));
    expect(copy).toEqual(RANKS);
  });
});

describe('streaks and months', () => {
  it('the streak stops at the last no-show, cancelled lessons do not break it', () => {
    const rs = [row(1), row(2), row(3, 'noshow'), row(4), row(5, 'cancelled'), row(6), row(7, 'planned')];
    expect(streaks(rs)).toEqual({ now: 2, best: 2 });
    expect(streaks([row(1), row(2), row(3), row(4, 'noshow')])).toEqual({ now: 0, best: 3 });
    expect(streaks([])).toEqual({ now: 0, best: 0 });
  });
  it('months count attended lessons, oldest first', () => {
    const now = at(2026, 2, 10, 12);
    const ms = monthCounts([row(at(2026, 2, 1, 0, 30)), row(at(2026, 1, 31, 23, 30)), row(at(2026, 1, 5, 10), 'noshow'), row(at(2025, 9, 1, 10)), row(at(2025, 7, 1, 10))], now);
    expect(ms.map((x) => x.m)).toEqual([9, 10, 11, 12, 1, 2]);
    expect(ms.map((x) => x.n)).toEqual([1, 0, 0, 0, 1, 1]);
  });
});

describe('whole screens', () => {
  const now = at(2026, 12, 10, 12);
  it('a new tutor with no history gets zeros, not errors', () => {
    const s = tutorStats([], [], 0, now);
    expect(s.level).toMatchObject({ i: 0, n: 0 });
    expect(s.hours).toBe(0);
    expect(s.lessons).toBe(0);
    expect(s.weeks).toHaveLength(8);
    expect(s.students).toEqual([]);
    expect(s.heat.flat().every((x) => x === 0)).toBe(true);
  });
  it('students: oldies and newbies, attendance, most lessons first', () => {
    const lines = studentLines([
      { sid: 1, name: 'Марк', icon: '🚀', first: now - 400 * 86400000, done: 30, noshow: 2, min: 1920 },
      { sid: 2, name: 'Оля', icon: '', first: now - 10 * 86400000, done: 3, noshow: 1, min: 240 },
      { sid: 3, name: 'Соня', icon: '', first: now - 60 * 86400000, done: 40, noshow: 0, min: 1800 },
      { sid: 4, name: 'Пусто', icon: '', first: now, done: 0, noshow: 0, min: 0 },
    ], now);
    expect(lines.map((l) => l.name)).toEqual(['Соня', 'Марк', 'Оля']);
    expect(lines.map((l) => l.tag)).toEqual(['', 'old', 'new']);
    expect(lines[1]).toMatchObject({ att: 94, days: 400 });
    expect(lines[2].att).toBe(75);
    expect(seniority(now - 180 * 86400000, now)).toBe('old');
  });
  it('a student sees only their own numbers, no money', () => {
    const s = studentStats({ id: 7, name: 'Ліза', icon: null }, 'Ірина', [row(at(2026, 11, 2, 10)), row(at(2026, 11, 9, 10), 'noshow'), row(at(2026, 12, 7, 10))], now);
    expect(s).toMatchObject({ id: 7, done: 2, noshow: 1, streak: { now: 1, best: 1 }, first: at(2026, 11, 2, 10), days: 38 });
    expect(Object.keys(s).sort()).toEqual(['days', 'done', 'first', 'icon', 'id', 'level', 'months', 'name', 'noshow', 'streak', 'tutor']);
    const empty = studentStats({ id: 8, name: 'Новий', icon: '' }, 'Ірина', [], now);
    expect(empty).toMatchObject({ done: 0, first: null, days: 0, level: { i: 0 } });
  });
});
