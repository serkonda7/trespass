// Auth helpers that do not depend on the TanStack Start request context.
// Request-bound helpers live in ./session.ts.
import type { AuthCtx, Role } from "@trespass/shared/authz/ctx";
import { type AppDb, getDb } from "../db/client";
import { getEnv } from "../env";
import { type Auth, createAuth } from "./auth";
import { type AuthHandler, createAuthHandler } from "./handler";
import { loadAuthCtx } from "./users";

let instance: Auth | undefined;

/** The process-wide Better Auth instance (on getDb()). */
export function getAuth(): Auth {
  instance ??= createAuth({ db: getDb(), env: getEnv() });
  return instance;
}

let handlerInstance: AuthHandler | undefined;

/** The /api/auth/* HTTP handler: Better Auth plus the per-username sign-in lockout. */
export function getAuthHandler(): AuthHandler {
  const env = getEnv();
  handlerInstance ??= createAuthHandler({
    auth: getAuth(),
    secret: env.BETTER_AUTH_SECRET,
    origin: env.ORIGIN,
  });
  return handlerInstance;
}

/** Thrown by require* helpers; server routes turn it into a Response (see withAuth). */
export class HttpError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 429,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/**
 * Resolves the AuthCtx for a set of request headers: valid session and an
 * active (not disabled) user, with role and group memberships loaded.
 */
export async function authCtxFromHeaders(
  headers: Headers,
  deps: { auth: Auth; db: AppDb } = { auth: getAuth(), db: getDb() },
): Promise<AuthCtx | null> {
  const session = await deps.auth.api.getSession({ headers });
  if (!session) return null;
  return loadAuthCtx(deps.db, session.user.id);
}

const perRequest = new WeakMap<Request, Promise<AuthCtx | null>>();

/** AuthCtx for a given Request, memoized per request object. */
export function authCtxFromRequest(request: Request): Promise<AuthCtx | null> {
  let p = perRequest.get(request);
  if (!p) {
    p = authCtxFromHeaders(request.headers);
    perRequest.set(request, p);
  }
  return p;
}

const SESSION_CACHE_TTL_MS = 30_000;
const SESSION_CACHE_MAX = 1000;
const sessionUserCache = new Map<string, { userId: string; until: number }>();

function sessionCookieValue(headers: Headers): string | null {
  const raw = headers.get("cookie");
  if (!raw) return null;
  const https = new URL(getEnv().ORIGIN).protocol === "https:";
  const name = `${https ? "__Host-tr" : "tr"}.session_token`;
  for (const part of raw.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim() || null;
  }
  return null;
}

/**
 * Like authCtxFromRequest, but caches the session-token -> userId lookup for
 * 30 s (never past the session's expiresAt). For hot GET endpoints only
 * (tiles, files). loadAuthCtx still runs on every call, so disabled users and
 * role/group changes apply at once. Tradeoff: a signed-out or revoked session
 * can still read tiles/photos for up to 30 s. Only successful lookups are cached.
 */
export function authCtxFromRequestCached(
  request: Request,
  deps: { auth: Auth; db: AppDb } = { auth: getAuth(), db: getDb() },
): Promise<AuthCtx | null> {
  let p = perRequest.get(request);
  if (!p) {
    p = resolveCached(request.headers, deps);
    perRequest.set(request, p);
  }
  return p;
}

async function resolveCached(
  headers: Headers,
  deps: { auth: Auth; db: AppDb },
): Promise<AuthCtx | null> {
  const key = sessionCookieValue(headers);
  if (!key) return authCtxFromHeaders(headers, deps);
  const now = Date.now();
  const hit = sessionUserCache.get(key);
  if (hit && hit.until > now) return loadAuthCtx(deps.db, hit.userId);
  if (hit) sessionUserCache.delete(key);
  const session = await deps.auth.api.getSession({ headers });
  if (!session) return null;
  const expires = new Date(session.session.expiresAt).getTime();
  const until = Math.min(now + SESSION_CACHE_TTL_MS, expires);
  if (until > now) {
    if (sessionUserCache.size >= SESSION_CACHE_MAX) {
      const oldest = sessionUserCache.keys().next().value;
      if (oldest !== undefined) sessionUserCache.delete(oldest);
    }
    sessionUserCache.set(key, { userId: session.user.id, until });
  }
  return loadAuthCtx(deps.db, session.user.id);
}

/** Throws HttpError(403) unless ctx has one of the roles. Returns ctx for chaining. */
export function requireRole(ctx: AuthCtx, ...roles: Role[]): AuthCtx {
  if (!roles.includes(ctx.role)) throw new HttpError(403, "Forbidden");
  return ctx;
}

export function httpErrorResponse(err: HttpError): Response {
  return Response.json({ error: err.message }, { status: err.status });
}

/**
 * Wraps a server-route handler: resolves ctx (401 JSON when signed out),
 * optionally checks roles, and maps HttpError to a JSON Response.
 */
export function withAuth<A extends { request: Request }>(
  handler: (args: A, ctx: AuthCtx) => Response | Promise<Response>,
  opts: {
    roles?: Role[];
    /** Test seam: defaults to the request's Better Auth session. */
    resolve?: (request: Request) => Promise<AuthCtx | null>;
  } = {},
): (args: A) => Promise<Response> {
  const resolve = opts.resolve ?? authCtxFromRequest;
  return async (args) => {
    try {
      const ctx = await resolve(args.request);
      if (!ctx) throw new HttpError(401, "Not authenticated");
      if (opts.roles) requireRole(ctx, ...opts.roles);
      return await handler(args, ctx);
    } catch (err) {
      if (err instanceof HttpError) return httpErrorResponse(err);
      throw err;
    }
  };
}
