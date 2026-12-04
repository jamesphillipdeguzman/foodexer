/**
 * Stateless HS256 JWT + HTTP-only cookie session helpers and CSRF origin checks.
 * Never exposes AUTH_JWT_SECRET or trusts client-supplied user IDs.
 */
import crypto from "node:crypto";

export const SESSION_COOKIE_NAME = "foodexer_session";
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + "=".repeat(padLen), "base64").toString("utf8");
}

export function getJwtSecret() {
  const secret = process.env.AUTH_JWT_SECRET;
  if (!secret || typeof secret !== "string" || secret.trim().length < 16) {
    return null;
  }
  return secret.trim();
}

export function signSessionToken(user) {
  const secret = getJwtSecret();
  if (!secret) {
    throw new Error("AUTH_JWT_SECRET is not configured.");
  }

  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const now = Math.floor(Date.now() / 1000);
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: String(user.id),
      email: user.email,
      iat: now,
      exp: now + SESSION_TTL_SECONDS,
    })
  );

  const signingInput = `${header}.${payload}`;
  const sig = crypto
    .createHmac("sha256", secret)
    .update(signingInput)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

  return `${signingInput}.${sig}`;
}

export function verifySessionToken(token) {
  const secret = getJwtSecret();
  if (!secret || typeof token !== "string") {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(payloadB64));
    const now = Math.floor(Date.now() / 1000);
    if (!payload?.sub || typeof payload.exp !== "number" || payload.exp <= now) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const raw = req.headers?.cookie || "";
  const cookies = {};
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function isHttpsRequest(req) {
  const proto = req.headers?.["x-forwarded-proto"];
  if (typeof proto === "string") {
    return proto.split(",")[0].trim() === "https";
  }
  return process.env.NODE_ENV === "production";
}

export function setSessionCookie(req, res, token) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push("Secure");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function clearSessionCookie(req, res) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ];
  if (isHttpsRequest(req)) {
    parts.push("Secure");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function verifySameOrigin(req) {
  const origin = req.headers?.origin;
  if (!origin) {
    return true;
  }
  const host = req.headers?.["x-forwarded-host"] || req.headers?.host;
  if (!host) {
    return false;
  }
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

export async function getAuthenticatedUser(req, sql) {
  if (!sql) {
    return null;
  }
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) {
    return null;
  }
  const claims = verifySessionToken(token);
  if (!claims) {
    return null;
  }
  const userId = Number.parseInt(claims.sub, 10);
  if (!Number.isInteger(userId) || userId <= 0) {
    return null;
  }

  try {
    const rows = await sql`
      SELECT id, name, email
      FROM public.users
      WHERE id = ${userId}
      LIMIT 1
    `;
    if (rows.length === 0) {
      return null;
    }
    return {
      id: Number(rows[0].id),
      name: rows[0].name,
      email: rows[0].email,
    };
  } catch {
    return null;
  }
}
