#!/usr/bin/env node
/**
 * OpsDeckBook end-to-end smoke test.
 *
 * Usage:
 *   node scripts/smoke.mjs http://localhost:3000 admin@opsdeckbook.io opsdeckbook
 *
 * Verifies: health, login, page renders, incident declaration, status change,
 * timeline update, runbook creation, guided run, service registration, metrics
 * and cross-origin protection. Exits non-zero on the first failure.
 */
const [baseUrlArg, emailArg, passwordArg] = process.argv.slice(2);
const baseUrl = baseUrlArg ?? process.env.SMOKE_BASE_URL ?? "http://localhost:3000";
const email = emailArg ?? process.env.SMOKE_EMAIL;
const password = passwordArg ?? process.env.SMOKE_PASSWORD;

if (!email || !password) {
  console.error(
    "\nUsage: node scripts/smoke.mjs <baseUrl> <email> <password>\n" +
      "   or: SMOKE_EMAIL=... SMOKE_PASSWORD=... node scripts/smoke.mjs <baseUrl>\n",
  );
  process.exit(1);
}

let cookie = "";
let passed = 0;

function log(ok, name, detail = "") {
  const mark = ok ? "✓" : "✗";
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (ok) passed += 1;
  else process.exitCode = 1;
}

async function call(path, { method = "GET", body, auth = true, origin } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(auth && cookie ? { cookie } : {}),
      ...(origin ? { origin } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* html response */
  }
  return { status: res.status, json, text };
}

async function main() {
  console.log(`\nOpsDeckBook smoke test → ${baseUrl}\n`);

  const health = await call("/api/health", { auth: false });
  log(health.status === 200 && health.json?.ok === true, "health endpoint reports healthy");

  const unauth = await call("/api/incidents", { auth: false });
  log(unauth.status === 401, "unauthenticated API access is rejected");

  const login = await call("/api/auth/login", {
    method: "POST",
    auth: false,
    body: { email, password },
  });
  log(login.status === 200 && login.json?.user?.name, "login returns a session", login.json?.user?.name ?? "");

  for (const path of [
    "/",
    "/runbooks",
    "/incidents",
    "/services",
    "/oncall",
    "/activity",
    "/team",
    "/profile",
    "/integrations",
    "/status",
  ]) {
    const page = await call(path);
    log(page.status === 200, `page ${path} renders`);
  }

  const csrf = await call("/api/incidents", {
    method: "POST",
    origin: "https://evil.example.com",
    body: { title: "should be blocked by origin check", severity: "sev3" },
  });
  log(csrf.status === 403, "cross-origin mutation is blocked");

  const declared = await call("/api/incidents", {
    method: "POST",
    body: {
      title: "Smoke: automated verification incident",
      severity: "sev3",
      status: "open",
      summary: "created by scripts/smoke.mjs",
    },
  });
  const incidentId = declared.json?.incident?.id;
  log(
    declared.status === 201 && Boolean(incidentId),
    "incident declaration works",
    declared.json?.incident?.ref ?? "",
  );

  if (incidentId) {
    const patched = await call(`/api/incidents/${incidentId}`, {
      method: "PATCH",
      body: { status: "investigating" },
    });
    log(patched.status === 200 && patched.json?.incident?.status === "investigating", "status transition works");

    const update = await call(`/api/incidents/${incidentId}/updates`, {
      method: "POST",
      body: { body: "Smoke timeline entry", status: "investigating" },
    });
    log(update.status === 201, "responder update is posted");

    const action = await call("/api/action-items", {
      method: "POST",
      body: { incidentId, title: "Smoke follow-up", priority: "low" },
    });
    log(action.status === 201, "follow-up action item is created");

    const closed = await call(`/api/incidents/${incidentId}`, {
      method: "PATCH",
      body: { status: "resolved", resolution: "closed by smoke test" },
    });
    log(closed.status === 200 && closed.json?.incident?.resolvedAt, "incident resolution sets resolvedAt");
  }

  const runbook = await call("/api/runbooks", {
    method: "POST",
    body: {
      title: "Smoke: verification runbook",
      body: "## Steps\n- [ ] verify one\n- [ ] verify two",
      category: "QA",
      tags: ["smoke"],
      status: "published",
      estimatedMinutes: 3,
    },
  });
  const runbookId = runbook.json?.runbook?.id;
  log(runbook.status === 201 && Boolean(runbookId), "runbook creation works", runbook.json?.runbook?.slug ?? "");

  if (runbookId) {
    const run = await call("/api/runs", { method: "POST", body: { runbookId } });
    const runId = run.json?.run?.id;
    log(run.status === 201 && run.json?.run?.steps?.length === 2, "guided run starts with parsed steps");

    if (runId) {
      const step = await call(`/api/runs/${runId}`, { method: "PATCH", body: { stepIndex: 0, done: true } });
      log(step.status === 200 && step.json?.run?.steps?.[0]?.done === true, "checklist step toggles");

      const finished = await call(`/api/runs/${runId}`, { method: "PATCH", body: { status: "completed" } });
      log(finished.status === 200 && finished.json?.run?.status === "completed", "run completes");
    }

    const removed = await call(`/api/runbooks/${runbookId}`, { method: "DELETE" });
    log(removed.status === 200, "runbook cleanup");
  }

  const service = await call("/api/services", {
    method: "POST",
    body: { name: "smoke-verify", tier: "low", status: "operational", ownerTeam: "QA" },
  });
  const serviceId = service.json?.service?.id;
  log(service.status === 201, "service registration works");
  if (serviceId) await call(`/api/services/${serviceId}`, { method: "DELETE" });

  const metrics = await call("/api/metrics");
  log(metrics.status === 200 && /opsdeck_incidents_open/.test(metrics.text ?? ""), "Prometheus metrics expose incident gauges");

  const search = await call("/api/search?q=incident");
  log(search.status === 200, "global search responds");

  const tgStatus = await call("/api/telegram");
  log(
    tgStatus.status === 200 && typeof tgStatus.json?.configured === "boolean",
    "Telegram integration status endpoint",
    tgStatus.json?.configured === true ? "bot linked" : "not configured (expected)",
  );

  const pair = await call("/api/profile/telegram", { method: "POST", body: { action: "pair-code" } });
  log(
    pair.status === 200 && /^ODB-/.test(String(pair.json?.code ?? "")),
    "Telegram pairing code is issued",
    pair.json?.code ?? "",
  );

  const notifications = await call("/api/notifications");
  log(
    notifications.status === 200 && Array.isArray(notifications.json?.items),
    "notifications feed is served",
    `${notifications.json?.unread ?? 0} unread`,
  );

  const read = await call("/api/notifications", { method: "POST", body: { all: true } });
  log(read.status === 200 && read.json?.marked === "all", "mark-all-as-read works");

  console.log(`\n${passed} checks passed${process.exitCode ? ", with failures" : ""}\n`);
}

main().catch((error) => {
  console.error(`\n✗ smoke test crashed: ${error.message}\n`);
  process.exit(1);
});
