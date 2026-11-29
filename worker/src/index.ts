import { AuthError, createOwnerVerifier } from "./google-auth.ts";
import { InputError, OWNER_ID } from "./learning-data.ts";
import { createLearningService, PayloadTooLarge } from "./learning.ts";
import { createCatalogReader, createSheetsClient, SheetsError } from "./sheets.ts";
import { createSteelService } from "./steel.ts";

const API_BASE = "/api/v1";
const METHODS = new Map([
  ["/health", "GET"], ["/auth-config", "GET"], ["/me", "GET"], ["/catalog", "GET"], ["/state", "GET"],
  ["/daily-plan", "GET"],
  ["/attempts:sync", "POST"], ["/lesson-events:sync", "POST"], ["/settings", "PUT"],
  ["/steel/state", "GET"], ["/steel/sync", "POST"],
]);
const API_ERRORS = {
  400: ["invalid_request", "Invalid JSON or learning request."],
  401: ["unauthorized", "A valid Google ID token is required."],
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

export function createWorker(fetcher: typeof fetch = fetch) {
  const verifyOwner = createOwnerVerifier(fetcher);
  const sheets = createSheetsClient(fetcher);
  const catalog = createCatalogReader(sheets);
  const learning = createLearningService(sheets, catalog);
  const steel = createSteelService(sheets);

  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      const { pathname, origin } = new URL(request.url);
      if (pathname === "/learning" || pathname === "/learning/") {
        return new Response(null, { status: 302, headers: { Location: "/", "Cache-Control": "no-store" } });
      }
      if (pathname !== "/api" && !pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
      const endpoint = pathname.startsWith(API_BASE + "/") ? pathname.slice(API_BASE.length) : "";
      const method = METHODS.get(endpoint);
      if (!method) return failure(404);
      if (request.method !== method) return failure(405, { Allow: method });

      if (endpoint === "/health") return json({ status: "ok", apiVersion: "v1" });
      if (endpoint === "/auth-config") return json({ googleClientId: env.GOOGLE_OAUTH_CLIENT_ID || null });

      const suppliedOrigin = request.headers.get("Origin");
      const configured = env.ALLOWED_ORIGINS?.split(",").map((entry) => entry.trim()).filter(Boolean);
      if (method !== "GET" && suppliedOrigin !== null
          && (suppliedOrigin !== origin || (configured?.length && !configured.includes(suppliedOrigin)))) return failure(403);

      try {
        const sub = await verifyOwner(request, env.GOOGLE_OAUTH_CLIENT_ID, env.ALLOWED_GOOGLE_SUB);
        if (endpoint === "/me") return json({ userId: OWNER_ID });
        if (endpoint.startsWith("/steel/")) {
          const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sub));
          const owner = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
          const response = json({ owner, ...await steel(endpoint, request, env, owner) });
          response.headers.set("Cache-Control", "private, no-store");
          return response;
        }
        if (endpoint === "/catalog") return json(await catalog.published(env.GOOGLE_SERVICE_ACCOUNT_JSON, env.CATALOG_SPREADSHEET_ID));
        const response = json(await learning(endpoint, request, env));
        response.headers.set("Cache-Control", "private, no-store");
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
