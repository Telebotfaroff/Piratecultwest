# Piratecultwest

Node.js backend foundation for the Piratecultwest Telegram catalog platform.

## Current status

- [x] Phase 0: project foundation, configuration, logging, health endpoint, deployment-neutral setup.
- [x] Phase 1: SQLite migrations, central database layer, authenticated internal API, initial users/videos/bots/settings schema.
- [ ] Phase 2 onward: Telegram admin bot, indexer, delivery workers, policies, catalog website, backups, premium/referrals.

This is an incremental build. Do not deploy production traffic until secrets, persistent storage, and operational settings are configured.

## Requirements

- Node.js 22 or newer
- npm
- A persistent writable directory for SQLite in production

## Setup

```sh
npm install
cp .env.example .env
```

Set `INTERNAL_API_TOKEN` in `.env` to a long random secret. Never commit `.env`.

Run locally:

```sh
npm run dev

# In another process, after setting ADMIN_BOT_TOKEN and ADMIN_TELEGRAM_IDS:
npm run start:admin
```

Run checks:

```sh
npm run check
npm test
```

The server listens on `0.0.0.0:3000` by default. `GET /health` checks the process and SQLite connection.

## Internal API

All routes under `/internal/v1` require:

```
Authorization: Bearer YOUR_INTERNAL_API_TOKEN
```

Initial routes:

- `GET /health` — process and SQLite health.
- `GET /internal/v1/videos?q=...` — search indexed video metadata.
- `POST /internal/v1/videos` — insert/update an archive message record.
- `POST /internal/v1/users` — create/update a Telegram user record.
- `GET /internal/v1/admin/summary` — basic operational counts.

The first admin bot scaffold supports `/start`, `/admin`, and `/status`. It is owner-restricted using `ADMIN_TELEGRAM_IDS` and reads status from the internal API. Feature-management commands are not implemented yet.

This API is for trusted bots/workers only. Do not call it directly from browser JavaScript. A separate public catalog API will be designed for Cloudflare later.

## SQLite and deployment

SQLite is authoritative. All bot processes must call this backend; they must not maintain independent database copies. The database uses WAL mode, foreign keys, a busy timeout, and versioned migrations.

Mount persistent storage and set `DB_PATH` to a file on that storage before production use. The hosting provider is not yet selected. Do not put the SQLite database on an ephemeral filesystem.

## Security

- Use a unique, high-entropy `INTERNAL_API_TOKEN`; rotate it if exposed.
- Keep Telegram bot tokens and provider credentials in environment variables, not source control or SQLite settings.
- Keep the SQLite file private.
- The internal video API contains private Telegram archive references; never expose its responses publicly.
- Public website access must use a separate allow-listed catalog projection.

See [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md) for the full architecture, phase gates, and open decisions.
