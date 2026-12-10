import { describe, expect, it } from 'vitest';
import { freeSlots, matchName, parseAbsent, parseAdjust, parsePrice, parseNote, parseDay, parseExtra, parseMove, parsePaid, parseReschedule, parseStudent, parseTime } from '../src/logic';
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
    expect(parseStudent('Марк, вт чт 16:00, 450')).toEqual({ name: 'Марк', slots: [{ day: 2, time: 960 }, { day: 4, time: 960 }], price: 450 });
    expect(parseStudent('Оля, вівторок 17, 500 грн')).toEqual({ name: 'Оля', slots: [{ day: 2, time: 1020 }], price: 500 });
    expect(parseStudent('привіт')).toBeNull();
    expect(parseStudent('Марк, пт Скоро буду! 16:00, 450')?.slots.map((x) => x.day)).toEqual([5, 6]);
  });
  it('different hours on different days', () => {
    const two = [{ day: 2, time: 960 }, { day: 4, time: 1050 }];
    expect(parseStudent('Оля, вт 16:00 чт 17:30, 500')?.slots).toEqual(two);
    expect(parseStudent('Оля, вт 16:00, чт 17:30, 500')?.slots).toEqual(two);
    expect(parseStudent('Оля, пн ср 15 пт 18:30, 500')?.slots).toEqual([{ day: 1, time: 900 }, { day: 3, time: 900 }, { day: 5, time: 1110 }]);
    expect(parseStudent('Оля, вт чт, 500')).toBeNull();
    expect(parseStudent('Оля, вт 16:00, привіт')).toBeNull();
  });
  it('move is strict about what it understood', () => {
    expect(parseMove('перенеси Марка на завтра о 15')).toEqual({ name: 'марка', fromDay: null, toDay: null, toOffset: 1, time: 900 });
    expect(parseMove('перенеси Марка на четвер о 25')).toBeNull();
    expect(parseMove('перенеси Марка на четвер о 1730')).toBeNull();
    expect(parseMove('перенеси Марка на четвер на 18 грудня')).toBeNull();
    expect(parseMove('перенеси Марка на четвер о 17-30')?.time).toBe(1050);
    expect(parseExtra('додай Марку урок у суботу о 1230')).toBeNull();
  });
  it('new schedule and extra lesson', () => {
    expect(parseReschedule('Марк тепер вт 17:00 чт 18:00')).toEqual({ name: 'марк', slots: [{ day: 2, time: 1020 }, { day: 4, time: 1080 }] });
    expect(parseReschedule('Марк тепер молодець')).toBeNull();
    expect(parseExtra('додай Марку урок у суботу о 12')).toEqual({ name: 'марку', day: 6, time: 720 });
    expect(parseExtra('додай Олі урок пт 15:30')).toEqual({ name: 'олі', day: 5, time: 930 });
  });
  it('move', () => {
    expect(parseMove('Перенеси Марка з вівторка на четвер о 17')).toMatchObject({ name: 'марка', fromDay: 2, toDay: 4, time: 1020 });
    expect(parseMove('перенеси Олю на пт 15:30')).toMatchObject({ name: 'олю', fromDay: null, toDay: 5, time: 930 });
    expect(parseMove('перенеси Соню на середу')).toMatchObject({ name: 'соню', fromDay: null, toDay: 3, time: null });
  });
  it('absent and paid', () => {
    expect(parseAbsent("у п'ятницю мене не буде")).toEqual({ wd: 5 });
    expect(parseAbsent('мене нема в середу')).toEqual({ wd: 3 });
    expect(parseAbsent('завтра мене не буде')).toEqual({ offset: 1 });
    expect(parseAbsent('що в мене в середу')).toBeNull();
    expect(parseAbsent('Марка нема у вівторок')).toBeNull();
    expect(parseAbsent("У Марка в п'ятницю не буде уроку")).toBeNull();
    expect(parsePaid('Марк заплатив 4000')).toEqual({ name: 'марк', n: 4000 });
    expect(parseAdjust('Марк мінус 3')).toEqual({ name: 'марк', op: 'мінус', n: 3 });
    expect(parseAdjust('Марк баланс 5')).toEqual({ name: 'марк', op: 'баланс', n: 5 });
    expect(parseNote('Марк помітка: 7 клас, НМТ')).toEqual({ name: 'марк', note: '7 клас, НМТ' });
    expect(parseNote('Марк помітка')).toEqual({ name: 'марк', note: '' });
    expect(parsePrice('Марк ціна 500')).toEqual({ name: 'марк', price: 500 });
    expect(parsePaid('Марк заплатив 8')).toEqual({ name: 'марк', n: 8 });
    expect(parsePaid('Соня оплатила за 4')).toEqual({ name: 'соня', n: 4 });
  });
  it('names in any case', () => {
    const l = [{ name: 'Марк' }, { name: 'Оля' }, { name: 'Соня' }, { name: 'Даня' }];
    expect(matchName(l, 'Марка')?.name).toBe('Марк');
    expect(matchName(l, 'олю')?.name).toBe('Оля');
    expect(matchName(l, 'Соню')?.name).toBe('Соня');
    expect(matchName(l, 'Петра')).toBeNull();
    expect(matchName([{ name: 'Марк Петренко' }, { name: 'Оля К.' }], 'Марка')?.name).toBe('Марк Петренко');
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
