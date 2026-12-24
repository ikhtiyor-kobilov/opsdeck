#!/usr/bin/env node
/**
 * OpsCraft end-to-end check against a running server.
 *
 *   node scripts/smoke.mjs <baseUrl> <email> <password> [--full]
 *   SMOKE_BASE_URL=… SMOKE_EMAIL=… SMOKE_PASSWORD=… node scripts/smoke.mjs
 *
 * The account must be an administrator without two-step sign-in. The default
 * run removes what it creates, except records that are kept on purpose: one
 * resolved alert, one resolved SEV4 incident and one cancelled change. Engineers
 * are told about them like about any other.
 *
 * --full also walks through what cannot be undone: new accounts and their
 * permissions. Use it on a throwaway database only.
 */
const args = process.argv.slice(2);
const full = args.includes("--full");
const [baseUrlArg, emailArg, passwordArg] = args.filter((arg) => !arg.startsWith("--"));
const baseUrl = (baseUrlArg ?? process.env.SMOKE_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const email = emailArg ?? process.env.SMOKE_EMAIL;
const password = passwordArg ?? process.env.SMOKE_PASSWORD;

if (!email || !password) {
  console.error("\nUsage: node scripts/smoke.mjs <baseUrl> <email> <password> [--full]\n");
  process.exit(1);
}

const stamp = Date.now().toString(36);
const inMinutes = (minutes) => new Date(Date.now() + minutes * 60_000).toISOString();
let passed = 0;
let failed = 0;

function check(name, ok, detail) {
  if (ok) passed += 1;
  else failed += 1;
  const shown = ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)?.slice(0, 300)}`;
  console.log(`${ok ? "ok  " : "FAIL"}  ${name}${shown}`);
  return Boolean(ok);
}

/** One browser: its own cookie, or a bearer token. */
function client(bearer) {
  let cookie = "";
  const call = async (path, { method = "GET", body, origin, headers = {} } = {}) => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      redirect: "manual",
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(cookie ? { cookie } : {}),
        ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
        ...(origin ? { origin } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const session = response.headers.getSetCookie().find((line) => line.startsWith("opscraft_session="));
    if (session) cookie = session.split(";")[0];
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* a page */
    }
    return { status: response.status, json, text, location: response.headers.get("location") };
  };
  const upload = async (path, { name, type, data }) => {
    const form = new FormData();
    form.append("file", new Blob([data], { type }), name);
    const response = await fetch(`${baseUrl}${path}`, { method: "POST", headers: cookie ? { cookie } : {}, body: form });
    return { status: response.status, json: await response.json().catch(() => null) };
  };
  return {
    call,
    upload,
    get: (path) => call(path),
    post: (path, body = {}) => call(path, { method: "POST", body }),
    patch: (path, body = {}) => call(path, { method: "PATCH", body }),
    remove: (path) => call(path, { method: "DELETE" }),
  };
}

const PAGES = [
  "/", "/runbooks", "/runbooks?track=sre", "/runbooks/new", "/runbooks/new?template=k8s-crashloop", "/services",
  "/incidents", "/incidents/new", "/alerts", "/changes", "/tasks", "/reminders", "/reports",
  "/notes", "/documents", "/documents/new", "/sheets", "/files",
  "/settings", "/settings?tab=appearance", "/settings?tab=menu", "/settings?tab=notifications", "/settings?tab=security",
  "/admin", "/admin/sections", "/admin/content", "/admin/content?kind=files", "/admin/team", "/admin/integrations", "/admin/workspace", "/admin/activity", "/status",
];
/** Where the pages of earlier versions went. */
const MOVED = { "/team": "/admin/team", "/activity": "/admin/activity", "/integrations": "/admin/integrations", "/profile": "/settings" };

async function access(admin) {
  const health = await client().get("/api/health");
  check("health endpoint answers", health.status === 200 && health.json?.ok === true, health.text);

  const guest = client();
  check("API refuses strangers", (await guest.get("/api/incidents")).status === 401);
  const page = await guest.get("/alerts");
  check("pages send strangers to sign-in", page.status === 307 && page.location?.includes("/login"), page.status);
  check("a wrong password is refused", (await guest.post("/api/auth/login", { email, password: `${password}x` })).status === 401);

  const login = await admin.post("/api/auth/login", { email, password });
  if (!check("administrator signs in", login.status === 200 && login.json?.user, login.json ?? login.status)) return false;
  if ((await admin.get("/api/auth/session")).json?.user?.mustChangePassword) {
    check("the account is ready for use", false, "it still has a temporary password; sign in once and change it");
    return false;
  }

  const foreign = await admin.call("/api/tasks", { method: "POST", origin: "https://evil.example.com", body: { title: "cross-origin" } });
  check("cross-origin writes are blocked", foreign.status === 403, foreign.status);
  return true;
}

async function pages(admin) {
  const results = await Promise.all(PAGES.map(async (path) => [path, await admin.get(path)]));
  for (const [path, page] of results) check(`page ${path}`, page.status === 200 && !page.text.includes("NEXT_HTTP_ERROR_FALLBACK"), page.status);
  for (const [from, to] of Object.entries(MOVED)) {
    const answer = await admin.get(from);
    check(`${from} leads to ${to}`, answer.status === 307 && answer.location?.endsWith(to), answer.location ?? answer.status);
  }
}

/** The smallest valid PNG: one transparent pixel. */
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

async function knowledgeFlow(admin) {
  const picture = await admin.upload("/api/files", { name: `smoke-${stamp}.png`, type: "text/html", data: PIXEL });
  const file = picture.json?.file;
  if (check("a picture is stored as what it is", picture.status === 201 && file?.mimeType === "image/png", picture.json)) {
    check("the picture opens for members", (await admin.get(file.url)).status === 200);
    check("and for nobody else", (await client().get(file.url)).status === 401);
  }

  const note = (await admin.post("/api/notes", { body: `Smoke ${stamp} qayd\n- [ ] qadam\n\n![rasm](${file?.url})` })).json?.item;
  if (check("a note is named after its first words and starts private", note?.title === `Smoke ${stamp} qayd` && note.visibility === "private", note)) {
    const page = await admin.get(`/notes/${note.id}`);
    check("the note shows its picture", page.status === 200 && page.text.includes(file?.url), page.status);
    const saved = await admin.patch(`/api/notes/${note.id}`, { body: "yangi", baseVersion: note.version });
    const late = await admin.patch(`/api/notes/${note.id}`, { body: "eski", baseVersion: note.version });
    check("two people cannot overwrite each other", saved.status === 200 && late.status === 409, [saved.status, late.status]);
    check("note is removed", (await admin.remove(`/api/notes/${note.id}`)).status === 200);
  }

  const paper = (await admin.post("/api/documents", { kind: "instruction", title: `Smoke instruksiya ${stamp}`, body: "## Bir\nmatn", visibility: "private" })).json?.item;
  if (check("a document is written", paper?.version === 1, paper)) {
    const edited = await admin.patch(`/api/documents/${paper.id}`, { body: "## Ikki\nmatn", baseVersion: 1 });
    check("its earlier version stays readable", edited.json?.item?.version === 2 && (await admin.get(`/documents/${paper.id}?v=1`)).text.includes("Bir"), edited.json);
    check("search finds the document", (await admin.get(`/api/search?q=${stamp}`)).json?.results?.some((hit) => hit.kind === "document"));
    check("document is removed", (await admin.remove(`/api/documents/${paper.id}`)).status === 200);
  }

  const columns = [{ id: "host", name: "Host", type: "text" }, { id: "cores", name: "CPU", type: "number" }, { id: "photo", name: "Rasm", type: "image" }];
  const sheet = (await admin.post("/api/sheets", { title: `Smoke jadval ${stamp}`, columns, visibility: "private" })).json?.sheet;
  if (check("a table is created", sheet?.id, sheet)) {
    const rows = `/api/sheets/${sheet.id}/rows`;
    const added = await admin.post(rows, { rows: [{ host: `web-${stamp}`, cores: 4, photo: file?.url }, { host: "db-1", cores: "1 6,5" }] });
    check("rows are filled in", added.status === 201 && added.json.rows[1].cells.cores === 16.5, added.json);
    check("a value of the wrong type is refused", (await admin.post(rows, { rows: [{ cores: "ko'p" }] })).status === 422);
    const id = added.json?.rows?.[0]?.id;
    await Promise.all([admin.patch(rows, { changes: [{ id, cells: { cores: 8 } }] }), admin.patch(rows, { changes: [{ id, cells: { host: `web-${stamp}-b` } }] })]);
    const cells = (await admin.get(`/api/sheets/${sheet.id}`)).json?.rows?.find((row) => row.id === id)?.cells;
    check("two people fill in one row together", cells?.cores === 8 && cells?.host === `web-${stamp}-b`, cells);
    await admin.patch(`/api/sheets/${sheet.id}`, { columns: columns.slice(0, 1) });
    check("a removed column takes its values along", Object.keys((await admin.get(`/api/sheets/${sheet.id}`)).json?.rows?.[0]?.cells ?? { x: 1, y: 1 }).length === 1);
    check("search finds a cell", (await admin.get(`/api/search?q=web-${stamp}`)).json?.results?.some((hit) => hit.kind === "sheet"));
    check("table page renders", (await admin.get(`/sheets/${sheet.id}`)).status === 200);
    check("table is removed", (await admin.remove(`/api/sheets/${sheet.id}`)).status === 200);
  }
  if (file) check("picture is removed", (await admin.remove(file.url)).status === 200 && (await admin.get(file.url)).status === 404);
}

async function preferencesFlow(admin) {
  const before = (await admin.patch("/api/profile", { preferences: {} })).json?.profile?.preferences ?? {};
  const changed = await admin.patch("/api/profile", { preferences: { density: "compact" } });
  check("a preference is kept with the account", changed.json?.profile?.preferences?.density === "compact", changed.json);
  check("an unknown preference value is refused", (await admin.patch("/api/profile", { preferences: { density: "tiny" } })).status === 422);
  await admin.patch("/api/profile", { preferences: { density: before.density ?? "comfortable" } });
}

async function alertFlow(admin, serviceId) {
  const source = await admin.post("/api/alert-integrations", { name: `Smoke ${stamp}`, kind: "generic", serviceId });
  const token = source.json?.token;
  const sourceId = source.json?.integration?.id;
  if (!check("alert source is created with a one-time token", source.status === 201 && token?.startsWith("oda_"), source.json)) return;

  const sender = client(token);
  const fire = () => sender.post("/api/ingest", { title: `Smoke alert ${stamp}`, severity: "info", key: `smoke-${stamp}` });
  const first = await fire();
  const repeat = await fire();
  check("monitoring delivers an alert", first.status === 202, first.json);
  const list = (await admin.get("/api/alerts")).json?.alerts ?? [];
  const mine = list.filter((alert) => alert.title === `Smoke alert ${stamp}`);
  check("a repeated alert is counted, not duplicated", repeat.status === 202 && mine.length === 1 && mine[0].occurrences === 2, mine);
  if (mine[0]) {
    const counted = (await admin.get("/api/services")).json?.services ?? [];
    const others = counted.filter((service) => service.id !== serviceId);
    check("each service counts its own alerts", counted.find((service) => service.id === serviceId)?.liveAlerts === 1 && others.every((service) => service.liveAlerts === list.filter((alert) => alert.serviceId === service.id).length), counted);
    const acked = await admin.patch(`/api/alerts/${mine[0].id}`, { action: "ack" });
    check("alert is acknowledged", acked.status === 200, acked.json);
    check("nobody can take it twice", (await admin.patch(`/api/alerts/${mine[0].id}`, { action: "ack" })).status === 409);
    const cleared = await sender.post("/api/ingest", { title: `Smoke alert ${stamp}`, key: `smoke-${stamp}`, status: "resolved" });
    const after = (await admin.get("/api/alerts?state=resolved")).json?.alerts?.find((alert) => alert.id === mine[0].id);
    check("monitoring resolves it", cleared.status === 202 && after?.status === "resolved", after ?? cleared.json);
  }
  check("alert source is removed", (await admin.remove(`/api/alert-integrations/${sourceId}`)).status === 200);
  check("its token stops working", (await fire()).status === 401);
}

async function incidentFlow(admin, serviceId) {
  const declared = await admin.post("/api/incidents", { title: `Smoke incident ${stamp}`, severity: "sev4", serviceId });
  const id = declared.json?.incident?.id;
  if (!check("incident is declared", declared.status === 201 && id, declared.json)) return;
  const moved = await admin.patch(`/api/incidents/${id}`, { status: "investigating" });
  check("incident status changes", moved.json?.incident?.status === "investigating", moved.json);
  await Promise.all([admin.patch(`/api/incidents/${id}`, { status: "identified" }), admin.patch(`/api/incidents/${id}`, { impact: "smoke impact" }), admin.patch(`/api/incidents/${id}`, { rootCause: "smoke cause" })]);
  const merged = (await admin.get(`/api/incidents/${id}`)).json?.incident;
  check("edits of different fields at one time all stay", merged?.status === "identified" && merged?.impact === "smoke impact" && merged?.rootCause === "smoke cause", merged);
  check("update is posted", (await admin.post(`/api/incidents/${id}/updates`, { body: "Smoke timeline entry" })).status === 201);
  const followUp = await admin.post("/api/tasks", { title: `Smoke follow-up ${stamp}`, kind: "followup", incidentId: id });
  check("follow-up task is created", followUp.status === 201, followUp.json);
  const closed = await admin.patch(`/api/incidents/${id}`, { status: "resolved", rootCause: "smoke", resolution: "smoke" });
  check("resolving stamps the time", closed.json?.incident?.resolvedAt, closed.json);
  check("incident page renders", (await admin.get(`/incidents/${id}`)).status === 200);
  if (followUp.json?.task) {
    const done = await admin.patch(`/api/tasks/${followUp.json.task.id}`, { status: "done" });
    check("task is finished", done.json?.task?.status === "done", done.json);
    await admin.remove(`/api/tasks/${followUp.json.task.id}`);
  }
}

async function runbookFlow(admin, serviceId) {
  const created = await admin.post("/api/runbooks", {
    title: `Smoke runbook ${stamp}`,
    body: "## Steps\n- [ ] verify one\n- [ ] verify two",
    category: "QA",
    track: "sre",
    tags: ["smoke"],
    status: "published",
    serviceId,
  });
  const runbook = created.json?.runbook;
  if (!check("runbook is published", created.status === 201 && runbook?.id, created.json)) return;
  const listed = async (track) => (await admin.get(`/api/runbooks?track=${track}`)).json?.runbooks?.some((row) => row.id === runbook.id);
  check("runbook is listed under its own track only", (await listed("sre")) === true && (await listed("devops")) === false);
  check("an unknown track is refused", (await admin.patch(`/api/runbooks/${runbook.id}`, { track: "network" })).status === 422);
  const run = await admin.post("/api/runs", { runbookId: runbook.id });
  check("run starts with the steps of the text", run.json?.run?.steps?.length === 2, run.json);
  if (run.json?.run) {
    for (const stepIndex of [0, 1]) await admin.patch(`/api/runs/${run.json.run.id}`, { stepIndex, done: true });
    const finished = await admin.patch(`/api/runs/${run.json.run.id}`, { status: "completed" });
    check("run is completed", finished.json?.run?.status === "completed", finished.json);
  }
  const edited = await admin.patch(`/api/runbooks/${runbook.id}`, { body: "## Steps\n- [ ] only one", revisionNote: "smoke" });
  check("an edit makes a new version", edited.json?.runbook?.version === (runbook.version ?? 1) + 1, edited.json);
  const search = await admin.get(`/api/search?q=${encodeURIComponent(`Smoke runbook ${stamp}`)}`);
  check("search finds it", search.json?.results?.some((hit) => hit.kind === "runbook"), search.json);
  check("runbook page renders", (await admin.get(`/runbooks/${runbook.slug}`)).status === 200);
  check("runbook is removed", (await admin.remove(`/api/runbooks/${runbook.id}`)).status === 200);
}

async function planningFlow(admin, serviceId) {
  const change = await admin.post("/api/changes", {
    title: `Smoke change ${stamp}`,
    kind: "normal",
    risk: "low",
    serviceIds: [serviceId],
    plannedStart: inMinutes(60),
    plannedEnd: inMinutes(120),
    implementationPlan: "- step",
    rollbackPlan: "- undo",
  });
  const id = change.json?.change?.id;
  if (check("change is drafted", change.status === 201 && id, change.json)) {
    check("an unknown field is refused, not ignored", (await admin.patch(`/api/changes/${id}`, { action: "submit" })).status === 422);
    const submitted = await admin.post(`/api/changes/${id}`, { action: "submit" });
    check("change goes to approval", submitted.json?.change?.status === "pending_approval", submitted.json);
    // Four eyes, unless the workspace has a single person who may approve at all.
    const roles = (await admin.get("/api/roles")).json?.roles ?? [];
    const approving = new Set(roles.filter((role) => role.permissions.some((permission) => permission.key === "change:approve" && permission.granted)).map((role) => role.key));
    const approvers = ((await admin.get("/api/team")).json?.team ?? []).filter((member) => member.active && approving.has(member.role)).length;
    const seen = submitted.json?.change?.updatedAt;
    const own = await admin.post(`/api/changes/${id}`, { action: "approve", seen });
    check(approvers > 1 ? "nobody approves their own change" : "the only approver may approve their own change", own.status === (approvers > 1 ? 403 : 200), { approvers, answer: own.json ?? own.status });
    check("change is cancelled", (await admin.post(`/api/changes/${id}`, { action: "cancel", note: "smoke" })).status === 200);
  }

  const reminder = await admin.post("/api/reminders", { title: "Smoke reminder", dueAt: inMinutes(600) });
  check("reminder is set", reminder.status === 201, reminder.json);
  if (reminder.json?.reminder) await admin.remove(`/api/reminders/${reminder.json.reminder.id}`);
}

async function machineAccess(admin) {
  const created = await admin.post("/api/tokens", { name: `Smoke ${stamp}`, readOnly: true, expiresInDays: 1 });
  const token = created.json?.token;
  if (!check("API token is issued", created.status === 201 && token?.startsWith("odk_"), created.json)) return;
  const script = client(token);
  check("token reads", (await script.get("/api/incidents")).status === 200);
  check("a read-only token cannot write", (await script.post("/api/tasks", { title: "not allowed" })).status === 403);
  const id = (await admin.get("/api/tokens")).json?.tokens?.find((row) => row.name === `Smoke ${stamp}`)?.id;
  check("token is revoked", (await admin.remove(`/api/tokens/${id}`)).status === 200);
  check("a revoked token is dead", (await script.get("/api/incidents")).status === 401);

  const metrics = await admin.get("/api/metrics");
  check("metrics are exposed", metrics.status === 200 && /^opscraft_alerts_firing\{/m.test(metrics.text), metrics.status);
  for (const kind of ["incidents", "runbooks", "activity"]) check(`export ${kind}`, (await admin.get(`/api/export/${kind}`)).status === 200);
  check("live counters answer", (await admin.get("/api/pulse")).status === 200);
  check("notifications answer", Array.isArray((await admin.get("/api/notifications")).json?.items));
}

/** Leaves permanent records behind. */
async function people(admin) {
  const temporary = `Temp-${stamp}-Pass1`;
  const chosen = `Chosen-${stamp}-Pass2`;
  const hire = async (role) => {
    const address = `${role}-${stamp}@example.com`;
    const created = await admin.post("/api/team", { email: address, name: `Smoke ${role}`, role, password: temporary });
    check(`${role} account is created`, created.status === 201, created.json);
    const person = client();
    await person.post("/api/auth/login", { email: address, password: temporary });
    const gate = await person.get("/");
    check(`${role} has to replace the temporary password`, gate.location?.includes("/password") && (await person.get("/api/incidents")).status === 403, gate.status);
    const changed = await person.patch("/api/auth/password", { currentPassword: temporary, newPassword: chosen });
    check(`${role} chooses a password`, changed.status === 200 && (await person.get("/")).status === 200, changed.json);
    return { person, id: created.json?.user?.id ?? created.json?.member?.id };
  };

  const operator = await hire("operator");
  const viewer = await hire("viewer");

  const lead = await hire("editor");
  const inHours = (hours) => new Date(Date.now() + hours * 3_600_000).toISOString();
  const plan = (await admin.post("/api/changes", { title: `Smoke four eyes ${stamp}`, kind: "normal", plannedStart: inHours(1), plannedEnd: inHours(2), rollbackPlan: "- undo" })).json?.change;
  await lead.person.patch(`/api/changes/${plan?.id}`, { implementationPlan: "- rewritten" });
  const sent = (await lead.person.post(`/api/changes/${plan?.id}`, { action: "submit" })).json?.change;
  check("nobody approves a change they have rewritten", (await lead.person.post(`/api/changes/${plan?.id}`, { action: "approve", seen: sent?.updatedAt })).status === 403);
  check("an approval of an older version is refused", [403, 409].includes((await admin.post(`/api/changes/${plan?.id}`, { action: "approve", seen: plan?.updatedAt })).status));
  await admin.post(`/api/changes/${plan?.id}`, { action: "cancel", note: "smoke" });

  const leftover = (await viewer.person.post("/api/tokens", { name: "Smoke token", readOnly: true, expiresInDays: 1 })).json?.token;
  await viewer.person.patch("/api/auth/password", { currentPassword: chosen, newPassword: `${chosen}x` });
  check("a new password ends API tokens", Boolean(leftover) && (await client(leftover).get("/api/alerts")).status === 401);

  check("viewer reads", (await viewer.person.get("/api/alerts")).status === 200);
  for (const [name, path, body] of [
    ["raise an alert", "/api/alerts", { title: "viewer alert" }],
    ["declare an incident", "/api/incidents", { title: "viewer incident" }],
    ["create a task", "/api/tasks", { title: "viewer task" }],
  ]) check(`viewer cannot ${name}`, (await viewer.person.post(path, body)).status === 403);
  for (const path of ["/api/team", "/api/roles", "/api/settings"]) check(`operator cannot open ${path}`, (await operator.person.get(path)).status === 403);
  const denied = await operator.person.get("/admin/activity");
  check("operator cannot open the audit trail", denied.status !== 200 || denied.text.includes("NEXT_REDIRECT") || denied.text.includes("NEXT_HTTP_ERROR_FALLBACK"), denied.status);

  await scopes(admin, operator, viewer);

  const blocked = await admin.patch(`/api/team/${viewer.id}`, { active: false });
  check("blocking an account ends its sessions", blocked.status === 200 && (await viewer.person.get("/api/alerts")).status === 401, blocked.json);
}

const refused = (page) => page.status !== 200 || page.text.includes("NEXT_REDIRECT") || page.text.includes("NEXT_HTTP_ERROR_FALLBACK");

/** What an administrator decides for others, and what stays each person's own. */
async function scopes(admin, operator, viewer) {
  const secret = (await operator.person.post("/api/notes", { body: `Maxfiy ${stamp}` })).json?.item;
  const shared = (await operator.person.post("/api/notes", { body: `Umumiy ${stamp}`, visibility: "team" })).json?.item;
  check("nobody else opens a private note, an administrator included", (await admin.get(`/api/notes/${secret?.id}`)).status === 404 && (await viewer.person.get(`/api/notes/${secret?.id}`)).status === 404);
  check("a shared one is read by the team, and not changed by a viewer", (await viewer.person.get(`/api/notes/${shared?.id}`)).status === 200 && (await viewer.person.patch(`/api/notes/${shared?.id}`, { body: "x" })).status === 403);

  const listed = (await admin.get("/api/admin/content?kind=notes")).json;
  const text = JSON.stringify(listed);
  check("the control panel lists every note without telling private titles", text.includes(`Umumiy ${stamp}`) && !text.includes(`Maxfiy ${stamp}`) && listed.rows?.some((row) => row.id === secret?.id), listed);
  check("the control panel is closed to others", (await operator.person.get("/api/admin/content?kind=notes")).status === 403 && refused(await operator.person.get("/admin")));
  const handed = await admin.patch("/api/admin/content", { kind: "notes", ids: [shared?.id, secret?.id], ownerId: viewer.id });
  check("only shared records change hands", handed.json?.changed === 1, handed.json);
  const gone = await admin.call("/api/admin/content", { method: "DELETE", body: { kind: "notes", ids: [shared?.id, secret?.id] } });
  check("an administrator can delete any record", gone.json?.deleted === 2 && (await operator.person.get(`/api/notes/${secret?.id}`)).status === 404, gone.json);

  const before = (await admin.get("/api/settings")).json?.settings?.sections;
  const closed = await admin.patch("/api/settings", { sections: { notes: ["admin"], reports: [], changes: [] } });
  check("sections are closed", closed.status === 200, closed.json);
  check("a closed section answers neither page nor API", (await operator.person.get("/api/notes")).status === 403 && refused(await operator.person.get("/notes")) && refused(await admin.get("/reports")));
  for (const path of ["/api/export/changes", "/api/export/%63hanges"]) check(`nor its export at ${path}`, (await admin.get(path)).status === 403);
  check("nor its counter", (await admin.get("/api/pulse")).json?.approvals === 0);
  check("and leaves the menu", !(await operator.person.get("/tasks")).text.includes('href="/notes"'));
  check("who still has it is not affected", (await admin.get("/api/notes")).status === 200);
  check("others cannot open sections for themselves", (await operator.person.patch("/api/settings", { sections: { notes: ["operator"] } })).status === 403);
  const restored = await admin.patch("/api/settings", { sections: before });
  check("sections are opened again", restored.status === 200 && (await operator.person.get("/api/notes")).status === 200, restored.json);
}

async function main() {
  console.log(`\nOpsCraft smoke test on ${baseUrl}${full ? " (full)" : ""}\n`);
  const admin = client();
  if (!(await access(admin))) return;
  await pages(admin);

  await knowledgeFlow(admin);
  await preferencesFlow(admin);

  const service = (await admin.post("/api/services", { name: `smoke-${stamp}`, tier: "low", ownerTeam: "QA" })).json?.service;
  if (check("service is registered", service?.id)) {
    await alertFlow(admin, service.id);
    await incidentFlow(admin, service.id);
    await runbookFlow(admin, service.id);
    await planningFlow(admin, service.id);
    check("service page renders", (await admin.get(`/services/${service.slug}`)).status === 200);
    check("service is removed", (await admin.remove(`/api/services/${service.id}`)).status === 200);
  }
  await machineAccess(admin);
  if (full) await people(admin);
  await admin.post("/api/auth/logout");
  check("signing out ends the session", (await admin.get("/api/incidents")).status === 401);
}

main()
  .catch((error) => check("the test ran to the end", false, error.stack))
  .finally(() => {
    console.log(`\n${passed} passed, ${failed} failed\n`);
    process.exitCode = failed ? 1 : 0;
  });
