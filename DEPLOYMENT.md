# OpsDeckBook — production deployment checklist

A practical, ordered checklist for taking OpsDeckBook to production. Items marked
**[blocker]** must be resolved before go-live.

---

## 1. Secrets & access

- [ ] **[blocker]** Generate a strong `POSTGRES_PASSWORD` (`openssl rand -base64 24`).
- [ ] **[blocker]** Set `OPSDECK_ADMIN_EMAIL` and a strong `OPSDECK_ADMIN_PASSWORD` —
      the bootstrap admin is created on first boot with an empty users table.
- [ ] Log in, create a named admin for yourself, then remove or re-password the
      bootstrap account (Team & access).
- [ ] Set `APP_URL` to the public origin (used in Telegram/webhook links).
- [ ] Set `METRICS_TOKEN` (Prometheus scrape) and `CRON_TOKEN` (external scheduler)
      if you expose those endpoints outside your network.
- [ ] Optional: `STATUS_PAGE_PUBLIC=false` if even aggregate health must stay internal.
- [ ] Optional: `OPSDECK_INSECURE_COOKIES=true` **only** for plain-HTTP internal
      deployments (browsers drop `Secure` cookies over HTTP).

## 2. Database

- [ ] **[blocker]** Postgres runs on persistent storage (`opsdeck-pgdata` volume or a
      managed instance).
- [ ] Nightly backups scheduled: `make backup` (or `pg_dump` in cron), or uncomment
      the `backup` service in `docker-compose.prod.yml` for an in-stack sidecar
      (`BACKUP_INTERVAL_HOURS` / `BACKUP_RETENTION_DAYS` / `BACKUP_S3_BUCKET` in `.env`).
      Verify a restore on a scratch database: `make restore FILE=…`.
- [ ] Migrations apply automatically on container boot (`scripts/migrate.mjs`,
      tracked in `opsdeckbook_migrations`). New schema → `make migrations` first.
- [ ] `DB_POOL_MAX` sized for your instance (default 10; ≈ (cores × 2) + spindle count
      is a reasonable start).

## 3. Runtime

- [ ] `make prod-up` — hardened overlay: non-root user, read-only root filesystem,
      dropped capabilities, `no-new-privileges`, resource limits, log rotation, `init: true`.
- [ ] `docker compose ps` reports both services `healthy`.
- [ ] `make health` returns `{"ok":true,…}` and `make smoke` passes all checks.
- [ ] Restart the app once (`docker compose restart app`) — sessions survive, data intact.
- [ ] Logs ship somewhere (`docker compose logs`, or the `json-file` driver with rotation).

## 4. Networking & TLS

- [ ] **[blocker]** TLS in front of the app (Caddy/Nginx/ALB). A commented Caddy service
      is included in `docker-compose.yml`; alternatively terminate at your LB.
- [ ] Postgres port is **not** published to the internet (`prod` overlay removes it).
- [ ] `X-Frame-Options`, CSP, `Referrer-Policy`, `Permissions-Policy`, `COOP` are set by
      `next.config.ts` — verify with `curl -I https://host/login`.
- [ ] `robots.txt` disallows everything (private console).

## 5. Alerting

- [ ] Telegram: create a bot with @BotFather, paste the token in *Integrations → Telegram*,
      validate `getMe`, set the default chat id, and have each member link their own chat
      from *Profile → Telegram*.
- [ ] Choose a delivery mode: **polling** (default, no public URL needed) or **webhook**
      (paste your origin, the app calls `setWebhook` with a generated secret).
- [ ] Webhooks for chat/pager tools registered with `incident.created` / `incident.resolved`.
- [ ] Prometheus scrapes `/api/metrics` with the bearer token and loads
      `monitoring/prometheus-alerts.yml` (down, SEV1 > 30m, no on-call, degraded services).

## 6. Operational readiness

- [ ] At least two weeks of on-call shifts scheduled (`/oncall` shows no coverage gaps).
- [ ] Runbooks exist for every Tier-1 service (`/services` → runbook coverage > 0).
- [ ] A dry-run incident has been declared and resolved end to end, including a postmortem.
- [ ] Team roles reviewed: `admin` only for people who must manage the workspace.
- [ ] `make smoke` wired into CI or a scheduled health check.

---

## Known limitations (by design, v1.2.0)

| Limitation | Detail | Workaround |
| --- | --- | --- |
| Single-instance scheduler | Reminder/Telegram sweeps and the in-process poller run inside the app process. | One app replica per database; or set `pollingEnabled: false` and drive `/api/cron/reminders` with an external scheduler using `CRON_TOKEN`. |
| In-memory rate limiting | Login throttling and the RBAC/settings caches are per process. | Keep a single replica, or front the app with a proxy that also rate-limits. |
| No SSO yet | TOTP 2FA is built in (Profile → Two-factor authentication); SAML/OIDC is not. | Put the app behind your SSO/VPN/zero-trust layer for org-wide SSO, or rely on per-user TOTP + strong passwords. |
| No email transport | Password resets are performed by an admin. | Admin resets via Team & access; account is deactivated in one click. |
| Retention windows | Read notifications kept 90 days, audit trail 180 days (auto-pruned). | Export to your SIEM via the audit page if you need longer retention. |
| i18n coverage | Console chrome, forms, empty states and errors are translated (uz/en/ru); a few deep detail strings remain English. | Add keys in `src/lib/dictionaries.ts` — all three languages are validated together. |
| No automated UI tests | `scripts/smoke.mjs` covers 31 API/page checks. | Wire it into CI (`make smoke`); add Playwright for browser flows. |

**Verified in this build:** standalone container boot on a fresh database
(3 migrations, 19 tables, bootstrap admin), 31/31 smoke checks, Telegram pairing +
alert delivery, CSP/security headers, CSRF (same-origin) enforcement, RBAC matrix
from Postgres.
