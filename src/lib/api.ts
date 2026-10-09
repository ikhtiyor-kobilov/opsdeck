import { ZodError, type ZodSchema } from "zod";
import { getCurrentUser, type SessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { isSameOrigin } from "@/lib/security";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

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
    const user = await getCurrentUser();
    if (!user) return apiError("Authentication required", 401);

    if (!SAFE_METHODS.has(request.method) && !isSameOrigin(request)) {
      return apiError("Cross-origin request blocked", 403);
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

export async function readBody<T>(request: Request, schema: ZodSchema<T>): Promise<T> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    throw new HttpError("Invalid JSON body", 400);
  }
  try {
    return schema.parse(payload);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new HttpError(
        error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "),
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

export function handleError(error: unknown) {
  if (error instanceof HttpError) return apiError(error.message, error.status);
  if (error instanceof ZodError) {
    return apiError("Validation failed", 422, error.issues);
  }
  console.error("[api]", error);
  const message = error instanceof Error ? error.message : "Unexpected server error";
  return apiError(message, 500);
}
