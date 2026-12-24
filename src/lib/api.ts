import { randomUUID } from "node:crypto";
import { z, ZodError } from "zod";
import { createLogger, serializeError } from "@/lib/logger";
import { getAuthContext, type SessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { isSameOrigin } from "@/lib/security";
import { sectionOfApi } from "@/lib/sections";
import { sectionsFor } from "@/lib/settings";
import { isId } from "@/lib/utils";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const log = createLogger("api");

export function json<T>(data: T, status = 200) {
  return Response.json(data, { status });
}

export function apiError(message: string, status = 400, extra?: unknown) {
  return Response.json({ error: message, details: extra ?? null }, { status });
}

export type ApiContext = {
  user: SessionUser;
  request: Request;
  params: Record<string, string | string[]>;
};

type Handler = (ctx: ApiContext) => Promise<Response>;

type RouteContext = { params: Promise<Record<string, string | string[]>> } | undefined;

export function withAuth(handler: Handler) {
  return async (request: Request, context?: RouteContext): Promise<Response> => {
    const auth = await getAuthContext();
    if (!auth) return apiError("Authentication required", 401);
    const { user } = auth;
    const { pathname } = new URL(request.url);
    if (user.mustChangePassword && !pathname.startsWith("/api/auth/")) {
      return apiError("Change the temporary password first", 403);
    }
    // Hiding a section in the menu alone would leave its data one request away.
    const section = sectionOfApi(pathname);
    if (section && !(await sectionsFor(user.role)).has(section)) return apiError("This section is switched off for your role", 403);

    if (!SAFE_METHODS.has(request.method)) {
      if (auth.readOnly) return apiError("This API token is read-only", 403);
      // Bearer-token callers do not carry ambient cookies, so CSRF does not
      // apply to them; browser sessions must be same-origin.
      if (auth.via === "session" && !isSameOrigin(request)) {
        return apiError("Cross-origin request blocked", 403);
      }
    }

    try {
      const params = (await context?.params) ?? {};
      return await handler({ user, request, params });
    } catch (error) {
      return handleError(error);
    }
  };
}

export function withWriter(handler: Handler, permission = "content:write") {
  return withAuth(async (ctx) => {
    if (!hasPermission(ctx.user.role, permission)) {
      return apiError("Insufficient permissions", 403);
    }
    return handler(ctx);
  });
}

/** Authenticated + a specific RBAC permission (any method). */
export function withPermission(permission: string, handler: Handler) {
  return withAuth(async (ctx) => {
    if (!hasPermission(ctx.user.role, permission)) {
      return apiError("Insufficient permissions", 403);
    }
    return handler(ctx);
  });
}

/** Parses a positive integer route param or throws a 400. */
export function idParam(params: Record<string, string | string[]>, key = "id"): number {
  const raw = params[key];
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  if (!isId(value)) throw new HttpError(`Invalid ${key}`, 400);
  return value;
}

type EditShape<S extends z.ZodRawShape> = {
  [K in keyof S]: z.ZodOptional<S[K] extends z.ZodDefault<infer Inner extends z.core.SomeType> ? Inner : S[K]>;
};

/**
 * The schema of an edit: every field may be left out. `partial()` is not enough,
 * because it still fills in the defaults of the fields that were not sent, and
 * renaming a finished task would reopen it.
 */
export function editOf<S extends z.ZodRawShape>(schema: z.ZodObject<S>): z.ZodObject<EditShape<S>> {
  const fields = Object.entries(schema.shape).map(([key, field]) => [key, z.optional(field instanceof z.ZodDefault ? field.unwrap() : field)]);
  return z.object(Object.fromEntries(fields) as EditShape<S>);
}

/** Enough to correct a form; a hostile body can produce hundreds of thousands. */
const MAX_REPORTED_ISSUES = 10;

/** Larger than any form in the app; files and imports set their own limit. */
const MAX_BODY_BYTES = 1_000_000;

/**
 * Reads the body up to a limit. Some routes answer before sign-in, so an
 * endless body must not fill the memory. The stream is counted because the
 * length header is optional and the sender writes it.
 */
export async function readBytes(request: Request, limit = MAX_BODY_BYTES, message = "Payload too large"): Promise<Buffer<ArrayBuffer>> {
  if (Number(request.headers.get("content-length")) > limit) throw new HttpError(message, 413);
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      throw new HttpError(message, 413);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function readText(request: Request, limit?: number, message?: string): Promise<string> {
  return (await readBytes(request, limit, message)).toString("utf8");
}

export async function readBody<S extends z.ZodTypeAny>(request: Request, schema: S, limit?: number): Promise<z.output<S>> {
  const raw = await readText(request, limit);
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new HttpError("Invalid JSON body", 400);
  }
  try {
    const input: unknown = schema.parse(payload);
    // Unknown fields are dropped. When nothing else was sent the caller has the
    // wrong field name or method, and "ok" would hide that.
    const isEmpty = (value: unknown) => typeof value === "object" && value !== null && !Array.isArray(value) && Object.values(value).every((field) => field === undefined);
    if (isEmpty(input) && !isEmpty(payload)) throw new HttpError(`No known fields in the request: ${Object.keys(payload as object).join(", ")}`, 422);
    return input as z.output<S>;
  } catch (error) {
    if (error instanceof ZodError) {
      throw new HttpError(
        error.issues.slice(0, MAX_REPORTED_ISSUES).map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "),
        422,
      );
    }
    throw error;
  }
}

export class HttpError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Constraint violations are the caller's mistake, not a server failure. */
function databaseConflict(error: unknown) {
  const code = [error, (error as { cause?: unknown } | null)?.cause]
    .map((e) => (e as { code?: unknown } | null | undefined)?.code)
    .find((value): value is string => typeof value === "string");
  if (code === "23505") return apiError("An entry with this name or code already exists", 409);
  // A number too large for its column, not a number at all, a zero byte in a text.
  if (code === "22003" || code === "22P02" || code === "22021") return apiError("Invalid value in the request", 400);
  if (code === "23503") return apiError("A linked record no longer exists. Reload and try again.", 422);
  return null;
}

export function handleError(error: unknown) {
  if (error instanceof HttpError) return apiError(error.message, error.status);
  if (error instanceof ZodError) {
    // Lead with the first concrete problem so a form can show it as is.
    const [first] = error.issues;
    const where = first?.path.join(".");
    return apiError(first ? `${where ? `${where}: ` : ""}${first.message}` : "Validation failed", 422, error.issues.slice(0, MAX_REPORTED_ISSUES));
  }
  const conflict = databaseConflict(error);
  if (conflict) return conflict;
  // Never echo internal error text (SQL, constraint and table names, stack
  // frames) to the client. The full detail goes to the structured log under
  // a request id the user can quote back to an operator.
  const requestId = randomUUID();
  log.error("unhandled route error", { requestId, err: serializeError(error) });
  return apiError("Unexpected server error", 500, { requestId });
}
