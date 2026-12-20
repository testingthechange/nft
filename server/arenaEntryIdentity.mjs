// Verify Clerk session JWTs on the server before any registration action.
// Fail closed when issuer/JWKS are not configured; never trust client user IDs.
import { createPublicKey, verify as verifySignature } from "node:crypto";

const decode = (part) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

export async function verifyClerkRegistrationIdentity({
  authorization, issuer = process.env.CLERK_JWT_ISSUER,
  audience = process.env.CLERK_JWT_AUDIENCE,
  fetchImpl = fetch, now = Math.floor(Date.now() / 1000)
} = {}) {
  if (!issuer || !issuer.startsWith("https://") || !/^https:\/\/[^/?#]+$/.test(issuer))
    throw Error("CLERK_ISSUER_NOT_CONFIGURED");
  if (typeof authorization !== "string" || !authorization.startsWith("Bearer ") ||
      authorization.length <= "Bearer ".length)
    throw Error("CLERK_SESSION_TOKEN_MISSING");
  const token = authorization.slice(7);
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some(part => !part || part.length > 8192))
    throw Error("CLERK_TOKEN_FORMAT_INVALID");
  let header, payload;
  try {
    header = decode(parts[0]);
    payload = decode(parts[1]);
  } catch {
    throw Error("CLERK_TOKEN_DECODE_INVALID");
  }
  if (header?.alg !== "RS256" || typeof header.kid !== "string" || !header.kid ||
      (header.typ && header.typ !== "JWT"))
    throw Error("CLERK_JWT_HEADER_INVALID");
  if (payload?.iss !== issuer)
    throw Error("CLERK_JWT_ISSUER_MISMATCH");
  if (!Number.isSafeInteger(payload?.exp) || payload.exp <= now ||
      !Number.isSafeInteger(payload?.iat) || payload.iat > now + 60 ||
      (payload.nbf != null && (!Number.isSafeInteger(payload.nbf) || payload.nbf > now + 60)))
    throw Error("CLERK_JWT_TIME_CLAIMS_INVALID");
  if (typeof payload?.sub !== "string" || !/^user_[A-Za-z0-9]+$/.test(payload.sub))
    throw Error("CLERK_JWT_SUBJECT_INVALID");
  if (typeof payload?.sid !== "string" || !payload.sid.startsWith("sess_"))
    throw Error("CLERK_JWT_SESSION_ID_INVALID");
  if (audience && !(Array.isArray(payload.aud)
    ? payload.aud.includes(audience) : payload.aud === audience))
    throw Error("CLERK_SESSION_AUDIENCE_MISMATCH");
  if (payload.azp && payload.azp !== "https://thirdparty-tz9x.onrender.com")
    throw Error("CLERK_SESSION_ORIGIN_MISMATCH");
  const jwksUrl = issuer + "/.well-known/jwks.json";
  let response, jwks;
  try {
    response = await fetchImpl(jwksUrl, {cache:"no-store",signal:AbortSignal.timeout(8000)});
    if (!response.ok) throw Error("JWKS_HTTP");
    jwks = await response.json();
  } catch {
    throw Error("CLERK_JWKS_UNAVAILABLE");
  }
  const keys = Array.isArray(jwks?.keys) ? jwks.keys : [];
  const jwk = keys.find(key => key.kid === header.kid && key.kty === "RSA" &&
    (!key.use || key.use === "sig") && (!key.alg || key.alg === "RS256"));
  if (!jwk) throw Error("CLERK_SIGNING_KEY_NOT_FOUND");
  let valid = false;
  try {
    valid = verifySignature("RSA-SHA256",
      Buffer.from(parts[0] + "." + parts[1]),
      createPublicKey({key:jwk,format:"jwk"}),
      Buffer.from(parts[2],"base64url"));
  } catch {
    throw Error("CLERK_SIGNATURE_VERIFICATION_ERROR");
  }
  if (!valid) throw Error("CLERK_SIGNATURE_INVALID");
  return Object.freeze({verified:true,userId:payload.sub,sessionId:payload.sid});
}

