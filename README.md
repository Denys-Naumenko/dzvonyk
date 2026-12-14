<div align="center">

<img src="public/cats/kadet.png" width="120" alt="Dzvonyk">

# Dzvonyk — Telegram bot for tutors

**Lesson scheduling, student reminders, rescheduling and payment tracking in one Telegram bot with a Mini App.**
Free and open source. Deploys to the Cloudflare free tier in about 10 minutes.

[![CI](https://github.com/Denys-Naumenko/dzvonyk/actions/workflows/ci.yml/badge.svg)](https://github.com/Denys-Naumenko/dzvonyk/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg)](LICENSE)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-F38020?logo=cloudflare&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Telegram Mini App](https://img.shields.io/badge/Telegram-Bot%20%2B%20Mini%20App-26A5E4?logo=telegram&logoColor=white)

[English](README.md) · **[Українська](README.uk.md)**

[Screenshots](#screenshots) · [Features](#features) · [Setup](#setup) · [Security](#security) · [Architecture](#architecture)

</div>

---

Dzvonyk ("little bell" in Ukrainian) replaces a private tutor's paper schedule, reminder messages and payment spreadsheet. The tutor writes to the bot in plain words (`Марк, вт чт 16:00, 450` — "Mark, Tue Thu 16:00, 450"), and the bot reminds students about lessons, negotiates reschedules, keeps track of who has paid, and shows everything in a Mini App inside Telegram.

> **Language:** the bot and the Mini App speak Ukrainian, and the text parser understands Ukrainian. Times are in Kyiv time.

## Screenshots

| Today | Week | Month | Students |
|:-:|:-:|:-:|:-:|
| <img src="docs/screenshots/today.png" width="200" alt="Today: lessons of the day and reschedule requests"> | <img src="docs/screenshots/week.png" width="200" alt="Weekly schedule"> | <img src="docs/screenshots/month.png" width="200" alt="Month calendar"> | <img src="docs/screenshots/students.png" width="200" alt="Student list"> |

| Money | Stats | Reminder in chat |
|:-:|:-:|:-:|
| <img src="docs/screenshots/money.png" width="200" alt="Payments and debts"> | <img src="docs/screenshots/stats.png" width="200" alt="Stats and cat levels"> | <img src="docs/screenshots/chat.png" width="200" alt="Lesson reminder in Telegram"> |

The Mini App has a demo mode with sample data: open `https://<your-worker>/app/?demo` in any browser.

## Features

### For tutors
- **Schedule in plain words, no forms.** Add students, move lessons, take a day off, record payments, all by typing a sentence.
- **Import a timetable from notes.** Paste the whole schedule in one message; the bot shows whom it recognised and adds everyone after you confirm. A plain parser, no LLM.
- **Prepaid-lesson accounting.** Balance per student, debtors list, one-tap payment reminders, monthly earnings.
- **Morning and evening digests.** Morning: today's lessons, reschedule requests, debts. Evening: mark lessons as cancelled or as a no-show.
- **Working hours per weekday**, per-student lesson length, days off, one-off lessons, students without a fixed time who book lessons themselves.
- **Pair lessons**: two students in one lesson, each paying separately or one shared bill.
- **Free slot offers.** When a lesson is cancelled, offer the slot to other students; the first to tap gets it.
- **Birthdays, private notes on students, statistics, CSV export.**

### For students and parents
- Join with a link, no sign-up.
- Reminders a day and an hour before the lesson.
- Self-service rescheduling: pick a new time only from the tutor's free hours, before the tutor's deadline.
- "My lessons" in the Mini App: schedule, attendance streak, levels from "Kitten" to "Supreme Big Cat".

### Rules the code guarantees
1. A free hour = working hours minus lessons minus hours already offered.
2. An offered hour is held until the request is answered.
3. The old time stands until the other side confirms the new one.
4. A reschedule is one-off; the regular schedule doesn't change.
5. After the deadline a student can't reschedule alone.
6. A cancelled lesson isn't billed; the tutor decides about late cancellations.

## Setup

You need Node.js 20+, a free Cloudflare account and a bot token from [@BotFather](https://t.me/BotFather).

```bash
git clone https://github.com/Denys-Naumenko/dzvonyk.git
cd dzvonyk
npm install
npx wrangler login
npx wrangler d1 create dzvonyk
```

In `wrangler.toml`, put the `database_id` printed by the last command and your worker's address in `PUBLIC_URL`. Then:

```bash
npm run db:init                          # create the tables in D1
npx wrangler secret put BOT_TOKEN        # token from @BotFather
npx wrangler secret put WEBHOOK_SECRET   # any long random string
npm run deploy
```

Open `https://<your-worker>/setup?key=<WEBHOOK_SECRET>` once: it registers the webhook and the Mini App menu button. Done — send `/start` to your bot.

### Configuration

| Variable | Where | Purpose |
|---|---|---|
| `BOT_TOKEN` | secret | Bot token from @BotFather |
| `WEBHOOK_SECRET` | secret | Proves requests come from Telegram; also the key for `/setup` |
| `PUBLIC_URL` | `[vars]` | Worker address the Mini App and images are served from |
| `BOT_USERNAME` | `[vars]`, optional | Bot username without @, so student links don't depend on `getMe` |

Reminders run from a Cron Trigger every 10 minutes (`[triggers]` in `wrangler.toml`).

### Upgrading an existing database

If an older version is already deployed, run the migrations from [README.uk.md](README.uk.md#оновлення-бази) before deploying new code.

## Security

- **Webhook.** `/tg` accepts only requests whose `X-Telegram-Bot-Api-Secret-Token` header matches `WEBHOOK_SECRET`; anything else gets 403.
- **Mini App.** Every `/api/*` request carries Telegram `initData`. The worker verifies its HMAC-SHA256 signature with the bot token and rejects data older than 24 hours. Unsigned requests get 401.
- **Authorisation.** A tutor sees only their own students and lessons, a student only their own. Every action is checked on the server, not just hidden in the UI.
- **Secrets.** `BOT_TOKEN` and `WEBHOOK_SECRET` live in Cloudflare secrets, never in the repository. Secrets are compared in constant time.
- **SQL.** All user input reaches D1 through bound parameters (`?`), never through string concatenation.
- **Student invite links** carry a random 12-character code.
- **`/setup`** works only with `?key=<WEBHOOK_SECRET>`.
- **Data** stays in your own D1 database in your own Cloudflare account. A tutor can download everything at any time with `/export`.

Found a vulnerability? See [SECURITY.md](SECURITY.md).

## Architecture

No server to run and no runtime dependencies: one Cloudflare Worker, a D1 (SQLite) database and a static vanilla-JS Mini App.

```
Telegram ──webhook──▶ Worker /tg ──▶ bot.ts ──▶ core.ts ──▶ D1
Mini App ──initData─▶ Worker /api ─▶ api.ts ───┘
Cron (10 min) ──────▶ Worker ──────▶ reminders, digests
```

| File | What it does |
|---|---|
| `src/logic.ts` | Text parsing, free-hour search, timetable import. Pure functions |
| `src/core.ts` | Schedule, reschedules, payments, cron |
| `src/bot.ts` | Chat and buttons |
| `src/api.ts` | Mini App API with Telegram `initData` verification |
| `src/stats.ts` | Statistics and levels. Pure functions |
| `src/time.ts` | Kyiv time |
| `public/app/` | Mini App and demo mode |
| `schema.sql` | Database schema |

## Development

```bash
npm run dev                 # local worker
npm test                    # unit tests (vitest)
npm run typecheck           # tsc --noEmit
npm run e2e                 # full scenario on a local worker with a fake Telegram
node scripts/e2e-chat.mjs   # import, export, digests
```

Issues and pull requests are welcome.

## License

[MIT](LICENSE)
