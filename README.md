# OpsCraft

A workspace for DevOps, SRE and system administrators: tasks, notes, runbooks, documentation and
tables you fill in like Excel, with incidents, alerts and changes next to them. Self-hosted, one
container plus Postgres, no telemetry. The interface is in Uzbek, English and Russian.

![Sign-in page under the aurora](docs/screenshots/login.webp)

[Start it](#start-it) · [Telegram](#telegram) · [Sending alerts](#sending-alerts) ·
[Production](./DEPLOYMENT.md) · [Licence](#licence)

| | |
| --- | --- |
| ![Overview](docs/screenshots/overview.png) | ![The same in the light theme](docs/screenshots/overview-light.png) |
| **Overview.** What needs somebody now, then your own work | **Light theme.** Or follow the system |
| ![A runbook being carried out](docs/screenshots/runbook.png) | ![Tasks on a board](docs/screenshots/tasks.png) |
| **Runbooks.** Steps become a checklist with a record | **Tasks.** Board, priorities, deadlines |
| ![A table of servers](docs/screenshots/table.png) | ![A guide with a diagram](docs/screenshots/document.png) |
| **Tables.** Filled in like Excel, opens `.xlsx` | **Documents.** Pictures, code, versions |
| ![Notes with a pasted screenshot](docs/screenshots/notes.png) | ![Switching sections on and off](docs/screenshots/sections.png) |
| **Notes.** Paste a screenshot, tick things off | **Control panel.** Sections on and off, per role |

<details>
<summary>An incident, and the phone view</summary>

![An open incident with its timeline](docs/screenshots/incident.png)

<img src="docs/screenshots/phone.png" alt="Tasks on a phone" width="320">

</details>

## What is in it

| Section | What it does |
| --- | --- |
| **Tasks** | A board with priorities, deadlines and an assignee. Follow-ups of an incident land here |
| **Notes** | Write first, sort later. Paste a screenshot straight into the text, tick steps off, turn a note into a task. Private until you share it |
| **Reminders** | Private, one-off or repeating, also through Telegram |
| **Runbooks** | Markdown with versions and ready templates for DevOps, SRE and SysAdmin. Every `- [ ] step` becomes a checklist that records who did what and when |
| **Documents** | Guides, instructions and references in folders, with a table of contents, pictures, versions and a print view |
| **Tables** | Type, Tab, Enter, copy and paste to and from Excel, undo, pictures in cells, sums. Opens and saves `.xlsx` and `.csv` |
| **Files** | Shared pictures and files with a link to put anywhere |
| **Services** | What you run, its state and what depends on it. Optional public status page |
| **Incidents** | SEV1 to SEV4, timeline, linked incidents, files, root cause and follow-ups |
| **Alerts** | From Prometheus Alertmanager, Grafana, Zabbix or any script. Repeats are folded together and nobody's alert is forgotten: it escalates |
| **Changes** | Plan, rollback, risk, approval by a second person, a calendar |
| **Reports** | Time to acknowledge and resolve, noisiest alerts, downtime per service, CSV export |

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
4. **Control panel, Integrations**: connect Telegram and the monitoring.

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
2. *Control panel, Integrations*: paste the token, optionally add a team channel, send a test message.
3. Everybody links their own account under *My settings, Telegram* and picks what they want to hear about.

Alerts arrive with a button to acknowledge them. No public address is needed: the console asks
Telegram for updates itself. The bot answers only linked accounts, and only in private chats.

## Sending alerts

Create a source under *Control panel, Integrations*, copy its token, then:

```bash
curl -X POST https://ops.example.com/api/ingest \
  -H "authorization: Bearer oda_…" -H "content-type: application/json" \
  -d '{"title":"Disk 92% full on db-1","severity":"warning","key":"disk-db-1","service":"postgres-main"}'
```

`key` identifies the problem: sending it again adds to the same alert, and `"status":"resolved"`
closes it. Alertmanager, Grafana and Zabbix are understood in their own formats.

Without an escalation policy an alert goes to everybody who can take it at once, and to the
administrators again after 15 minutes. Policies are set in the same place.

## Scripting the rest

Each person can create API tokens under *My settings, Security*. A token has its owner's permissions,
or only the reading half of them.

```bash
curl -H "authorization: Bearer odk_…" https://ops.example.com/api/tasks
```

Every section is backed by a JSON endpoint of the same name under `/api`: `tasks`, `notes`,
`reminders`, `runbooks`, `documents`, `sheets`, `files`, `services`, `incidents`, `alerts`, `changes`,
and `search`. `GET` lists, `POST` creates, `PATCH` and `DELETE` work on `/api/<name>/<id>`. Rows of a
table are under `/api/sheets/<id>/rows`. Errors are `{ "error": "…" }` with a matching status code.
Approving a change also needs `seen`, the `updatedAt` of the version you read. Also:

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | 200 while the database answers, otherwise 503. No sign-in |
| `GET /api/metrics` | Prometheus text format, `Authorization: Bearer $METRICS_TOKEN` |
| `GET /api/export/<name>` | CSV |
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
| `STATUS_PAGE_PUBLIC` | `true` | `false` removes the public `/status` page |

## How it is built

Next.js 16 (App Router, React 19), PostgreSQL 17 with Drizzle, Tailwind CSS 4, Zod, three.js. No queue
and no Redis: rate limits, the scheduler lock and sessions live in Postgres, so several app containers
can run side by side and exactly one of them runs the schedule. Files live in Postgres too, so one
backup holds everything.

```
src/app/(app)/      one folder per page
src/app/api/        route handlers
src/components/     interface
src/lib/ops/        alerts, escalation, changes, runbooks, services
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
feathers are the steps of a runbook. Unbounded for page titles, Onest for text, JetBrains Mono for
figures and code; all three carry Cyrillic. Colour is reserved for state. The light itself is a WebGL scene of about a thousand thin lines on the sign-in
page and above the overview; three.js is loaded after the page and only there. It draws a single frame
under `prefers-reduced-motion`, lowers its resolution or stops on slow machines, and can be calmed or
switched off for the workspace or for one person. Dark is the default; light and "like the system" are
in *My settings*.

Keyboard: `Ctrl K` or `/` searches. `Shift` with D, T, N, R, X, I opens the overview, tasks, notes,
runbooks, tables and a new incident.

## Licence

[MIT](./LICENSE). Use it, change it, run it at work. Bugs and ideas go to
[Issues](https://github.com/ikhtiyor-kobilov/opsdeck/issues); leave tokens, addresses and logs with
personal data out of them.
