/**
 * Non-destructive schema migration script for FoodExer (users + user_logs).
 * Preserves public.exercises, public.foods, and neon_auth.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getSql } from "../api/db/neon.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  const sql = getSql();
  if (!sql) {
    console.error("DATABASE_URL is not configured.");
    process.exit(1);
  }

  const schemaPath = path.resolve(__dirname, "../api/db/schema.sql");
  const ddl = fs.readFileSync(schemaPath, "utf8");
  const statements = ddl
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const stmt of statements) {
    await sql.query(stmt);
  }

  const tables = await sql.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"
  );
  console.log(
    "Migration complete. public tables:",
    tables.map((t) => t.table_name).join(", ")
  );
}

main().catch((err) => {
  console.error("Migration failed:", err?.message || "Unknown error");
  process.exit(1);
});
