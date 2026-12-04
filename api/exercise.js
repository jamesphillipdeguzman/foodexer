/**
 * Self-hosted Exercise API (Neon PostgreSQL first -> free-exercise-db -> wger fallback).
 * Zero RapidAPI dependency. Supports protected POST /api/exercise via ADMIN_API_SECRET.
 */
import crypto from "node:crypto";
import {
  getSql,
  normalizeFreeExerciseItem,
  slugify,
  writeThroughExercises,
} from "./db/neon.js";

const FREE_EXERCISE_DB_URL =
  "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json";

let cachedFreeExercises = null;
let cachedFreeExercisesAt = 0;
const FREE_CACHE_TTL_MS = 10 * 60 * 1000;

function timingSafeMatch(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string") {
    return false;
  }
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function getAdminSecret(req) {
  const auth = req.headers?.authorization || "";
  if (auth.startsWith("Bearer ")) {
    return auth.slice(7).trim();
  }
  const headerSecret = req.headers?.["x-admin-secret"];
  return typeof headerSecret === "string" ? headerSecret.trim() : "";
}

function mapDbRowToExercise(row) {
  const mediaUrls = Array.isArray(row.media_urls)
    ? row.media_urls.map((u) => String(u || "").trim()).filter(Boolean)
    : [];
  return {
    id: row.slug,
    slug: row.slug,
    name: row.name,
    bodyPart: row.body_part,
    target: row.target || "",
    equipment: row.equipment || "",
    secondaryMuscles: Array.isArray(row.secondary_muscles)
      ? row.secondary_muscles
      : [],
    instructions: Array.isArray(row.instructions) ? row.instructions : [],
    mediaUrls,
    media_urls: mediaUrls,
    gifUrl: mediaUrls[0] || "",
    level: row.level || null,
    mechanic: row.mechanic || null,
    category: row.category || null,
    metValue: row.met_value !== null ? Number(row.met_value) : null,
  };
}

async function getFreeExerciseCatalog() {
  if (
    cachedFreeExercises &&
    Date.now() - cachedFreeExercisesAt < FREE_CACHE_TTL_MS
  ) {
    return cachedFreeExercises;
  }
  const res = await fetch(FREE_EXERCISE_DB_URL, {
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    throw new Error(`free-exercise-db HTTP ${res.status}`);
  }
  const raw = await res.json();
  if (!Array.isArray(raw)) {
    throw new Error("Malformed free-exercise-db response");
  }
  cachedFreeExercises = raw.map((item) => normalizeFreeExerciseItem(item)).filter(Boolean);
  cachedFreeExercisesAt = Date.now();
  return cachedFreeExercises;
}

async function searchWgerFallback(keyword, limit) {
  if (!keyword) {
    return [];
  }
  try {
    const res = await fetch(
      `https://wger.de/api/v2/exerciseinfo/?language=2&limit=20`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) {
      return [];
    }
    const data = await res.json();
    const list = Array.isArray(data?.results) ? data.results : [];
    const q = keyword.toLowerCase();
    return list
      .map((item) => {
        const trans =
          item.translations?.find((t) => t.language === 2) ||
          item.translations?.[0];
        const name = String(trans?.name || "").trim();
        if (!name || !name.toLowerCase().includes(q)) {
          return null;
        }
        const desc = String(trans?.description || "")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        const mediaUrls = Array.isArray(item.images)
          ? item.images.map((i) => i.image).filter(Boolean)
          : [];
        return {
          id: `wger_${item.id}`,
          slug: `wger-${item.id}`,
          name,
          bodyPart: String(item.category?.name || "general").toLowerCase(),
          target: String(item.muscles?.[0]?.name_en || item.muscles?.[0]?.name || "").toLowerCase(),
          equipment: String(item.equipment?.[0]?.name || "body only").toLowerCase(),
          secondaryMuscles: Array.isArray(item.muscles_secondary)
            ? item.muscles_secondary.map((m) => m.name_en || m.name).filter(Boolean)
            : [],
          instructions: desc ? [desc] : [],
          mediaUrls,
          media_urls: mediaUrls,
          gifUrl: mediaUrls[0] || "",
          level: null,
          mechanic: null,
          category: item.category?.name || null,
          metValue: 4.5,
        };
      })
      .filter(Boolean)
      .slice(0, limit);
  } catch {
    return [];
  }
}

async function tryRapidApiExercise(bodyPart, q, limit) {
  const apiKey = process.env.FOODEXER_API_KEY;
  if (!apiKey) {
    return { ok: false, reason: "RapidAPI key not configured on server." };
  }
  const pathPart = bodyPart
    ? `/exercises/bodyPart/${encodeURIComponent(bodyPart)}`
    : `/exercises/name/${encodeURIComponent(q)}`;
  try {
    const res = await fetch(
      `https://exercisedb.p.rapidapi.com${pathPart}?limit=${limit}&offset=0`,
      {
        headers: {
          "x-rapidapi-key": apiKey,
          "x-rapidapi-host": "exercisedb.p.rapidapi.com",
        },
        signal: AbortSignal.timeout(7000),
      }
    );
    if (!res.ok) {
      return { ok: false, reason: `RapidAPI returned HTTP ${res.status}.` };
    }
    const payload = await res.json();
    if (!Array.isArray(payload) || payload.length === 0) {
      return { ok: false, reason: "RapidAPI returned no exercises." };
    }
    const exercises = payload
      .map((item) => {
        if (!item?.id || !item?.name) return null;
        return {
          id: String(item.id),
          slug: slugify(item.id),
          name: String(item.name).trim(),
          bodyPart: String(item.bodyPart || "").trim(),
          target: String(item.target || "").trim(),
          equipment: String(item.equipment || "").trim(),
          secondaryMuscles: Array.isArray(item.secondaryMuscles)
            ? item.secondaryMuscles
            : [],
          instructions: Array.isArray(item.instructions)
            ? item.instructions
            : [],
          mediaUrls: item.gifUrl ? [item.gifUrl] : [],
          media_urls: item.gifUrl ? [item.gifUrl] : [],
          gifUrl: item.gifUrl || "",
        };
      })
      .filter(Boolean);
    return exercises.length > 0
      ? { ok: true, exercises }
      : { ok: false, reason: "RapidAPI returned no valid exercises." };
  } catch {
    return { ok: false, reason: "RapidAPI request failed or timed out." };
  }
}

async function handleGet(req, res) {
  const bodyPart = String(req.query.bodyPart ?? req.query.body_part ?? "")
    .trim()
    .toLowerCase();
  const target = String(req.query.target ?? "").trim().toLowerCase();
  const equipment = String(req.query.equipment ?? "").trim().toLowerCase();
  const q = String(req.query.q ?? req.query.query ?? "").trim().toLowerCase();
  const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 24, 1), 60);
  const offset = Math.max(Number.parseInt(req.query.offset, 10) || 0, 0);
  const requestedProvider = String(
    req.query.provider ?? req.headers?.["x-api-provider"] ?? "neon"
  )
    .trim()
    .toLowerCase();

  let fallbackReason = null;

  if (requestedProvider === "rapidapi" && (bodyPart || q)) {
    const rapid = await tryRapidApiExercise(bodyPart, q, limit);
    if (rapid.ok) {
      res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=1800");
      return res.status(200).json({
        source: "rapidapi",
        actualSource: "rapidapi",
        exercises: rapid.exercises,
        total: rapid.exercises.length,
      });
    }
    fallbackReason = "RapidAPI is unavailable. Serving results from Self-Hosted Neon DB.";
  }

  const sql = getSql();

  // 1. Search Neon PostgreSQL first
  if (sql) {
    try {
      const bpLike = bodyPart ? `%${bodyPart}%` : "%";
      const tgtLike = target ? `%${target}%` : "%";
      const eqLike = equipment ? `%${equipment}%` : "%";
      const qLike = q ? `%${q}%` : "%";

      const rows = await sql`
        SELECT
          slug, name, body_part, target, equipment,
          secondary_muscles, instructions, media_urls,
          level, mechanic, category, met_value
        FROM exercises
        WHERE LOWER(body_part) LIKE ${bpLike}
          AND LOWER(target) LIKE ${tgtLike}
          AND LOWER(equipment) LIKE ${eqLike}
          AND (
            LOWER(name) LIKE ${qLike}
            OR LOWER(target) LIKE ${qLike}
            OR LOWER(equipment) LIKE ${qLike}
          )
        ORDER BY name ASC
        LIMIT ${limit} OFFSET ${offset}
      `;

      if (rows.length > 0) {
        const exercises = rows.map(mapDbRowToExercise);
        res.setHeader(
          "Cache-Control",
          "s-maxage=3600, stale-while-revalidate=86400"
        );
        return res.status(200).json({
          source: "neon",
          actualSource: "neon",
          ...(fallbackReason ? { fallbackReason } : {}),
          exercises,
          total: exercises.length,
        });
      }
    } catch {
      // Fall through to open-source fallback if DB table is empty or unreachable
    }
  }

  // 2. Free open-source dataset fallback (free-exercise-db)
  try {
    const catalog = await getFreeExerciseCatalog();
    const filtered = catalog.filter((item) => {
      if (bodyPart && item.bodyPart.toLowerCase() !== bodyPart) {
        return false;
      }
      if (target && !item.target.toLowerCase().includes(target)) {
        return false;
      }
      if (equipment && !item.equipment.toLowerCase().includes(equipment)) {
        return false;
      }
      if (q) {
        const haystack = [
          item.name,
          item.bodyPart,
          item.target,
          item.equipment,
          ...(item.secondaryMuscles || []),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) {
          return false;
        }
      }
      return true;
    });

    const sliced = filtered.slice(offset, offset + limit);
    if (sliced.length > 0) {
      await writeThroughExercises(sql, sliced);
      res.setHeader(
        "Cache-Control",
        "s-maxage=3600, stale-while-revalidate=86400"
      );
      return res.status(200).json({
        source: "free-exercise-db",
        actualSource: "free-exercise-db",
        ...(fallbackReason ? { fallbackReason } : {}),
        exercises: sliced,
        total: filtered.length,
      });
    }

    // 3. Secondary free fallback (wger)
    const wgerItems = await searchWgerFallback(q || target || bodyPart, limit);
    if (wgerItems.length > 0) {
      await writeThroughExercises(sql, wgerItems);
    }

    res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=1800");
    return res.status(200).json({
      source: wgerItems.length > 0 ? "wger" : "free-exercise-db",
      exercises: wgerItems,
      total: wgerItems.length,
    });
  } catch {
    return res.status(502).json({
      error: "Unable to load exercises from database or free fallback sources.",
    });
  }
}

async function handlePost(req, res) {
  const expectedSecret = process.env.ADMIN_API_SECRET;
  if (!expectedSecret) {
    return res
      .status(503)
      .json({ error: "Admin endpoint is not configured on the server." });
  }

  const providedSecret = getAdminSecret(req);
  if (!timingSafeMatch(providedSecret, expectedSecret)) {
    return res.status(401).json({ error: "Unauthorized." });
  }

  const sql = getSql();
  if (!sql) {
    return res
      .status(503)
      .json({ error: "DATABASE_URL is not configured on the server." });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const bodyPart =
    typeof (body.bodyPart ?? body.body_part) === "string"
      ? (body.bodyPart ?? body.body_part).trim().toLowerCase()
      : "";

  if (!name || !bodyPart) {
    return res
      .status(400)
      .json({ error: "Both 'name' and 'bodyPart' are required." });
  }

  const slug = slugify(body.slug || name);
  const target = typeof body.target === "string" ? body.target.trim() : bodyPart;
  const equipment =
    typeof body.equipment === "string" ? body.equipment.trim() : "body only";
  const secondaryMuscles = Array.isArray(body.secondaryMuscles)
    ? body.secondaryMuscles.map((m) => String(m).trim()).filter(Boolean)
    : [];
  const instructions = Array.isArray(body.instructions)
    ? body.instructions.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const mediaUrls = Array.isArray(body.mediaUrls)
    ? body.mediaUrls.map((u) => String(u).trim()).filter((u) => u.startsWith("https://"))
    : [];
  const level = typeof body.level === "string" ? body.level.trim() : null;
  const mechanic = typeof body.mechanic === "string" ? body.mechanic.trim() : null;
  const category = typeof body.category === "string" ? body.category.trim() : "strength";
  const metValue =
    typeof body.metValue === "number" && Number.isFinite(body.metValue)
      ? body.metValue
      : 4.5;

  try {
    const inserted = await sql`
      INSERT INTO exercises (
        slug, name, body_part, target, equipment,
        secondary_muscles, instructions, media_urls,
        level, mechanic, category, met_value, is_custom
      ) VALUES (
        ${slug}, ${name}, ${bodyPart}, ${target}, ${equipment},
        ${JSON.stringify(secondaryMuscles)}::jsonb,
        ${JSON.stringify(instructions)}::jsonb,
        ${JSON.stringify(mediaUrls)}::jsonb,
        ${level}, ${mechanic}, ${category}, ${metValue}, TRUE
      )
      ON CONFLICT (slug) DO UPDATE SET
        name = EXCLUDED.name,
        body_part = EXCLUDED.body_part,
        target = EXCLUDED.target,
        equipment = EXCLUDED.equipment,
        secondary_muscles = EXCLUDED.secondary_muscles,
        instructions = EXCLUDED.instructions,
        media_urls = EXCLUDED.media_urls,
        level = EXCLUDED.level,
        mechanic = EXCLUDED.mechanic,
        category = EXCLUDED.category,
        met_value = EXCLUDED.met_value,
        is_custom = TRUE
      RETURNING slug, name, body_part, target, equipment, secondary_muscles, instructions, media_urls, level, mechanic, category, met_value
    `;

    return res.status(201).json({
      source: "neon",
      exercise: mapDbRowToExercise(inserted[0]),
    });
  } catch {
    return res.status(500).json({ error: "Failed to save custom exercise." });
  }
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    return handleGet(req, res);
  }
  if (req.method === "POST") {
    return handlePost(req, res);
  }
  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ error: "Method not allowed." });
}
