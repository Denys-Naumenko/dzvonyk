import { describe, expect, it } from 'vitest';
import { csvCell, parseImportPrices, parseStudent, parseTimetable, plural, toCsv } from '../src/logic';

const names = (t: ReturnType<typeof parseTimetable>) => t!.items.map((x) => x.name);
const of = (t: ReturnType<typeof parseTimetable>, name: string) => t!.items.find((x) => x.name === name)!;

describe('timetable import', () => {
  it('days as headers with several students per line', () => {
    const t = parseTimetable('Пн: 9:00 Марк, 10:30 Оля (500), 16 Соня\nВт: 15:00 Лев 90хв\nСб 10-11 Іра');
    expect(names(t)).toEqual(['Марк', 'Оля', 'Соня', 'Лев', 'Іра']);
    expect(of(t, 'Оля')).toEqual({ name: 'Оля', slots: [{ day: 1, time: 630 }], price: 500 });
    expect(of(t, 'Марк').price).toBeUndefined();
    expect(of(t, 'Соня').slots).toEqual([{ day: 1, time: 960 }]);
    expect(of(t, 'Лев').dur).toBe(90);
    expect(of(t, 'Іра')).toMatchObject({ slots: [{ day: 6, time: 600 }], dur: 60 });
    expect(t!.bad).toEqual([]);
  });
  it('one student per line, name first', () => {
    const t = parseTimetable('Марк пн ср 16:00 450\nОля вт 17 чт 18:30 500');
    expect(t!.items).toEqual([
      { name: 'Марк', slots: [{ day: 1, time: 960 }, { day: 3, time: 960 }], price: 450 },
      { name: 'Оля', slots: [{ day: 2, time: 1020 }, { day: 4, time: 1110 }], price: 500 },
    ]);
  });
  it('groups one student across days and shapes, mixed in one message', () => {
    const t = parseTimetable('Пн: 9:00 Марк 450\nМарк чт 16:00\nСр\n17.30 Оля 500 грн');
    expect(of(t, 'Марк')).toEqual({ name: 'Марк', slots: [{ day: 1, time: 540 }, { day: 4, time: 960 }], price: 450 });
    expect(of(t, 'Оля').slots).toEqual([{ day: 3, time: 1050 }]);
  });
  it('a day alone on a line applies to the lines under it', () => {
    const t = parseTimetable('Понеділок\n9.00 Марк 450\n10-30 Оля 500 грн\nСереда\n16:00-17:30 Марк');
    expect(of(t, 'Марк')).toEqual({ name: 'Марк', slots: [{ day: 1, time: 540 }, { day: 3, time: 960 }], price: 450, dur: 90 });
    expect(of(t, 'Оля').slots).toEqual([{ day: 1, time: 630 }]);
  });
  it('dashes, commas, class notes, "1,5 год"', () => {
    const t = parseTimetable('ПН - Марк 16:00 - 450 грн\nСР - Марк 16:00\nПТ - Оля (7 клас) 17.00, 1,5 год, 600');
    expect(of(t, 'Марк').slots).toEqual([{ day: 1, time: 960 }, { day: 3, time: 960 }]);
    expect(of(t, 'Оля')).toEqual({ name: 'Оля', slots: [{ day: 5, time: 1020 }], price: 600, dur: 90 });
  });
  it('several days on one header, semicolons, "з 10 до 11", price per hour', () => {
    const t = parseTimetable('вт, чт: 15 Діана 400; 16:30 Максим 450 грн/год\nсб з 10 до 11 Тарас 500');
    expect(of(t, 'Діана')).toEqual({ name: 'Діана', slots: [{ day: 2, time: 900 }, { day: 4, time: 900 }], price: 400 });
    expect(of(t, 'Максим').price).toBe(450);
    expect(of(t, 'Тарас')).toEqual({ name: 'Тарас', slots: [{ day: 6, time: 600 }], price: 500, dur: 60 });
  });
  it('full day names, two-word names and lengths in words', () => {
    const t = parseTimetable('Анна-Марія середа 18:00 1 год 500\nСофійка пʼятниця 9:00 півтори години 700\nвівторок 12:00 Іван Петренко 45 хв 300');
    expect(of(t, 'Анна-Марія')).toEqual({ name: 'Анна-Марія', slots: [{ day: 3, time: 1080 }], price: 500, dur: 60 });
    expect(of(t, 'Софійка')).toMatchObject({ slots: [{ day: 5, time: 540 }], dur: 90 });
    expect(of(t, 'Іван Петренко')).toEqual({ name: 'Іван Петренко', slots: [{ day: 2, time: 720 }], price: 300, dur: 45 });
  });
  it('a time without minutes written with a dash: 9-00, 14-30', () => {
    const t = parseTimetable('пн 9-00 Марк\nчт 14-30 Оля');
    expect(of(t, 'Марк').slots).toEqual([{ day: 1, time: 540 }]);
    expect(of(t, 'Оля').slots).toEqual([{ day: 4, time: 870 }]);
  });
  it('days written after the time; lowercase names get a capital letter', () => {
    const t = parseTimetable('марк 16:00 пн ср 450\nоля 17 пт');
    expect(of(t, 'Марк').slots).toEqual([{ day: 1, time: 960 }, { day: 3, time: 960 }]);
    expect(of(t, 'Оля').slots).toEqual([{ day: 5, time: 1020 }]);
  });
  it('a day inside a time-first line starts the next student', () => {
    const t = parseTimetable('Пт: 9:00 Марк, сб 10:30 Оля (500)\nНд 12:00 Іра');
    expect(of(t, 'Марк').slots).toEqual([{ day: 5, time: 540 }]);
    expect(of(t, 'Оля')).toEqual({ name: 'Оля', slots: [{ day: 6, time: 630 }], price: 500 });
  });
  it('several students on one line without commas', () => {
    const t = parseTimetable('Пн 9:00 Марк 10:30 Оля 12:00 Іван Петренко\nЧт 9:00 Марк');
    expect(names(t)).toEqual(['Марк', 'Оля', 'Іван Петренко']);
    expect(of(t, 'Марк').slots).toEqual([{ day: 1, time: 540 }, { day: 4, time: 540 }]);
  });
  it('lines it cannot read are reported, the rest is kept', () => {
    const t = parseTimetable('Розклад:\nпн 16 Марк\nвт 17 Оля\nмама Олі просила вт 18\n5 Іра\nпт Соня');
    expect(names(t)).toEqual(['Марк', 'Оля']);
    expect(t!.bad).toEqual(['Розклад:', 'мама Олі просила вт 18', '5 Іра', 'Соня']);
  });
  it('emoji and the Apple "Скоро буду!" for сб do not break it', () => {
    const t = parseTimetable('🗓 Скоро буду! 11:00 Марк 🎸 400\n📚 Нд 12:00 Оля');
    expect(of(t, 'Марк')).toEqual({ name: 'Марк', slots: [{ day: 6, time: 660 }], price: 400 });
    expect(of(t, 'Оля').slots).toEqual([{ day: 7, time: 720 }]);
  });
  it('rejects what is not a timetable', () => {
    expect(parseTimetable('пн 16:00 Марк 450')).toBeNull(); // one line: the old single add handles it
    expect(parseTimetable('Марк заплатив 8\nОля заплатила 4')).toBeNull();
    expect(parseTimetable('перенеси Марка на четвер о 17\nперенеси Олю на пт о 18')).toBeNull();
    expect(parseTimetable('привіт\nяк справи')).toBeNull();
    expect(parseTimetable('у п\'ятницю мене не буде\nзавтра мене нема о 16')).toBeNull();
    expect(parseTimetable('Марк 16:00 450\nОля 17:00 500')).toBeNull(); // no weekday anywhere
    expect(parseTimetable('пн\nвт')).toBeNull(); // days without times
  });
  it('implausible hours and prices are not guessed', () => {
    const t = parseTimetable('пн 3:00 Марк\nвт 16:00 Оля 50\nср 16:00 Лев 450\nчт 25:00 Іра');
    expect(names(t)).toEqual(['Лев']);
    expect(t!.bad.length).toBe(3);
  });
  it('the old one-line format is not a timetable for the importer to steal', () => {
    // The bot runs the importer only when no line parses the old way; these stay with parseStudent.
    expect(parseStudent('Марк, вт чт 16:00, 450')).not.toBeNull();
    expect(parseStudent('Пн: 9:00 Марк, 10:30 Оля (500)')).toBeNull();
  });
});

describe('import prices', () => {
  const ns = ['Марк', 'Іван Петренко'];
  it('one number for everyone', () => {
    expect(parseImportPrices('450', ns)).toEqual({ all: 450 });
    expect(parseImportPrices('450 грн', ns)).toEqual({ all: 450 });
  });
  it('per student, names in any case', () => {
    expect(parseImportPrices('Марку 450, Іван Петренко 500', ns)).toEqual({ each: { Марк: 450, 'Іван Петренко': 500 } });
    expect(parseImportPrices('Марк: 450\nІван - 500', ns)).toEqual({ each: { Марк: 450, 'Іван Петренко': 500 } });
  });
  it('other messages are not prices', () => {
    expect(parseImportPrices('Марк заплатив 10', ns)).toBeNull();
    expect(parseImportPrices('8', ns)).toBeNull();
    expect(parseImportPrices('Оля 450', ns)).toBeNull();
    expect(parseImportPrices('Тиждень', ns)).toBeNull();
  });
});

describe('csv and words', () => {
  it('quotes and neutralises formulas', () => {
    expect(csvCell('Марк')).toBe('Марк');
    expect(csvCell('пн 16:00, чт 17:00')).toBe('пн 16:00, чт 17:00');
    expect(csvCell('a"b;c')).toBe('"a""b;c"');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell(-2)).toBe('-2');
    expect(toCsv([['a', 1], ['b', null]])).toBe('a;1\r\nb;\r\n');
  });
  it('plural forms', () => {
    expect(plural(1, ['урок', 'уроки', 'уроків'])).toBe('1 урок');
    expect(plural(3, ['урок', 'уроки', 'уроків'])).toBe('3 уроки');
    expect(plural(11, ['урок', 'уроки', 'уроків'])).toBe('11 уроків');
    expect(plural(22, ['урок', 'уроки', 'уроків'])).toBe('22 уроки');
  });
});

describe('pairs in a timetable', () => {
  it('«Марк і Оля» and «Марк+Оля» become one pair item, other «і» still joins days', () => {
    const a = parseTimetable('Марк і Оля вт 16:00 450\nСоня вт і чт 17:00 300')!;
    expect(a.items[0]).toMatchObject({ name: 'Марк і Оля', pair: ['Марк', 'Оля'], price: 450 });
    expect(a.items[1].pair).toBeUndefined();
    expect(a.items[1].slots).toHaveLength(2);
    const b = parseTimetable('ВТ: 10:00 Лев+Ліна, 11:00 Яна\nЧТ: 12:00 Ян');
    expect(b!.items[0]).toMatchObject({ name: 'Лев і Ліна', pair: ['Лев', 'Ліна'] });
  });
});
