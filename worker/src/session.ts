import { SignJWT, jwtVerify } from "jose";
import { AuthError } from "./google-auth.ts";

const NAME = "__Host-architect-session";
const SIGNED_OUT = "__Host-architect-signed-out";
const TYPE = "architect-session+jwt";
const DAY = 24 * 60 * 60;
const LIFETIME = 30 * DAY;

function settings(request: Request, env: Env) {
  const { GOOGLE_OAUTH_CLIENT_ID, ALLOWED_GOOGLE_SUB, SESSION_SIGNING_KEY } = env;
  if (!GOOGLE_OAUTH_CLIENT_ID || !ALLOWED_GOOGLE_SUB || !/^[a-f0-9]{64}$/i.test(SESSION_SIGNING_KEY ?? "")) {
    throw new AuthError(503);
  }
  return {
    key: new TextEncoder().encode(SESSION_SIGNING_KEY),
    issuer: new URL(request.url).origin,
    audience: GOOGLE_OAUTH_CLIENT_ID,
    subject: ALLOWED_GOOGLE_SUB,
  };
}

function cookie(name: string, value: string, maxAge: number) {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}

export async function sessionCookie(request: Request, env: Env, sub: string) {
  const { key, issuer, audience } = settings(request, env);
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256", typ: TYPE })
    .setIssuer(issuer).setAudience(audience).setSubject(sub)
    .setIssuedAt().setExpirationTime(`${LIFETIME}s`)
    .sign(key);
  return cookie(NAME, token, LIFETIME);
}

export async function signInHeaders(request: Request, env: Env, sub: string): Promise<HeadersInit> {
  return [
    ["Set-Cookie", await sessionCookie(request, env, sub)],
    ["Set-Cookie", cookie(SIGNED_OUT, "", 0)],
  ];
}

export function signOutHeaders(): HeadersInit {
  // A renewal response already in flight must not restore a signed-out browser.
  return [
    ["Set-Cookie", cookie(NAME, "", 0)],
    ["Set-Cookie", cookie(SIGNED_OUT, "1", LIFETIME + DAY)],
  ];
}

export async function verifySession(request: Request, env: Env) {
  const cookies = request.headers.get("Cookie") ?? "";
  const session = cookies.match(/(?:^|;\s*)__Host-architect-session=([\w.-]{1,2048})(?=;|$)/)?.[1];
  if (!session || /(?:^|;\s*)__Host-architect-signed-out=1(?=;|$)/.test(cookies)) throw new AuthError(401);
  const { key, issuer, audience, subject } = settings(request, env);
  try {
    const { payload } = await jwtVerify(session, key, {
      algorithms: ["HS256"], typ: TYPE, issuer, audience, subject, requiredClaims: ["exp", "iat"], maxTokenAge: LIFETIME,
    });
    const remaining = (payload.exp ?? 0) - Math.floor(Date.now() / 1000);
    return { sub: subject, renewable: remaining <= LIFETIME - DAY };
  } catch {
    throw new AuthError(401);
  }
}
