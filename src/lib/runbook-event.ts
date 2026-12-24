import type { Runbook } from "@/db/schema";
import { baseUrl } from "@/lib/base-url";

export function runbookEvent(runbook: Runbook) {
  return { id: runbook.id, title: runbook.title, version: runbook.version, url: `${baseUrl()}/runbooks/${runbook.slug}` };
}
