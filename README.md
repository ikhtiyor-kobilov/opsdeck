# OpsDeckBook

**Self-hosted, Dockerized operations console** — runbook library, incident command, service
catalogue, on-call rotations and a full audit trail in one containerised application.

No SaaS, no telemetry, no outbound calls. Everything lives in your own Postgres.

---

## Why OpsDeckBook

Teams keep their operational knowledge in wikis that nobody reads during an outage. OpsDeckBook
turns that knowledge into something *executable*: a runbook is a document **and** a guided
checklist, an incident is a timeline you can command, and every action is auditable.

| Capability | What you get |
| --- | --- |
| **Mission control** | MTTA / MTTR, 14-day incident volume, live incident timers, on-call status, service health strip |
| **Runbook library** | Markdown authoring, versioned revisions, tags, categories, service ownership, search across body content |
| **Guided executions** | Any `- [ ] step` in a runbook becomes a live checklist run with progress, completion and abort tracking |
| **Incident command** | Severity ladder (SEV1–4), status flow (open → investigating → identified → monitoring → resolved), responder timeline, live elapsed timers |
| **Postmortems** | Impact, root cause, resolution fields plus follow-up action items with owners, priorities and due dates |
| **Service catalogue** | Tiering, ownership, paging channel, repo/dashboard/log links, health posture, runbook coverage & incident history |
| **On-call** | Rotations (primary / secondary / escalation), live coverage, coverage-gap detection, upcoming schedule |
| **Audit trail** | Every declaration, status change, run, publish and access change with actor + timestamp |
| **Access control** | `admin` / `editor` / `viewer` roles, scrypt-hashed passwords, TOTP 2FA with recovery codes, opaque hashed sessions, per-IP login rate limiting |

---

## Tech stack

- **Next.js 16** (App Router, React 19, server components for reads, REST route handlers for writes)
- **PostgreSQL 17** + **Drizzle ORM** (typed schema, SQL migrations applied at container boot)
- **Tailwind CSS v4** design tokens, custom keyframe animation system, `prefers-reduced-motion` safe
- **Self-hosted fonts** (`@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono`) — no Google Fonts requests
- **Zod** validation on every mutating endpoint
- Zero runtime dependencies on external services

---

> Going live? Follow **[DEPLOYMENT.md](./DEPLOYMENT.md)** — an ordered production
> checklist plus a candid list of current limitations.

## Quick start (Docker)

```bash
cp .env.example .env          # set POSTGRES_PASSWORD and admin credentials
docker compose up -d --build
docker compose logs -f app    # migrations apply automatically on boot
open http://localhost:3000
```

First boot creates **one** workspace administrator from `OPSDECK_ADMIN_EMAIL` /
`OPSDECK_ADMIN_PASSWORD` plus the RBAC matrix. Nothing else is seeded — no sample users, services,
runbooks or incidents. Production starts empty and every record comes from your team.

> Rotate the bootstrap password immediately after the first login (Profile → password).

### Docker-less local development

```bash
npm install
export DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/app_db
npx drizzle-kit push        # apply the schema
npm run dev                 # http://localhost:3000
```

### Building the image manually

`` bash
docker build -t opsdeckbook:1.0.0 .
docker run --rm -p 3000:3000 \
  -e DATABASE_URL=postgresql://user:pass@host:5432/opsdeckbook \
  opsdeckbook:1.0.0
```

The image is a three-stage build (`deps` → `builder` → `runner`):

- final image contains only the Next.js **standalone** server bundle plus `pg`,
- runs as the non-root `opsdeck` user (uid 1001),
- applies `drizzle/*.sql` migrations through `scripts/migrate.mjs` before starting `server.js`,
- exposes a `HEALTHCHECK` against `/api/health`.

---

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | — (required) | Postgres connection string |
| `APP_URL` | `http://localhost:3000` | Public base URL used for metadata |
| `APP_PORT` | `3000` | Host port published by compose |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `opsdeck` / `opsdeck` / `opsdeckbook` | compose database credentials |
| `METRICS_TOKEN` | — (unset) | Bearer token that allows Prometheus to scrape `/api/metrics` |
| `OPSDECK_ADMIN_EMAIL` | `admin@opsdeckbook.io` | Workspace admin created on first boot (empty DB only) |
| `OPSDECK_ADMIN_PASSWORD` | `opsdeckbook` | Bootstrap admin password — change it right after the first login |

---

## Repository layout

```
src/
  app/
    (app)/                 authenticated console (shell + all pages)
      page.tsx             mission control dashboard
      runbooks/            library, detail, editor, new
      incidents/           list, declare, incident room
      services/            catalogue + service detail
      oncall/ activity/ team/
    api/                   REST surface (auth, runbooks, incidents, runs,
                           services, oncall, team, action-items, search, health)
    login/                 authentication screen
  components/              shell, UI primitives, editors, consoles (client)
  db/                      Drizzle schema + pooled client
  lib/                     auth, queries, validation, markdown renderer, bootstrap
docker/                    migrate.mjs, healthcheck.mjs, entrypoint.sh
drizzle/                   generated SQL migrations (applied on boot)
Dockerfile / docker-compose.yml / .env.example
```

---

## REST API

All endpoints require a session cookie except `POST /api/auth/login` and `GET /api/health`.
Write endpoints require the `editor` or `admin` role; user management requires `admin`.

```
GET    /api/health                          liveness + schema/bootstrap status
GET    /api/metrics                         Prometheus gauges (session or METRICS_TOKEN)
GET    /robots.txt                          disallow everything (private console)

POST   /api/auth/login                      { email, password } → session cookie
POST   /api/auth/logout
GET    /api/auth/session                    current user
PATCH  /api/auth/password                   rotate own password (revokes other sessions)
GET    /api/auth/sessions                   list own active sessions
DELETE /api/auth/sessions                   sign out every other device
PATCH  /api/profile                         name, team, timezone, avatar accent

GET    /api/webhooks                        admin · list registered webhooks
POST   /api/webhooks                        admin · register { name, url, events, secret? }
PUT    /api/webhooks                        admin · update / pause
POST   /api/webhooks/:id                    admin · send a signed test delivery
DELETE /api/webhooks/:id                    admin · remove

GET    /api/runbooks?q&status&service       list / search
POST   /api/runbooks                        create (title, body, status, serviceId, tags…)
PATCH  /api/runbooks/:id                    update → creates a new revision
DELETE /api/runbooks/:id                    admin only

POST   /api/runs                            { runbookId, incidentId? } → guided run
PATCH  /api/runs/:id                        { stepIndex, done } | { status }

GET    /api/incidents?status&severity&q
POST   /api/incidents                       declare an incident
GET    /api/incidents/:id                   incident + timeline + actions + runs
PATCH  /api/ineidents/:id                   status / severity / postmortem fields
POST   /api/incidents/:id/updates           responder update (+ optional status change)

POST   /api/action-items                    follow-up action
PATCH  /api/action-items/:id                toggle / edit
DELETE /api/action-items/:id

GET    /api/services                        catalogue with health counters
POST   /api/services · PATCH /api/services/:id · DELETE /api/services/:id

GET    /api/oncall                          live + upcoming shifts
POST   /api/oncall · DELETE /api/oncall/:id

GET    /api/team                            members (admin)
POST   /api/team · PATCH /api/team/:id · DELETE /api/team/:id

GET    /api/search?q=                       global search (runbooks, incidents, services)
```

Example — declare an incident from CI or a chatbot:

```bash
curl -X POST https://ops.internal/api/incidents \
  -H 'content-type: application/json' \
  -b 'opsdeck_session=<token>' \
  -d '{"title":"Checkout 5xx spike","severity":"sev2","serviceId":1}'
```

---

## Design system

- **Palette** — near-black navy canvas (`#05070e`), cyan signal accent (`#22d3ee`), violet secondary,
  rose/amber/orange severity ladder, emerald for healthy states.
- **Type** — Inter Variable for UI, JetBrains Mono for all operational data (refs, timers, labels).
- **Motion** — staggered fade-ups, panel lift on hover, breathing status dots, scan-line on active
  SEV1, shimmer skeletons, pop-in dialogs. All animation is disabled under
  `prefers-reduced-motion: reduce`.
- **Console affordances** — ⌘K / Ctrl-K command palette with global search, collapsible sidebar,
  live UTC clock, skeleton loading states, keyboard-navigable results.

---

## Operations notes

- **Migrations** — `drizzle/` holds the SQL; `scripts/migrate.mjs` applies unapplied files inside a
  tracking table (`opsdeckbook_migrations`) transactionally before the server boots. Generate new
  ones after editing `src/db/schema.ts`:
  ```bash
  npx drizzle-kit generate --dialect=postgresql --schema=./src/db/schema.ts --out=./drizzle
  ```
- **Backups** — `docker compose exec db pg_dump -U opsdeck opsdeckbook > backup.sql`
- **Upgrades** — pull the new image and `docker compose up -d`; migrations run automatically.
- **TLS** — put a reverse proxy in front (a commented Caddy service is included in
  `docker-compose.yml`) or terminate TLS at your load balancer.
- **Health** — `GET /api/health` returns database status, bootstrap state, latency and uptime;
  the Docker `HEALTHCHECK` and compose both use it.
- **Security** — `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` and
  `Permissions-Policy` headers are set in `next.config.ts`; sessions are httpOnly, `sameSite=lax`
  and `secure` in production.

---

## Licence

MIT — fork it, host it, make it yours.
