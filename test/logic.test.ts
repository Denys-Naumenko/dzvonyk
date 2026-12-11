import { describe, expect, it } from 'vitest';
import { checkHours, firstOverlap, freeSlots, hoursOf, ICONS, matchName, matchNames, parseTimetable, okIcon, overlaps, parseDuration, parseAbsent, parseAdjust, parsePrice, parseNote, parseDay, parseExtra, parseMove, parsePaid, parseReschedule, parseStudent, parseTime, pairNames, parsePair, parseUnpair, readBday, isBday, parseBirthday, parseWindow } from '../src/logic';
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
  it('day-one fixes: money with spaces, absence in other words, longer names', () => {
    expect(parsePaid('Марк заплатив 4 000')).toEqual({ name: 'марк', n: 4000 });
    expect(parsePaid('Марк заплатив 4\u00a0000 грн')).toEqual({ name: 'марк', n: 4000, money: true });
    expect(parsePaid('Марк заплатив 4к')).toEqual({ name: 'марк', n: 4000, money: true });
    expect(parsePaid('Марк заплатив 4 тис')).toEqual({ name: 'марк', n: 4000, money: true });
    expect(parsePaid('Марк заплатив 20 грн')).toEqual({ name: 'марк', n: 20, money: true });
    expect(parsePaid('Марк заплатив 8 уроків')).toEqual({ name: 'марк', n: 8, lessons: true });
    expect(parsePaid('Марія К заплатила 3')).toEqual({ name: 'марія к', n: 3 });
    expect(parseAbsent('завтра я не буду')).toEqual({ offset: 1 });
    expect(parseAbsent('у мене в пт вихідний')).toEqual({ wd: 5 });
    expect(parseAbsent('я не працюю в пятницю')).toEqual({ wd: 5 });
    expect(parseAbsent('Марк завтра вихідний')).toBeNull();
    expect(parsePair('пара Марія К і Оля')).toEqual(['марія к', 'оля']);
    expect(parseMove('перенеси Марію К на четвер о 17')).toMatchObject({ name: 'марію к', toDay: 4, time: 1020 });
    expect(parseTimetable('вт/чт 16:00 Марк 450\nпт 10:00 Оля')!.items[0].slots).toEqual([{ day: 2, time: 960 }, { day: 4, time: 960 }]);
    const l = [{ id: 1, name: 'Марія К' }, { id: 2, name: 'Марія П' }, { id: 3, name: 'Марк' }, { id: 4, name: 'Марк Петренко' }];
    expect(matchNames(l, 'Марія').map((x) => x.id)).toEqual([1, 2]);
    expect(matchNames(l, 'марію п').map((x) => x.id)).toEqual([2]);
    expect(matchNames(l, 'Марк').map((x) => x.id)).toEqual([3]);
    expect(matchNames(l, 'Марка').map((x) => x.id)).toEqual([3, 4]);
    expect(matchNames(l, '#4').map((x) => x.id)).toEqual([4]);
    expect(matchName(l, 'Марка')).toBeNull();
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

describe('lesson length', () => {
  it('reads an optional length when adding a student', () => {
    expect(parseStudent('Марк, вт чт 16:00, 450, 90 хв')).toEqual({ name: 'Марк', slots: [{ day: 2, time: 960 }, { day: 4, time: 960 }], price: 450, dur: 90 });
    expect(parseStudent('Оля, вт 16:00 чт 17:30, 500, 45хв')?.dur).toBe(45);
    expect(parseStudent('Оля, пт 15, 500 грн, 120 хвилин')).toMatchObject({ price: 500, dur: 120 });
    expect(parseStudent('Марк, вт 16:00, 450')?.dur).toBeUndefined();
    expect(parseStudent('Марк, вт 16:00, 90 хв')).toBeNull();
    expect(parseStudent('Марк, вт 16:00, 450, 90')).toBeNull();
  });
  it('reads a new length for one student', () => {
    expect(parseDuration('Марк тривалість 90')).toEqual({ name: 'марк', dur: 90 });
    expect(parseDuration('Олі тривалість: 45 хв')).toEqual({ name: 'олі', dur: 45 });
    expect(parseDuration('Марк тривалість')).toBeNull();
    expect(parseDuration('Марк ціна 500')).toBeNull();
  });
  it('lessons clash only when their real intervals meet', () => {
    const H = 3600000;
    expect(overlaps(0, 90, 60 * 60000, 60)).toBe(true); // 16:00-17:30 and 17:00-18:00
    expect(overlaps(0, 60, H, 60)).toBe(false); // back to back
    expect(overlaps(H, 60, 0, 90)).toBe(true); // order does not matter
    expect(overlaps(0, 45, 45 * 60000, 120)).toBe(false);
    expect(overlaps(30 * 60000, 30, 0, 120)).toBe(true); // one inside the other
  });
  it('finds the first overlap among lessons of different lengths', () => {
    const m = 60000;
    expect(firstOverlap([{ ts: 0, dur: 60 }, { ts: 60 * m, dur: 90 }, { ts: 150 * m, dur: 30 }])).toBeNull();
    expect(firstOverlap([{ ts: 150 * m, dur: 30 }, { ts: 0, dur: 90 }, { ts: 60 * m, dur: 60 }])).toEqual({ ts: 60 * m, dur: 60 });
    // A long lesson that covers two later ones is caught at its neighbour.
    expect(firstOverlap([{ ts: 0, dur: 120 }, { ts: 30 * m, dur: 30 }, { ts: 90 * m, dur: 30 }])).toEqual({ ts: 30 * m, dur: 30 });
  });
});

describe('free slots with real lengths', () => {
  const ds = localToUtc(2026, 12, 15, 0);
  const at = (h: number, m = 0) => ds + (h * 60 + m) * 60000;
  it('a 90-minute lesson blocks the hour after it', () => {
    const free = freeSlots({ dayStart: ds, workStart: 15 * 60, workEnd: 19 * 60, dur: 60, busy: [{ ts: at(16), dur: 90 }], now: ds, step: 30 });
    expect(free).toEqual([at(15), at(17, 30), at(18)]);
  });
  it('a long new lesson does not fit before a short busy one', () => {
    const free = freeSlots({ dayStart: ds, workStart: 15 * 60, workEnd: 19 * 60, dur: 90, busy: [{ ts: at(17), dur: 30 }], now: ds, step: 30 });
    expect(free).toEqual([at(15), at(15, 30), at(17, 30)]); // 16:00 and 16:30 would run into 17:00
  });
  it('a bare number is a lesson as long as the new one, as before', () => {
    expect(freeSlots({ dayStart: ds, workStart: 15 * 60, workEnd: 18 * 60, dur: 60, busy: [at(16)], now: ds }))
      .toEqual(freeSlots({ dayStart: ds, workStart: 15 * 60, workEnd: 18 * 60, dur: 60, busy: [{ ts: at(16), dur: 60 }], now: ds }));
  });
});

describe('working hours per day', () => {
  it('falls back to the global hours', () => {
    const h = hoursOf(null, 540, 1260);
    expect(Object.keys(h)).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    expect(h[3]).toEqual([540, 1260]);
    expect(hoursOf('not json', 600, 1200)[7]).toEqual([600, 1200]);
  });
  it('keeps days off and per-day hours', () => {
    const h = hoursOf(JSON.stringify({ 1: [420, 1320], 6: null, 7: null }), 540, 1260);
    expect(h[1]).toEqual([420, 1320]);
    expect(h[2]).toEqual([540, 1260]);
    expect(h[6]).toBeNull();
    expect(h[7]).toBeNull();
  });
  it('accepts only sane hours from the Mini App', () => {
    const week = { 1: [540, 1260], 2: [540, 1260], 3: [540, 1260], 4: [540, 1260], 5: [600, 1080], 6: null, 7: null };
    expect(checkHours(week)).toEqual(week);
    expect(checkHours({ ...week, 1: [400, 1260] })).toBeNull(); // before 07:00
    expect(checkHours({ ...week, 1: [540, 1330] })).toBeNull(); // after 22:00
    expect(checkHours({ ...week, 1: [900, 600] })).toBeNull(); // end before start
    expect(checkHours({ ...week, 1: [541, 1260] })).toBeNull(); // not a 5-minute mark
    expect(checkHours({ ...week, 1: '9-18' })).toBeNull();
    const { 7: _, ...six } = week;
    expect(checkHours(six)).toBeNull(); // every day is required
    expect(checkHours({ 1: null, 2: null, 3: null, 4: null, 5: null, 6: null, 7: null })).toBeNull(); // at least one working day
    expect(checkHours([1, 2])).toBeNull();
  });
  it('free slots follow the hours of the day', () => {
    const ds = localToUtc(2026, 12, 15, 0);
    expect(freeSlots({ dayStart: ds, workStart: 420, workEnd: 540, dur: 60, busy: [], now: 0, step: 60 })).toEqual([ds + 420 * 60000, ds + 480 * 60000]);
  });
});

describe('icons', () => {
  it('only the fixed set or nothing', () => {
    expect(ICONS.length).toBeGreaterThanOrEqual(20);
    expect(ICONS.every((i) => i.length <= 8)).toBe(true);
    expect(okIcon('🐱')).toBe(true);
    expect(okIcon('')).toBe(true);
    expect(okIcon('<b>')).toBe(false);
    expect(okIcon('🐱🐱')).toBe(false);
    expect(okIcon(5)).toBe(false);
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

describe('pairs, birthdays, windows', () => {
  it('pair names', () => {
    expect(pairNames('Марк і Оля')).toEqual(['Марк', 'Оля']);
    expect(pairNames('Марк+Оля')).toEqual(['Марк', 'Оля']);
    expect(pairNames('Марк та Оля')).toEqual(['Марк', 'Оля']);
    expect(pairNames('Марк')).toBeNull();
    expect(parsePair('пара Марк і Оля')).toEqual(['марк', 'оля']);
    expect(parsePair('Марк і Оля')).toBeNull();
    expect(parseUnpair('розпарувати Марк')).toBe('марк');
    expect(parseUnpair('розпарувати')).toBeNull();
  });
  it('birthdays', () => {
    expect(readBday('14.03')).toBe('03-14');
    expect(readBday('14.03.2012')).toBe('2012-03-14');
    expect(readBday('31.02')).toBeNull();
    expect(readBday('29.02')).toBe('02-29');
    expect(isBday('02-29', 2027, 2, 28)).toBe(true);
    expect(isBday('02-29', 2028, 2, 28)).toBe(false);
    expect(isBday('2012-03-14', 2026, 3, 14)).toBe(true);
    expect(isBday(null, 2026, 3, 14)).toBe(false);
    expect(parseBirthday('Марк день народження 14.03')).toEqual({ name: 'марк', bday: '03-14' });
    expect(parseBirthday('Марк день народження прибрати')).toEqual({ name: 'марк', bday: '' });
    expect(parseBirthday('Марк заплатив 4')).toBeNull();
  });
  it('windows', () => {
    expect(parseWindow('вікно ср 17:00')).toMatchObject({ day: 3, time: 1020 });
    expect(parseWindow('вільне вікно завтра о 17')).toMatchObject({ offset: 1, time: 1020 });
    expect(parseWindow('вікно')).toBeNull();
  });
});
