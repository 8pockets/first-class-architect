import { createRemoteJWKSet, customFetch, errors, jwtVerify } from "jose";

const GOOGLE_JWKS = new URL("https://www.googleapis.com/oauth2/v3/certs");
const INVALID_TOKEN_CODES = new Set([
  "ERR_JWT_EXPIRED", "ERR_JWT_INVALID", "ERR_JWT_CLAIM_VALIDATION_FAILED", "ERR_JWS_INVALID",
  "ERR_JWS_SIGNATURE_VERIFICATION_FAILED", "ERR_JWKS_NO_MATCHING_KEY", "ERR_JOSE_ALG_NOT_ALLOWED",
  "ERR_JOSE_NOT_SUPPORTED",
]);

export class AuthError extends Error {
  readonly status: 401 | 403 | 503;

  constructor(status: 401 | 403 | 503) {
    super("Google sign-in failed");
    this.status = status;
  }
}

export function bearerToken(header: string | null): string | undefined {
  if (!header || header.length > 16_384) return undefined;
  return /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(header)?.[1];
}

export function createGoogleIdTokenVerifier(fetcher: typeof fetch) {
  const googleKeys = createRemoteJWKSet(GOOGLE_JWKS, { [customFetch]: fetcher, timeoutDuration: 5000 });

  return async function verifyGoogleIdToken(token: string, clientId: string) {
    try {
      const { payload } = await jwtVerify(token, googleKeys, {
        algorithms: ["RS256"],
        issuer: ["https://accounts.google.com", "accounts.google.com"],
        audience: clientId,
        requiredClaims: ["exp", "iat", "sub"],
      });
      if (typeof payload.sub !== "string" || !payload.sub || typeof payload.iat !== "number"
          || payload.iat > Date.now() / 1000 + 60
          || ((Array.isArray(payload.aud) || payload.azp !== undefined) && payload.azp !== clientId)) {
        throw new AuthError(401);
      }
      return { sub: payload.sub, nonce: payload.nonce };
    } catch (error) {
      if (error instanceof AuthError) throw error;
      if (error instanceof errors.JOSEError && INVALID_TOKEN_CODES.has(error.code)) throw new AuthError(401);
      throw new AuthError(503);
    }
  };
}

export function createOwnerVerifier(fetcher: typeof fetch) {
  const verify = createGoogleIdTokenVerifier(fetcher);
  return async function verifyOwner(request: Request, clientId?: string, allowedSub?: string) {
    const token = bearerToken(request.headers.get("Authorization"));
    if (!token) throw new AuthError(401);
    if (!clientId || !allowedSub) throw new AuthError(503);
    const { sub } = await verify(token, clientId);
    if (sub !== allowedSub) throw new AuthError(403);
    return sub;
  };
}
