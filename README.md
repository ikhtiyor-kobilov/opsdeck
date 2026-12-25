# OpsCraft

An operations console for DevOps, SRE and system administrators: alerts, incidents and on-call,
monitoring and SLOs, a service catalogue, deployments and changes, inventory and backups, with runbooks
and documentation next to them. Self-hosted, one container plus Postgres, no telemetry. The interface is in Uzbek, English and Russian.

![Sign-in page under the aurora](docs/screenshots/login.webp)

[Start it](#start-it) · [Telegram](#telegram) · [Sending alerts](#sending-alerts) ·
[Connecting servers and pipelines](#connecting-servers-and-pipelines) ·
[Production](./DEPLOYMENT.md) · [Licence](#licence)

| | |
| --- | --- |
| ![Overview](docs/screenshots/overview.webp) | ![The same in the light theme](docs/screenshots/overview-light.webp) |
| **Overview.** What needs somebody now, worst first | **Light theme.** Or follow the system |
| ![Services with state and readiness](docs/screenshots/services.webp) | ![Dependency map](docs/screenshots/map.webp) |
| **Services.** State worked out, not typed in | **Dependency map.** Who breaks when this breaks |
| ![On-call schedules](docs/screenshots/oncall.webp) | ![An SLO with its error budget](docs/screenshots/slo.webp) |
| **On-call.** Rotations, overrides, uncovered hours | **SLO.** Error budget and burn rate |
| ![Deployments and DORA figures](docs/screenshots/deployments.webp) | ![Backup jobs](docs/screenshots/backups.webp) |
| **Deployments.** What runs where, DORA figures | **Backups.** RPO, 3-2-1, restore tests |
| ![A runbook being carried out](docs/screenshots/runbook.webp) | ![Switching sections on and off](docs/screenshots/sections.webp) |
| **Runbooks.** Steps become a checklist with a record | **Control panel.** Sections on and off, per role |

<details>
<summary>An incident, and the phone view</summary>

![An open incident with its timeline](docs/screenshots/incident.webp)

<img src="docs/screenshots/phone.webp" alt="Overview on a phone" width="320">

</details>

## What is in it

| Section | What it does |
| --- | --- |
| **Alerts** | From the console's own checks and from Prometheus Alertmanager, Grafana, Zabbix or any script. Repeats are folded together and an unanswered alert escalates |
| **Incidents** | SEV1 to SEV4, timeline, who is on duty, what else is affected, which deployments went out shortly before, follow-ups. **Postmortems** are written on the incident and can be published only with a root cause |
| **On-call** | Schedules in layers, any time zone, overrides, hours nobody covers, load per person. An alert goes to whoever is on duty for that service |
| **Services** | Catalogue with owner, tier, links and dependencies. State is worked out from incidents, monitors and alerts, and the probable cause upstream is named. A nine-point readiness score shows what is missing. Optional public status page |
| **Monitoring** | HTTP, TCP, TLS certificate, DNS, and heartbeats for cron jobs. 90 days of uptime |
| **SLO** | Counted from a monitor or from your own request counts. Multi-window burn-rate alerts |
| **Changes** | Plan, rollback, risk, approval by a second person, a calendar |
| **Deployments** | Reported by the pipeline. What version runs where, and the five DORA figures |
| **Tasks** | A board with priorities, deadlines and an assignee. Personal **reminders** are a tab of it |
| **Inventory** | Servers, databases, network devices, licences: end of support, patches, duplicate addresses. Machines can report themselves |
| **Backups** | Did it run, is it inside the RPO, is there an off-site and an immutable copy, and when was it last restored |
| **Runbooks** | Markdown with versions and templates. Every `- [ ] step` becomes a checklist that records who did what and when |
| **Documents** | Guides in folders, with versions and a print view. **Notes**, **tables** filled in like Excel and **files** are tabs of it |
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

Without any further setting, a monitor that fails, a certificate near its end, a burning
error budget and a late backup open an alert. A service with an on-call schedule pages the
person on duty twice and then everybody. The alert closes when its cause is gone.

## Connecting servers and pipelines

Each page shows the command with your address in it. In short:

```bash
# Heartbeat: the last line of a cron job. Silence opens an alert.
curl -fsS -m 10 --retry 3 https://ops.example.com/api/ping/odh_…

# Backup result, with the token of that job
curl -fsS https://ops.example.com/api/ingest/backup -H "authorization: Bearer odb_…" \
  -H "content-type: application/json" -d '{"status":"success","sizeBytes":73400320,"durationSeconds":41}'

# Deployment. The same externalId again updates the row, so report the start and the end.
curl -fsS https://ops.example.com/api/deployments -H "authorization: Bearer $OPSCRAFT_TOKEN" \
  -H "content-type: application/json" \
  -d '{"service":"payments-api","version":"v2.4.1","status":"succeeded","externalId":"ci-8812"}'
```

| Endpoint | Token | Purpose |
| --- | --- | --- |
| `GET` or `POST /api/ping/<token>` | In the address | A job ran. `?status=fail` reports a failure at once |
| `POST /api/ingest/backup` | Of the backup job | Result of one backup |
| `POST /api/deployments` | API token | Start or end of a deployment |
| `POST /api/assets/report` | API token | Facts about a machine, from cron or Ansible |
| `POST /api/slos/<id>/events` | API token | `{"good": 9987, "total": 10000}` |

An API token has the rights of its owner, so give pipelines an account of their own with the role
*Engineer*. The endpoint for SLO events needs *Lead engineer*.

## Scripting the rest

Each person can create API tokens under *My settings, Security*. A token has its owner's permissions,
or only the reading half of them.

```bash
curl -H "authorization: Bearer odk_…" https://ops.example.com/api/tasks
```

Every section is backed by a JSON endpoint of the same name under `/api`: `tasks`, `notes`,
`reminders`, `runbooks`, `documents`, `sheets`, `files`, `services`, `incidents`, `alerts`, `changes`,
`oncall`, `monitors`, `slos`, `deployments`, `assets`, `backups` and `search`. `GET` lists, `POST` creates, `PATCH` and `DELETE` work on `/api/<name>/<id>`. Rows of a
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
| `OUTBOUND_BLOCKED_NETWORKS` | empty | Networks monitors and webhooks must not reach, `10.20.0.0/16,192.168.7.0/24` |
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
src/lib/ops/        alerts, on-call, monitors, SLOs, deployments, inventory, backups, services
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

Keyboard: `Ctrl K` or `/` searches. `Shift` with D, T, N, R, X, I opens the overview, tasks, notes,
runbooks, tables and a new incident.

## Licence

[MIT](./LICENSE). Use it, change it, run it at work. Bugs and ideas go to
[Issues](https://github.com/ikhtiyor-kobilov/opsdeck/issues); leave tokens, addresses and logs with
personal data out of them.
