# OpsCraft

A workspace for DevOps, SRE and system administrators: tasks and reminders, runbooks and instructions,
documents, notes, tables filled in like Excel, pictures and files. Self-hosted, one container plus
Postgres, no telemetry. The interface is in Uzbek, English and Russian.

![Sign-in page under the aurora](docs/screenshots/login.webp)

[Start it](#start-it) · [Telegram](#telegram) · [Scripting](#scripting) ·
[Production](./DEPLOYMENT.md) · [Licence](#licence)

| | |
| --- | --- |
| ![Overview](docs/screenshots/overview.webp) | ![The same in the light theme](docs/screenshots/overview-light.webp) |
| **Overview.** Your tasks and reminders, and what has changed | **Light theme.** Or follow the system |
| ![Task board](docs/screenshots/tasks.webp) | ![A runbook being carried out](docs/screenshots/runbook.webp) |
| **Tasks.** Priorities, deadlines, an assignee | **Runbooks.** Steps become a checklist with a record |
| ![Documents](docs/screenshots/documents.webp) | ![A table](docs/screenshots/table.webp) |
| **Documents.** Guides, instructions and references in folders | **Tables.** Filled in like Excel, imported and exported |

<details>
<summary>Control panel, and the phone view</summary>

![Switching sections on and off](docs/screenshots/sections.webp)

<img src="docs/screenshots/phone.webp" alt="Overview on a phone" width="320">

</details>

## What is in it

| Section | What it does |
| --- | --- |
| **Tasks** | A board with priorities, deadlines and an assignee. Personal **reminders** are a tab of it |
| **Runbooks** | Markdown with versions and templates. Every `- [ ] step` becomes a checklist that records who did what and when |
| **Documents** | Guides in folders, with versions and a print view |
| **Notes** | Quick notes with pictures, private or shared with the team |
| **Tables** | Filled in like Excel, with import from and export to `.xlsx` |
| **Files** | Shared pictures and files, up to 10 MB each |

**Any section can be switched off**, for everybody or for single roles, under *Control panel,
Sections*. Nothing is deleted: switch it on again and everything is where it was.

## Two places for settings

| | *Control panel* (administrators) | *My settings* (everybody) |
| --- | --- | --- |
| What | Sections, all records, people and roles, integrations, workspace defaults, audit trail | Profile, look and density, own menu, start page, Telegram, password and two-step sign-in |
| For whom | The whole workspace | Only you |

Administrators can list and delete every record from *Control panel, Records*, and hand notes,
documents and tables over to somebody else. The one limit is deliberate: somebody else's private note
or document can be deleted there, but not read.

## Start it

You need Git and Docker with Compose v2 (`docker compose version`).

```bash
git clone https://github.com/ikhtiyor-kobilov/opsdeck.git opscraft
cd opscraft
cp .env.example .env     # set POSTGRES_PASSWORD, OPSCRAFT_ADMIN_EMAIL, OPSCRAFT_ADMIN_PASSWORD
docker compose up -d --build
docker compose logs -f app
```

`POSTGRES_PASSWORD` becomes part of a URL, so use letters and digits only.

Open http://localhost:3000 and sign in with the administrator from `.env`. The first screen is in
Uzbek: English and Russian are at the bottom of the sign-in page. The database starts empty.
A sensible order for the first hour:

1. **Control panel, Sections**: switch off what you do not need.
2. **Control panel, Team**: one account per person. The password you give is temporary and has to be
   replaced at the first sign-in.
3. **Runbooks**: start from a template.
4. **Control panel, Integrations**: connect Telegram.

For production follow [DEPLOYMENT.md](./DEPLOYMENT.md).

To update later: `git pull && docker compose up -d --build`. Migrations run on their own; make a backup
first ([DEPLOYMENT.md](./DEPLOYMENT.md#5-upgrades)).

### Without Docker

Node.js 22 or newer and PostgreSQL 17, with an empty database called `app_db`:

```bash
npm ci
export DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/app_db
npm run db:migrate
npm run dev
```

If `OPSCRAFT_ADMIN_PASSWORD` is not set, a random password is printed once in the log.

## Telegram

1. Create a bot with [@BotFather](https://t.me/BotFather) and copy its token.
2. *Control panel, Integrations*: paste the token.
3. Everybody links their own account under *My settings, Telegram* and picks what they want to hear about.

A task arrives with a button to mark it done, and a line sent to the bot can be saved as a task or a note.
No public address is needed: the console asks Telegram for updates itself. The bot answers only linked accounts, and only in
private chats.

## Scripting

Each person can create API tokens under *My settings, Security*. A token has its owner's permissions,
or only the reading half of them.

```bash
curl -H "authorization: Bearer odk_…" https://ops.example.com/api/tasks
```

Every section is backed by a JSON endpoint of the same name under `/api`: `tasks`, `notes`,
`reminders`, `runbooks`, `documents`, `sheets`, `files` and `search`. `GET` lists, `POST` creates, `PATCH` and
`DELETE` work on `/api/<name>/<id>`. A list comes 300 records at a time together with `total` and `pages`;
`?page=2` gives the next part. Rows of a table are under `/api/sheets/<id>/rows`. Errors are `{ "error": "…" }` with a matching status code.
Also:

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | 200 while the database answers, otherwise 503. No sign-in |
| `GET /api/metrics` | Prometheus text format, `Authorization: Bearer $METRICS_TOKEN` |
| `GET /api/export/<name>` | CSV of `tasks`, `runbooks` or `activity` |
| `POST /api/cron/reminders` | Runs the scheduler once, for hosts that put the process to sleep |

Outgoing webhooks carry `x-opscraft-signature`; the integrations page shows how to check it.

## Settings of the server

All of them are listed with comments in [.env.example](./.env.example). The ones worth knowing:

| Variable | Default | |
| --- | --- | --- |
| `APP_URL` | `http://localhost:3000` | Address people open. Used in links sent to Telegram and webhooks |
| `OPSCRAFT_TIMEZONE` | `UTC` | Zone given to new accounts |
| `SESSION_IDLE_MINUTES` | `720` | Sign-out after inactivity |
| `TRUST_PROXY` | `false` | Set to `true` behind one reverse proxy, otherwise all visitors share one login limit |
| `OPSCRAFT_INSECURE_COOKIES` | `false` | `true` only for plain HTTP inside a trusted network |
| `OUTBOUND_BLOCKED_NETWORKS` | empty | Networks webhooks must not reach, `10.20.0.0/16,192.168.7.0/24` |
| `OUTBOUND_ALLOW_LOOPBACK` | `false` | `true` lets them reach the console's own loopback |

## How it is built

Next.js 16 (App Router, React 19), PostgreSQL 17 with Drizzle, Tailwind CSS 4, Zod, three.js. No queue
and no Redis: rate limits, the scheduler lock and sessions live in Postgres, so several app containers
can run side by side and exactly one of them runs the schedule. Files live in Postgres too, so one
backup holds everything.

```
src/app/(app)/      one folder per page
src/app/api/        route handlers
src/components/     interface
src/lib/ops/        tasks, runbook templates, search, outgoing requests
src/lib/knowledge/  notes, documents, tables, files
src/lib/sections.ts the sections that can be switched on and off
src/lib/dictionary/ texts in three languages
src/lib/scene/      the WebGL aurora
src/db/schema.ts    tables
drizzle/            SQL migrations, applied when the container starts
docker/             entrypoint, migrations, health check, backups, Caddy
scripts/smoke.mjs   end-to-end check of a running server
```

```bash
npm run lint && npm run typecheck && npm test   # before every commit
npm run db:generate                             # after changing src/db/schema.ts
node scripts/smoke.mjs http://localhost:3000 <email> <password>
```

`src/lib/dictionaries.test.ts` fails when the interface asks for a text that does not exist or when a
text is no longer used.

### Look

Neutral graphite and one accent taken from the green of northern light. The mark is a falcon whose three
feathers are the steps of a runbook. IBM Plex Sans for text, IBM Plex Mono for figures and code; both
carry Cyrillic. Colour is reserved for state. The light itself is a WebGL scene of folded curtains on
the sign-in page and above the overview; three.js is loaded after the page and only there. It draws a single frame
under `prefers-reduced-motion`, lowers its resolution or stops on slow machines, and can be calmed or
switched off for the workspace or for one person. Dark is the default; light and "like the system" are
in *My settings*.

Keyboard: `Ctrl K` or `/` searches. `Shift` with D, T, N or R opens the overview, tasks, notes or runbooks.

## Licence

[MIT](./LICENSE). Use it, change it, run it at work. Bugs and ideas go to
[Issues](https://github.com/ikhtiyor-kobilov/opsdeck/issues); leave tokens, addresses and logs with
personal data out of them.
