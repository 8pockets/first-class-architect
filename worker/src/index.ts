import { savedRecords, type RecordCard } from "./records.ts";
import { explanationImages } from "./explanation-images.ts";
import { AuthError, createOwnerVerifier } from "./google-auth.ts";
import { InputError, PayloadTooLarge } from "./request.ts";
import { sessionCookie, signInHeaders, signOutHeaders, verifySession } from "./session.ts";
import { createSheetsClient, SheetsError } from "./sheets.ts";
import { refreshReports } from "./reports.ts";
import { routes } from "./subjects.ts";
import { createSteelService } from "./steel.ts";

const API_BASE = "/api/v1";
const METHODS = new Map([
  ["/health", "GET"], ["/auth-config", "GET"], ["/me", "GET"],
  ["/auth/session", "POST, DELETE"],
  ["/steel/state", "GET"], ["/steel/sync", "POST"],
]);
const API_ERRORS = {
  400: ["invalid_request", "Invalid JSON or learning request."],
  401: ["unauthorized", "Sign-in is required."],
  403: ["forbidden", "This account is not allowed."],
  404: ["not_found", "API route not found."],
  405: ["method_not_allowed", "This method is not supported."],
  413: ["payload_too_large", "The request body is too large."],
  502: ["upstream_error", "Learning data is unavailable."],
  503: ["unavailable", "The service is temporarily unavailable."],
} as const;

function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Cache-Control", "no-store");
  return Response.json(data, { status, headers: responseHeaders });
}

function failure(status: keyof typeof API_ERRORS, headers?: HeadersInit): Response {
  const [code, message] = API_ERRORS[status];
  return json({ error: { code, message, requestId: crypto.randomUUID() } }, status, headers);
}

export function createWorker(fetcher: typeof fetch = fetch, cards: RecordCard[] = []) {
  const retired = cards.map(({ figure, explanation, choices, correct, ...metadata }) => metadata);
  const verifyOwner = createOwnerVerifier(fetcher);
  const sheets = createSheetsClient(fetcher);
  const steel = createSteelService(sheets);

  return {
    async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
      const { pathname, origin } = new URL(request.url);
      if (pathname === "/learning" || pathname === "/learning/") {
        return new Response(null, { status: 302, headers: { Location: "/", "Cache-Control": "no-store" } });
      }
      if (pathname !== "/api" && !pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
      const endpoint = pathname.startsWith(API_BASE + "/") ? pathname.slice(API_BASE.length) : "";
      const chapter = /^\/explanation-images\/([a-z][a-z0-9-]{0,39})$/.exec(endpoint)?.[1];
      const route = /^\/([a-z]+)\/(state|sync)$/.exec(endpoint);
      const subject = route && routes.get(route[1]);
      const action = subject ? "/steel/" + route[2] : endpoint;
      const allowed = chapter ? "GET" : METHODS.get(action);
      const method = request.method;
      if (!allowed) return failure(404);
      if (!allowed.split(", ").includes(method)) return failure(405, { Allow: allowed });

      if (endpoint === "/health") return json({ status: "ok", apiVersion: "v1" });
      if (endpoint === "/auth-config") return json({ googleClientId: env.GOOGLE_OAUTH_CLIENT_ID || null });

      const suppliedOrigin = request.headers.get("Origin");
      const configured = env.ALLOWED_ORIGINS?.split(",").map((entry) => entry.trim()).filter(Boolean);
      const sessionEndpoint = endpoint === "/auth/session";
      const steelEndpoint = Boolean(subject);
      const cookieAuth = (steelEndpoint || endpoint === "/me") && !request.headers.has("Authorization");
      if (method !== "GET" && (sessionEndpoint || cookieAuth) && suppliedOrigin !== origin) return failure(403);
      if (method !== "GET" && suppliedOrigin !== null
          && (suppliedOrigin !== origin || (configured?.length && !configured.includes(suppliedOrigin)))) return failure(403);

      try {
        if (chapter) return await explanationImages(env, sheets, origin, chapter, ctx) ?? failure(404);
        if (sessionEndpoint && method === "DELETE") {
          return json({}, 200, signOutHeaders());
        }
        const session = cookieAuth ? await verifySession(request, env) : undefined;
        const sub = session?.sub ?? await verifyOwner(request, env.GOOGLE_OAUTH_CLIENT_ID, env.ALLOWED_GOOGLE_SUB);
        if (sessionEndpoint) return json({}, 200, await signInHeaders(request, env, sub));
        if (endpoint === "/me") return json({ userId: "owner" });
        if (!subject) return failure(404);
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sub));
        const owner = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
        const journal = await steel(action, request, env, owner, subject);
        if (action === "/steel/sync" && ctx) {
          // The journal is already durable. Never turn a failed report into a failed append.
          ctx.waitUntil(refreshReports(env, origin, sheets, journal.operations,
            async () => (await steel("/steel/state", request, env, owner, subject)).operations, subject, retired,
          ).catch(() => console.warn("Review reports could not be refreshed")));
        }
        const mode = action === "/steel/state" && new URL(request.url).searchParams.get("records");
        const records = mode === "all" || mode === "stars"
          ? savedRecords(cards, journal.operations, subject, mode === "stars") : undefined;
        const response = json({ owner, ...journal, records });
        response.headers.set("Cache-Control", "private, no-store");
        if (action === "/steel/state" && session?.renewable && request.headers.get("Sec-Fetch-Site") === "same-origin") {
          response.headers.set("Set-Cookie", await sessionCookie(request, env, sub));
        }
        return response;
      } catch (error) {
        if (error instanceof AuthError) {
          return failure(error.status, error.status === 401 ? { "WWW-Authenticate": "Bearer" } : undefined);
        }
        if (error instanceof PayloadTooLarge) return failure(413);
        if (error instanceof InputError) return failure(400);
        if (error instanceof SheetsError) return failure(error.status, error.retryAfter ? { "Retry-After": error.retryAfter } : undefined);
        return failure(502);
      }
    },
  };
}

export default createWorker();
