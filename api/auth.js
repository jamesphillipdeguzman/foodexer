/**
 * Authentication API: Signup, Login, Session Check (GET), and Logout.
 * Uses bcryptjs (cost 12) and HTTP-only HS256 JWT cookies.
 */
import bcrypt from "bcryptjs";
import { getSql } from "./db/neon.js";
import {
  clearSessionCookie,
  getAuthenticatedUser,
  getJwtSecret,
  setSessionCookie,
  signSessionToken,
  verifySameOrigin,
} from "./db/session.js";

const BCRYPT_ROUNDS = 12;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Precomputed dummy hash for constant-time rejection when email does not exist
const DUMMY_BCRYPT_HASH =
  "$2b$12$C6UzMDM.H6dfI/f/IKxGhu5h0K8rV3vF0yP9x1vW2K9q3r1W2K9q3";

function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

async function handleGetSession(req, res, sql) {
  res.setHeader("Cache-Control", "no-store");
  if (!sql || !getJwtSecret()) {
    return res.status(200).json({ user: null });
  }
  const user = await getAuthenticatedUser(req, sql);
  return res.status(200).json({ user: user || null });
}

async function handleSignup(req, res, sql) {
  if (!getJwtSecret()) {
    return res.status(503).json({
      error: "Authentication is not configured on the server (AUTH_JWT_SECRET missing).",
    });
  }
  if (!sql) {
    return res.status(503).json({
      error: "Database is not configured on the server.",
    });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";

  if (!name || name.length > 100) {
    return res.status(400).json({ error: "Please enter your name (1–100 characters)." });
  }
  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({
      error: "Password must be between 8 and 128 characters.",
    });
  }

  try {
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const inserted = await sql`
      INSERT INTO public.users (name, email, password_hash)
      VALUES (${name}, ${email}, ${passwordHash})
      RETURNING id, name, email
    `;

    const user = {
      id: Number(inserted[0].id),
      name: inserted[0].name,
      email: inserted[0].email,
    };

    const token = signSessionToken(user);
    setSessionCookie(req, res, token);
    res.setHeader("Cache-Control", "no-store");
    return res.status(201).json({ user });
  } catch (err) {
    if (err?.code === "23505") {
      return res.status(409).json({
        error: "An account with this email already exists.",
      });
    }
    return res.status(500).json({ error: "Unable to create account." });
  }
}

async function handleLogin(req, res, sql) {
  if (!getJwtSecret()) {
    return res.status(503).json({
      error: "Authentication is not configured on the server (AUTH_JWT_SECRET missing).",
    });
  }
  if (!sql) {
    return res.status(503).json({
      error: "Database is not configured on the server.",
    });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";

  if (!email || !password || password.length > 128) {
    return res.status(400).json({ error: "Email and password are required." });
  }

  try {
    const rows = await sql`
      SELECT id, name, email, password_hash
      FROM public.users
      WHERE email = ${email}
      LIMIT 1
    `;

    const record = rows[0];
    const hashToCheck = record?.password_hash || DUMMY_BCRYPT_HASH;
    const isMatch = await bcrypt.compare(password, hashToCheck);

    if (!record || !isMatch) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const user = {
      id: Number(record.id),
      name: record.name,
      email: record.email,
    };

    const token = signSessionToken(user);
    setSessionCookie(req, res, token);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ user });
  } catch {
    return res.status(500).json({ error: "Unable to sign in right now." });
  }
}

async function handleLogout(req, res) {
  clearSessionCookie(req, res);
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({ ok: true });
}

export default async function handler(req, res) {
  const sql = getSql();

  if (req.method === "GET") {
    return handleGetSession(req, res, sql);
  }

  if (req.method === "POST") {
    if (!verifySameOrigin(req)) {
      return res.status(403).json({ error: "Forbidden origin." });
    }
    const action = String(req.query?.action || "").trim().toLowerCase();
    if (action === "signup") {
      return handleSignup(req, res, sql);
    }
    if (action === "login") {
      return handleLogin(req, res, sql);
    }
    if (action === "logout") {
      return handleLogout(req, res);
    }
    return res.status(400).json({ error: "Invalid auth action." });
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ error: "Method not allowed." });
}
