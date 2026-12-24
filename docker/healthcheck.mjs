const url = `http://127.0.0.1:${process.env.PORT ?? 3000}/api/health`;

try {
  const response = await fetch(url, { headers: { "user-agent": "opscraft-healthcheck" } });
  const payload = await response.json();
  if (!response.ok || payload?.ok !== true) {
    process.stderr.write(`[opscraft:health] unhealthy (${response.status})\n`);
    process.exit(1);
  }
  process.exit(0);
} catch (error) {
  process.stderr.write(`[opscraft:health] ${error.message}\n`);
  process.exit(1);
}
