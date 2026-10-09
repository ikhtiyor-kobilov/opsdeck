"use client";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string };

export async function api<T>(
  url: string,
  options: { method?: string; body?: unknown } = {},
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method: options.method ?? "GET",
      headers: options.body ? { "content-type": "application/json" } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        error:
          typeof payload.error === "string"
            ? payload.error
            : `Request failed with status ${res.status}`,
      };
    }
    return { ok: true, data: payload as T };
  } catch {
    return { ok: false, error: "Network error — is the OpsDeckBook container healthy?" };
  }
}
