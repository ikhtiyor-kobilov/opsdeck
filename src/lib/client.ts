"use client";

import { localizeError } from "@/lib/error-messages";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string };

export async function api<T>(url: string, options: { method?: string; body?: unknown } = {}): Promise<ApiResult<T>> {
  const locale = document.documentElement.lang;
  try {
    const response = await fetch(url, {
      method: options.method ?? "GET",
      headers: options.body === undefined ? undefined : { "content-type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      const message = typeof payload.error === "string" ? payload.error : `Request failed with status ${response.status}`;
      return { ok: false, error: localizeError(message, locale) };
    }
    return { ok: true, data: payload as T };
  } catch {
    return { ok: false, error: localizeError("The server cannot be reached. Check the network and try again.", locale) };
  }
}

/** What a person changed in an open form. Sending the rest too would undo what somebody else saved in the meantime. */
export function changedFields<T extends object>(form: T, opened: T): Partial<T> {
  return Object.fromEntries(Object.entries(form).filter(([key, value]) => value !== opened[key as keyof T])) as Partial<T>;
}

export type UploadedFile = { id: number; key: string; name: string; mimeType: string; size: number; url: string };

/** `listed` puts the file into the Files section; without it only the text that links to it knows the address. */
export async function uploadFile(file: File, listed = false): Promise<ApiResult<{ file: UploadedFile }>> {
  const locale = document.documentElement.lang;
  const form = new FormData();
  form.set("file", file);
  try {
    const response = await fetch(`/api/files${listed ? "?listed=1" : ""}`, { method: "POST", body: form });
    const payload = (await response.json().catch(() => ({}))) as { file?: UploadedFile; error?: string };
    if (!response.ok || !payload.file) return { ok: false, error: localizeError(payload.error ?? `Request failed with status ${response.status}`, locale) };
    return { ok: true, data: { file: payload.file } };
  } catch {
    return { ok: false, error: localizeError("The server cannot be reached. Check the network and try again.", locale) };
  }
}

/** "#1200x800", kept next to the address of a picture so that a page knows its shape before it has loaded. */
export async function pictureSize(file: File): Promise<string> {
  try {
    const picture = await createImageBitmap(file);
    const size = `#${picture.width}x${picture.height}`;
    picture.close();
    return size;
  } catch {
    return "";
  }
}

/** Browsers offer the clipboard API over HTTPS only; a console opened by address over plain HTTP needs the old way. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement("textarea");
    const focused = document.activeElement as HTMLElement | null;
    box.value = text;
    box.readOnly = true;
    box.style.cssText = "position:fixed;top:0;opacity:0";
    // Outside an open modal dialog nothing can be selected.
    (document.querySelector("dialog[open]") ?? document.body).append(box);
    box.select();
    const copied = document.execCommand("copy");
    box.remove();
    focused?.focus();
    return copied;
  }
}
