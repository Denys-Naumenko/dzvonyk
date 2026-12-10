import { describe, expect, it } from 'vitest';
import { freeSlots, matchName, parseAbsent, parseDay, parseMove, parsePaid, parseStudent, parseTime } from '../src/logic';
import { dayStart, label, localToUtc, nextWeekday, parts } from '../src/time';

describe('parsing', () => {
  it('days', () => {
    expect(parseDay('вт')).toBe(2);
    expect(parseDay('вівторка')).toBe(2);
    expect(parseDay('п’ятницю')).toBe(5);
    expect(parseDay('Марк')).toBeNull();
  });
  it('time', () => {
    expect(parseTime('17')).toBe(1020);
    expect(parseTime('15:30')).toBe(930);
    expect(parseTime('25')).toBeNull();
  });
  it('student', () => {
    expect(parseStudent('Марк, вт чт 16:00, 450')).toEqual({ name: 'Марк', days: [2, 4], time: 960, price: 450 });
    expect(parseStudent('Оля, вівторок 17, 500 грн')).toEqual({ name: 'Оля', days: [2], time: 1020, price: 500 });
    expect(parseStudent('привіт')).toBeNull();
    expect(parseStudent('Марк, пт Скоро буду! 16:00, 450')?.days).toEqual([5, 6]);
  });
  it('move', () => {
    expect(parseMove('Перенеси Марка з вівторка на четвер о 17')).toEqual({ name: 'марка', fromDay: 2, toDay: 4, time: 1020 });
    expect(parseMove('перенеси Олю на пт 15:30')).toEqual({ name: 'олю', fromDay: null, toDay: 5, time: 930 });
    expect(parseMove('перенеси Соню на середу')).toEqual({ name: 'соню', fromDay: null, toDay: 3, time: null });
  });
  it('absent and paid', () => {
    expect(parseAbsent("у п'ятницю мене не буде")).toBe(5);
    expect(parseAbsent('мене нема в середу')).toBe(3);
    expect(parseAbsent('що в мене в середу')).toBeNull();
    expect(parsePaid('Марк заплатив 8')).toEqual({ name: 'марк', n: 8 });
    expect(parsePaid('Соня оплатила за 4')).toEqual({ name: 'соня', n: 4 });
  });
  it('names in any case', () => {
    const l = [{ name: 'Марк' }, { name: 'Оля' }, { name: 'Соня' }, { name: 'Даня' }];
    expect(matchName(l, 'Марка')?.name).toBe('Марк');
    expect(matchName(l, 'олю')?.name).toBe('Оля');
    expect(matchName(l, 'Соню')?.name).toBe('Соня');
    expect(matchName(l, 'Петра')).toBeNull();
  });
});

describe('free slots', () => {
  const ds = localToUtc(2026, 12, 15, 0);
  const at = (h: number, m = 0) => ds + (h * 60 + m) * 60000;
  it('never offers a busy or overlapping hour', () => {
    const free = freeSlots({ dayStart: ds, workStart: 15 * 60, workEnd: 19 * 60, dur: 60, busy: [at(16)], now: ds });
    expect(free).toEqual([at(15), at(17), at(17, 30), at(18)]);
  });
  it('never offers the past or runs over the end of the day', () => {
    const free = freeSlots({ dayStart: ds, workStart: 15 * 60, workEnd: 18 * 60, dur: 60, busy: [], now: at(16, 10) });
    expect(free).toEqual([at(16, 30), at(17)]);
  });
});

describe('kyiv time', () => {
  it('converts local time both ways', () => {
    const ts = localToUtc(2026, 12, 15, 17 * 60);
    expect(new Date(ts).toISOString()).toBe('2026-12-15T15:00:00.000Z');
    expect(label(ts)).toBe('вт 15.12 17:00');
    expect(parts(dayStart(ts, 1)).d).toBe(16);
  });
  it('finds the next weekday', () => {
    const now = localToUtc(2026, 12, 15, 18 * 60); // Tuesday 18:00
    expect(label(nextWeekday(now, 4, 17 * 60))).toBe('чт 17.12 17:00');
    expect(label(nextWeekday(now, 2, 16 * 60))).toBe('вт 22.12 16:00');
  });
});
