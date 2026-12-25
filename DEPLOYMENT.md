# Running OpsCraft in production

## 1. Before the first start

- [ ] Copy `.env.example` to `.env` and `chmod 600 .env`.
- [ ] `POSTGRES_PASSWORD`: `openssl rand -hex 24`. Use letters and digits only, it becomes part of a URL.
- [ ] `OPSCRAFT_ADMIN_EMAIL` and a strong `OPSCRAFT_ADMIN_PASSWORD`. They matter only while the users
      table is empty.
- [ ] `APP_URL`: the `https://` address people will open.
- [ ] `OPSCRAFT_TIMEZONE`, for example `Asia/Tashkent`.
- [ ] `METRICS_TOKEN` and `CRON_TOKEN` if you use those endpoints: `openssl rand -hex 32`.

## 2. TLS

Session cookies are marked `Secure`, so sign-in needs HTTPS (localhost is the exception).

**Bundled Caddy.** Point the DNS name at the host, open ports 80 and 443, set `SITE_ADDRESS` and
`TRUST_PROXY=true`, then add `--profile tls` to the start command. The certificate is automatic. For an
internal name without public DNS, put your own certificate into `docker/Caddyfile`.

**Your own proxy.** Forward to port 3000, set `X-Forwarded-For`, and set `TRUST_PROXY=true`. Block direct
access to port 3000, or anyone can forge that header.

**No TLS inside an isolated network.** `OPSCRAFT_INSECURE_COOKIES=true`. Passwords then cross the network
in the clear.

## 3. Start

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml --profile tls up -d --build
docker compose ps            # db, app and backup should become healthy
curl -fsS https://ops.example.com/api/health
```

The overlay runs the app as a non-root user on a read-only filesystem without capabilities, limits CPU
and memory, rotates logs, keeps Postgres off the network and starts the backup service.

On a database you can throw away, check the whole system end to end:

```bash
node scripts/smoke.mjs http://localhost:3000 <email> <password> --full
```

Without `--full` the script cleans up after itself.

## 4. Backups

The `backup` service writes `./backups/opscraft-<time>.sql.gz` every 24 hours, checks that each dump is
complete, keeps 14 days and turns unhealthy when the newest file is overdue. **Copy that folder to
another machine.** `BACKUP_S3_BUCKET` works only with an image that contains the `aws` CLI.

```bash
make backup                                             # one more, right now
make restore FILE=backups/opscraft-20260101-020000.sql.gz
```

`make restore` replaces the current data. It stops the app, restores in a single transaction (all or
nothing) and starts the app again. Practise it once before you need it.

The dump covers every schema, uploaded files included. The Telegram bot token and two-step secrets are
in there as well, so treat dumps as secrets.

## 5. Upgrades

```bash
make backup
git pull
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Migrations run when the container starts, each file in its own transaction. If one fails the container
does not start and the database stays at the last good step. There are no down migrations: to go back,
restore the dump and start the old version.

**From 3.0 to 4.0:** the console now holds tasks, reminders, runbooks, documents, notes, tables and files.
Services, incidents, alerts, on-call, monitoring, SLOs, changes, deployments, inventory, backup tracking,
reports and the public status page are gone.

> Before you upgrade, make sure nothing depends on OpsCraft for paging. Alertmanager, Grafana, Zabbix and
> cron jobs that report to `/api/ingest` or `/api/ping` get 404 from now on, and nobody is told. Point them
> somewhere else first.

- Take a backup, and stop every old container before the new one starts: version 3 does not run on the new
  schema.
- Nothing is dropped. Migration `0014` moves the tables into a schema called `retired_ops`, where they stay
  readable with `psql` and stay in the backup. Links to them from tasks, runbooks, runs and reminders are in
  `retired_ops.task_links`, `runbook_links`, `run_links` and `reminder_links`. Audit entries and
  notifications about them move along. Once you are sure: `DROP SCHEMA retired_ops CASCADE;`
- The archive can hold addresses, tokens and incident files. Treat it like the rest of the database.
- The database user needs `CREATE` on the database, as for 2.0.
- Notes, tables and files have their own lines in the menu again. Their addresses stay the same.
- A runbook that belonged to a service gets the service's short name as a tag.
- Webhooks send `runbook.published` only. One that listened to nothing else is kept and switched off; its old
  events are in `retired_ops.webhook_events`.
- `STATUS_PAGE_PUBLIC` is no longer read. Remove it from `.env`.
- Metrics about alerts, incidents, monitors and services are gone. Load the new
  `monitoring/prometheus-alerts.yml`; a stuck scheduler now shows as `opscraft_reminders_late`.
- **Going back:** stop the app, restore the dump made before the upgrade, then run
  `DROP SCHEMA IF EXISTS retired_ops CASCADE;` and start version 3. The dump holds all of that data in its old
  place, and without that command a later upgrade would stop at the existing schema.

**From 2.1 to 3.0:**

- Migration `0013` only adds tables and columns. Nothing is moved or deleted, and version 2.1 still
  runs on the new schema.
- New sections are on for everybody. Check *Control panel, Sections* after the upgrade.
- Reminders are now a tab of Tasks. Notes, tables and files are tabs of Documents. Addresses and data
  stay the same.
- The state of a service is worked out from incidents, monitors and alerts. The state set by hand still
  counts, but it can only make the result worse.
- Webhooks no longer reach loopback (`127.0.0.0/8`), link-local and cloud metadata addresses. If a
  receiver runs inside the same container, set `OUTBOUND_ALLOW_LOOPBACK=true`.
- The on-call rotas of version 1 stay in the schema `retired`. They are not copied into the new section.

**From 2.0 (OpsDeckBook) to 2.1 (OpsCraft):** the name changed everywhere, so the containers, the volume
and the database get new names, and the data is carried over with a dump.

1. Write a dump with the old version still running. Set `U` and `D` to the `POSTGRES_USER` and
   `POSTGRES_DB` of the old `.env`:
   `docker compose exec -T db pg_dump -U "$U" -d "$D" --no-owner --no-privileges > before-2.1.sql`
2. `docker compose stop`, then `git pull`.
3. In `.env` rename every `OPSDECK_…` to `OPSCRAFT_…` and set `POSTGRES_USER` and `POSTGRES_DB` to
   `opscraft`. Keep the values. Change `DATABASE_URL` too if you use it.
4. `docker compose up -d db`, wait until it is healthy, then
   `docker compose exec -T db psql -v ON_ERROR_STOP=1 -1 -U opscraft -d opscraft < before-2.1.sql`
5. `docker compose up -d --build`

The old containers and volume (`docker compose -p opsdeckbook ps -a`) stay as the way back; remove them
once you are sure. Everybody signs in again. Metrics are now called `opscraft_…` and webhook headers
`X-OpsCraft-…`: update dashboards, alert rules and receivers. Tokens keep working.

**From 1.x to 2.0:**

- Action items become follow-up tasks. The old table is dropped after the copy, so take the backup.
- There is a new role `operator`, "Engineer" on screen, and `editor` is shown as "Lead engineer".
  Existing accounts keep their role and rights.
- On-call rotas, rounds, the logbook, handovers and the datacenter pages (sites, racks, assets, vendors)
  are gone. Their tables are not dropped: migration `0010` moves them into a schema called `retired`,
  where they stay readable with `psql` and stay in the backup. Once you are sure:
  `DROP SCHEMA retired CASCADE;`
- That migration creates a schema, so the database user needs `CREATE` on the database. The user of the
  compose file has it. On a managed Postgres:
  `GRANT CREATE ON DATABASE opscraft TO opscraft;`
- Escalation steps that named a rota now go to everybody with the role `operator`.
- `/profile`, `/team`, `/activity` and `/integrations` moved to *My settings* and *Control panel*. The
  old addresses redirect.
- `/api/action-items` is gone, use `/api/tasks`.
- `PUT /api/settings` is gone, use `PATCH`.
- `GET` lists return flat rows: `{"services": [{"id": 1, "name": "DNS", "openIncidents": 0}]}`, not
  `{"service": {…}, "openIncidents": 0}`.
- `GET /api/team` and `GET /api/roles` need the right to manage the team.
- Telegram answers only people who have linked their account, and only in private chats.

## 6. Monitoring

Scrape `/api/metrics` with the bearer token and load `monitoring/prometheus-alerts.yml`:

```yaml
scrape_configs:
  - job_name: opscraft
    metrics_path: /api/metrics
    authorization:
      credentials: <METRICS_TOKEN>
    static_configs:
      - targets: [ops.example.com]
    scheme: https
```

Send these alerts somewhere other than OpsCraft: it cannot report its own death.

Logs are one JSON object per line on standard output. `LOG_LEVEL=debug` shows more.

## 7. Telegram

1. @BotFather, `/newbot`, copy the token.
2. *Control panel, Integrations*: save the token.
3. Everybody opens *My settings, Telegram*, presses the link and starts the bot.

The container needs outgoing HTTPS to `api.telegram.org` and nothing incoming. If a proxy or a
self-hosted Bot API server stands in between, set `TELEGRAM_API_BASE`.

## 8. Ready to hand over

- [ ] Sections nobody needs are switched off.
- [ ] Everybody signs in with their own account, administrators use two-step sign-in.
- [ ] Everybody who wants reminders on the phone has linked Telegram and received a test message.
- [ ] A backup of OpsCraft itself has been restored on another machine.

## Limits

| | |
| --- | --- |
| No SSO | Accounts are local, with optional two-step sign-in |
| No email | Messages go through Telegram and the open console. Use a webhook for anything else |
| Password reset | An administrator gives a temporary password |
| Retention | The audit trail is kept 180 days, read notifications 90. Export the trail to CSV for longer |
| Audit texts | Stored in English, whatever the language of the interface |
| Files | Up to 10 MB each, stored in Postgres: they are in the backup and make it bigger. Anybody signed in who has the link of a file can open it |
| Tables | Up to 5,000 rows and 40 columns each |
