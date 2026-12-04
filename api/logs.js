/**
 * Per-user private daily logs API (GET, POST, POST?action=migrate, DELETE).
 * Every operation enforces ownership in SQL using the verified session user ID.
 */
import { getSql } from "./db/neon.js";
import { getAuthenticatedUser, verifySameOrigin } from "./db/session.js";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function toNullableNonNegNumber(val) {
  if (val === null || val === undefined || val === "") {
    return null;
  }
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) {
    return null;
  }
  return Math.round(num * 100) / 100;
}

function validateLogInput(raw) {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid log payload." };
  }

  const logDate = typeof raw.log_date === "string" ? raw.log_date.trim() : "";
  if (!DATE_REGEX.test(logDate)) {
    return { ok: false, error: "Valid log_date (YYYY-MM-DD) is required." };
  }

  const entryType =
    typeof raw.entry_type === "string" ? raw.entry_type.trim().toLowerCase() : "";
  if (entryType !== "food" && entryType !== "exercise") {
    return { ok: false, error: "entry_type must be 'food' or 'exercise'." };
  }

  const itemName =
    typeof raw.item_name === "string" ? raw.item_name.trim().slice(0, 200) : "";
  if (!itemName) {
    return { ok: false, error: "item_name is required." };
  }

  const metadata =
    raw.metadata && typeof raw.metadata === "object" && !Array.isArray(raw.metadata)
      ? raw.metadata
      : null;

  return {
    ok: true,
    entry: {
      log_date: logDate,
      entry_type: entryType,
      item_name: itemName,
      calories: toNullableNonNegNumber(raw.calories),
      protein: toNullableNonNegNumber(raw.protein),
      carbs: toNullableNonNegNumber(raw.carbs),
      fat: toNullableNonNegNumber(raw.fat),
      duration_minutes: toNullableNonNegNumber(raw.duration_minutes),
      metadata,
    },
  };
}

function mapRow(row) {
  return {
    id: Number(row.id),
    log_date:
      row.log_date instanceof Date
        ? row.log_date.toISOString().slice(0, 10)
        : String(row.log_date).slice(0, 10),
    entry_type: row.entry_type,
    item_name: row.item_name,
    calories: row.calories !== null ? Number(row.calories) : null,
    protein: row.protein !== null ? Number(row.protein) : null,
    carbs: row.carbs !== null ? Number(row.carbs) : null,
    fat: row.fat !== null ? Number(row.fat) : null,
    duration_minutes:
      row.duration_minutes !== null ? Number(row.duration_minutes) : null,
    metadata: row.metadata || null,
    created_at: row.created_at,
  };
}

async function handleGet(req, res, sql, user) {
  const date = typeof req.query?.date === "string" ? req.query.date.trim() : "";
  if (!DATE_REGEX.test(date)) {
    return res.status(400).json({ error: "Valid date query parameter (YYYY-MM-DD) is required." });
  }

  try {
    const rows = await sql`
      SELECT id, log_date, entry_type, item_name, calories, protein, carbs, fat, duration_minutes, metadata, created_at
      FROM public.user_logs
      WHERE user_id = ${user.id}
        AND log_date = ${date}
      ORDER BY created_at ASC, id ASC
    `;
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ logs: rows.map(mapRow) });
  } catch {
    return res.status(500).json({ error: "Failed to load user logs." });
  }
}

async function handleMigrate(req, res, sql, user) {
  const rawEntries = Array.isArray(req.body?.entries) ? req.body.entries : null;
  if (!rawEntries) {
    return res.status(400).json({ error: "entries array is required." });
  }
  if (rawEntries.length > 500) {
    return res.status(400).json({ error: "Too many entries in a single migration batch." });
  }

  const validEntries = [];
  let skipped = 0;

  for (const raw of rawEntries) {
    const checked = validateLogInput(raw);
    if (!checked.ok) {
      skipped += 1;
      continue;
    }
    validEntries.push(checked.entry);
  }

  let imported = 0;
  let duplicates = 0;

  try {
    await sql.query("BEGIN");

    for (const entry of validEntries) {
      const importKey =
        typeof entry.metadata?.client_import_key === "string"
          ? entry.metadata.client_import_key.trim()
          : "";

      if (importKey) {
        const existing = await sql`
          SELECT id FROM public.user_logs
          WHERE user_id = ${user.id}
            AND metadata->>'client_import_key' = ${importKey}
          LIMIT 1
        `;
        if (existing.length > 0) {
          duplicates += 1;
          continue;
        }
      }

      await sql`
        INSERT INTO public.user_logs (
          user_id, log_date, entry_type, item_name,
          calories, protein, carbs, fat, duration_minutes, metadata
        ) VALUES (
          ${user.id}, ${entry.log_date}, ${entry.entry_type}, ${entry.item_name},
          ${entry.calories}, ${entry.protein}, ${entry.carbs}, ${entry.fat},
          ${entry.duration_minutes},
          ${entry.metadata ? JSON.stringify(entry.metadata) : null}::jsonb
        )
      `;
      imported += 1;
    }

    await sql.query("COMMIT");
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ imported, duplicates, skipped });
  } catch {
    try {
      await sql.query("ROLLBACK");
    } catch {
      // Ignore rollback errors
    }
    return res.status(500).json({ error: "Guest log migration failed." });
  }
}

async function handlePost(req, res, sql, user) {
  if (String(req.query?.action || "").toLowerCase() === "migrate") {
    return handleMigrate(req, res, sql, user);
  }

  const checked = validateLogInput(req.body);
  if (!checked.ok) {
    return res.status(400).json({ error: checked.error });
  }

  const e = checked.entry;
  try {
    const inserted = await sql`
      INSERT INTO public.user_logs (
        user_id, log_date, entry_type, item_name,
        calories, protein, carbs, fat, duration_minutes, metadata
      ) VALUES (
        ${user.id}, ${e.log_date}, ${e.entry_type}, ${e.item_name},
        ${e.calories}, ${e.protein}, ${e.carbs}, ${e.fat},
        ${e.duration_minutes},
        ${e.metadata ? JSON.stringify(e.metadata) : null}::jsonb
      )
      RETURNING id, log_date, entry_type, item_name, calories, protein, carbs, fat, duration_minutes, metadata, created_at
    `;
    res.setHeader("Cache-Control", "no-store");
    return res.status(201).json({ log: mapRow(inserted[0]) });
  } catch {
    return res.status(500).json({ error: "Failed to save log entry." });
  }
}

async function handleDelete(req, res, sql, user) {
  const id = Number.parseInt(String(req.query?.id || ""), 10);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Valid numeric log id is required." });
  }

  try {
    const deleted = await sql`
      DELETE FROM public.user_logs
      WHERE id = ${id}
        AND user_id = ${user.id}
      RETURNING id
    `;
    if (deleted.length === 0) {
      return res.status(404).json({ error: "Log entry not found." });
    }
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ deletedId: Number(deleted[0].id) });
  } catch {
    return res.status(500).json({ error: "Failed to delete log entry." });
  }
}

export default async function handler(req, res) {
  const sql = getSql();
  if (!sql) {
    return res.status(503).json({ error: "Database is not configured on the server." });
  }

  if (req.method !== "GET" && !verifySameOrigin(req)) {
    return res.status(403).json({ error: "Forbidden origin." });
  }

  const user = await getAuthenticatedUser(req, sql);
  if (!user) {
    return res.status(401).json({ error: "Authentication required." });
  }

  if (req.method === "GET") {
    return handleGet(req, res, sql, user);
  }
  if (req.method === "POST") {
    return handlePost(req, res, sql, user);
  }
  if (req.method === "DELETE") {
    return handleDelete(req, res, sql, user);
  }

  res.setHeader("Allow", "GET, POST, DELETE");
  return res.status(405).json({ error: "Method not allowed." });
}
