<div align="center">

<img src="public/cats/kadet.png" width="120" alt="Дзвоник">

# Дзвоник — Telegram-бот для репетиторів

**Розклад уроків, нагадування учням, переноси й облік оплати в одному Telegram-боті з Mini App.**
Безкоштовний, з відкритим кодом, розгортається на безкоштовному тарифі Cloudflare за 10 хвилин.

[![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg)](LICENSE)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-F38020?logo=cloudflare&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Telegram Mini App](https://img.shields.io/badge/Telegram-Bot%20%2B%20Mini%20App-26A5E4?logo=telegram&logoColor=white)
![Tests](https://img.shields.io/badge/tests-136%20passing-brightgreen)

**Українська** · [English](README.md)

[Скріншоти](#скріншоти) · [Можливості](#можливості) · [Встановлення](#встановлення) · [Безпека](#безпека) · [Архітектура](#архітектура)

</div>

---

Дзвоник замінює репетитору зошит із розкладом, нагадування в месенджерах і таблицю з оплатами. Репетитор пише боту звичайними словами (`Марк, вт чт 16:00, 450`), а бот сам нагадує учням про урок, домовляється про переноси, рахує, хто скільки заплатив, і показує все в Mini App прямо в Telegram.

## Скріншоти

| Сьогодні | Тиждень | Місяць | Учні |
|:-:|:-:|:-:|:-:|
| <img src="docs/screenshots/today.png" width="200" alt="Екран «Сьогодні»: уроки дня, запити на перенос"> | <img src="docs/screenshots/week.png" width="200" alt="Розклад на тиждень"> | <img src="docs/screenshots/month.png" width="200" alt="Календар місяця"> | <img src="docs/screenshots/students.png" width="200" alt="Список учнів"> |

| Гроші | Статистика | Нагадування в чаті |
|:-:|:-:|:-:|
| <img src="docs/screenshots/money.png" width="200" alt="Облік оплат і боргів"> | <img src="docs/screenshots/stats.png" width="200" alt="Статистика і котячі рівні"> | <img src="docs/screenshots/chat.png" width="200" alt="Нагадування учню в Telegram"> |

> У Mini App є демо-режим із тестовими даними: відкрий `https://<твій-воркер>/app/?demo` у браузері.

## Можливості

### Для репетитора
- **Розклад словами, без форм.** `Марк, вт чт 16:00, 450`, `перенеси Марка з вівторка на четвер о 17`, `у п'ятницю мене не буде`, `Марк заплатив 8`.
- **Імпорт розкладу з нотаток.** Встав увесь розклад одним повідомленням: бот покаже, кого розпізнав, і додасть усіх після підтвердження. Без LLM, звичайний парсер.
- **Облік оплати в уроках.** Баланс кожного учня, боржники, нагадування про оплату однією кнопкою, заробіток за місяць.
- **Ранковий і вечірній підсумок.** Зранку: уроки дня, запити на перенос, борги. Увечері: позначити «не відбувся» чи «учня не було».
- **Робочі години на кожен день**, різна тривалість уроків, вихідні, разові уроки, учні без постійного часу.
- **Пари**: двоє учнів на одному уроці, кожен платить за себе або один рахунок на двох.
- **Вільні вікна.** Урок скасували — запропонуй час іншим учням; хто перший натисне, того й вікно.
- **Дні народження, приватні нотатки про учнів, статистика, експорт у CSV.**

### Для учнів і батьків
- Підключення за посиланням, без реєстрації.
- Нагадування за день і за годину до уроку.
- Перенос уроку самостійно: учень обирає новий час лише з вільних годин репетитора і до крайнього терміну.
- «Мої уроки» в Mini App: розклад, серія уроків без пропусків, рівні від «Кошеняти» до «Верховного Котяри».

### Правила, які гарантує код
1. Вільна година = робочі години мінус уроки мінус уже запропоновані години.
2. Запропонована година тримається, поки на запит не відповіли.
3. Старий час у силі до підтвердження іншою стороною.
4. Перенос разовий, постійний розклад не змінюється.
5. Після крайнього терміну учень сам не переносить.
6. Скасований урок не рахується; про пізнє скасування вирішує репетитор.

## Встановлення

Потрібні: Node.js 20+, акаунт Cloudflare (безкоштовний), бот від [@BotFather](https://t.me/BotFather).

```bash
git clone https://github.com/Denys-Naumenko/dzvonyk.git
cd dzvonyk
npm install
npx wrangler login
npx wrangler d1 create dzvonyk
```

У `wrangler.toml` встав `database_id` з виводу попередньої команди і свою адресу воркера в `PUBLIC_URL`. Далі:

```bash
npm run db:init                          # створює таблиці в D1
npx wrangler secret put BOT_TOKEN        # токен від @BotFather
npx wrangler secret put WEBHOOK_SECRET   # будь-який довгий випадковий рядок
npm run deploy
```

Один раз відкрий `https://<твій-воркер>/setup?key=<WEBHOOK_SECRET>`: це підключає вебхук і кнопку Mini App. Готово, напиши боту `/start`.

### Конфігурація

| Змінна | Де | Опис |
|---|---|---|
| `BOT_TOKEN` | secret | Токен бота від @BotFather |
| `WEBHOOK_SECRET` | secret | Перевіряє, що запити приходять від Telegram; також ключ для `/setup` |
| `PUBLIC_URL` | `[vars]` | Адреса воркера, звідси віддаються Mini App і картинки |
| `BOT_USERNAME` | `[vars]`, необов'язково | Ім'я бота без @, щоб посилання учням не залежали від `getMe` |

Нагадування працюють через Cron Trigger раз на 10 хвилин (`[triggers]` у `wrangler.toml`). Час — київський.

### Оновлення бази

Якщо вже розгорнута стара версія, перед деплоєм нового коду виконай міграції через `npx wrangler d1 execute dzvonyk --remote --command "..."`, кожен рядок окремо. Помилка «duplicate column» означає, що колонка вже є.

<details>
<summary>Міграції</summary>

```sql
ALTER TABLE tutors ADD COLUMN hours TEXT;
ALTER TABLE students ADD COLUMN dur INTEGER;
ALTER TABLE students ADD COLUMN icon TEXT DEFAULT '';
ALTER TABLE lessons ADD COLUMN dur INTEGER;
UPDATE lessons SET dur = (SELECT t.dur FROM tutors t WHERE t.id = lessons.tutor_id) WHERE dur IS NULL;
ALTER TABLE students ADD COLUMN pair INTEGER;
ALTER TABLE students ADD COLUMN pair_mode TEXT;
ALTER TABLE students ADD COLUMN bday TEXT;
ALTER TABLE lessons ADD COLUMN pair INTEGER;
ALTER TABLE lessons ADD COLUMN cant INTEGER DEFAULT 0;
ALTER TABLE moves ADD COLUMN agreed TEXT DEFAULT '';
CREATE INDEX IF NOT EXISTS lessons_pair ON lessons(pair, start_ts);
CREATE TABLE IF NOT EXISTS offers(id INTEGER PRIMARY KEY AUTOINCREMENT, tutor_id INTEGER NOT NULL, ts INTEGER NOT NULL, gap INTEGER NOT NULL, status TEXT DEFAULT 'open', sid INTEGER, kind TEXT, dur INTEGER, move_id INTEGER, created INTEGER);
CREATE INDEX IF NOT EXISTS offers_tutor ON offers(tutor_id, status, ts);
ALTER TABLE payments ADD COLUMN kind TEXT;
CREATE INDEX IF NOT EXISTS regular_student ON regular(student_id);
```

</details>

## Безпека

- **Вебхук.** `/tg` приймає лише запити із заголовком `X-Telegram-Bot-Api-Secret-Token`, що дорівнює `WEBHOOK_SECRET`. Чужі запити отримують 403.
- **Mini App.** Кожен запит до `/api/*` несе `initData` від Telegram. Воркер перевіряє його HMAC-SHA256 підпис токеном бота і відкидає дані, старші за 24 години. Без підпису — 401.
- **Доступ до даних.** Репетитор бачить лише своїх учнів і уроки, учень — лише свої. Перевірка є на кожній дії, а не лише в інтерфейсі.
- **Секрети.** `BOT_TOKEN` і `WEBHOOK_SECRET` зберігаються як Cloudflare secrets, у репозиторії їх немає. Порівняння секретів — за сталий час.
- **SQL.** Усі значення від користувача передаються в D1 через параметри (`?`), а не вставляються в текст запиту.
- **Посилання для учнів** містять випадковий 12-символьний код.
- **`/setup`** працює лише з `?key=<WEBHOOK_SECRET>`.
- **Дані** живуть лише у твоїй базі D1 у твоєму акаунті Cloudflare. Репетитор може будь-коли вивантажити все командою `/export`.

Знайшов вразливість? Див. [SECURITY.md](SECURITY.md).

## Архітектура

Без власного сервера і без залежностей у рантаймі: один Cloudflare Worker, база D1 (SQLite), статичний Mini App на чистому JS.

```
Telegram ──webhook──▶ Worker /tg ──▶ bot.ts ──▶ core.ts ──▶ D1
Mini App ──initData─▶ Worker /api ─▶ api.ts ───┘
Cron (10 хв) ───────▶ Worker ──────▶ нагадування, підсумки
```

| Файл | Що робить |
|---|---|
| `src/logic.ts` | Розбір тексту, пошук вільних годин, імпорт розкладу. Чисті функції |
| `src/core.ts` | Розклад, переноси, оплата, cron |
| `src/bot.ts` | Чат і кнопки |
| `src/api.ts` | API для Mini App з перевіркою підпису Telegram `initData` |
| `src/stats.ts` | Статистика й рівні. Чисті функції |
| `src/time.ts` | Київський час |
| `public/app/` | Mini App і демо-режим |
| `schema.sql` | Схема бази |

## Розробка

```bash
npm run dev                 # локальний воркер
npm test                    # юніт-тести (vitest)
npm run typecheck           # tsc --noEmit
npm run e2e                 # повний сценарій на локальному воркері з підставним Telegram
node scripts/e2e-chat.mjs   # імпорт, експорт, підсумки
```

Issues і пул-реквести вітаються.

## Ліцензія

[MIT](LICENSE)
