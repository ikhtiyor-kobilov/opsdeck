/**
 * Runs once when the server process starts. Bootstrapping here rather than on
 * the first request means reminders and overdue-task notices keep running after a
 * restart even if nobody opens the console.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { loadBlockedNetworks } = await import("@/lib/ops/net-guard");
  loadBlockedNetworks();
  const { ensureBootstrap } = await import("@/lib/bootstrap");
  await ensureBootstrap();
}
