/**
 * Idempotent seed script for Neon PostgreSQL (exercises + free public foods).
 * Usage: npm run seed
 * Never prints DATABASE_URL or credentials.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getSql,
  normalizeFreeExerciseItem,
  sanitizeHttpsUrl,
  slugify,
} from "../api/db/neon.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FREE_EXERCISE_DB_URL =
  "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json";

const FOOD_SEED_QUERIES = ["chicken adobo", "salad", "sinigang", "oatmeal", "salmon"];

function roundOrNull(val) {
  return typeof val === "number" && Number.isFinite(val) ? Math.round(val) : null;
}

async function ensureSchema(sql) {
  const schemaPath = path.resolve(__dirname, "../api/db/schema.sql");
  const ddl = fs.readFileSync(schemaPath, "utf8");
  const statements = ddl
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const stmt of statements) {
    await sql.query(stmt);
  }
}

async function seedExercises(sql) {
  const stats = { imported: 0, updated: 0, skipped: 0, failed: 0 };
  const res = await fetch(FREE_EXERCISE_DB_URL, {
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch free-exercise-db (${res.status})`);
  }
  const rawList = await res.json();
  if (!Array.isArray(rawList)) {
    throw new Error("Invalid free-exercise-db payload.");
  }

  for (const raw of rawList) {
    const item = normalizeFreeExerciseItem(raw);
    if (!item) {
      stats.skipped += 1;
      continue;
    }

    try {
      const result = await sql`
        INSERT INTO exercises (
          slug, name, body_part, target, equipment,
          secondary_muscles, instructions, media_urls,
          level, mechanic, category, met_value, is_custom
        ) VALUES (
          ${item.slug}, ${item.name}, ${item.bodyPart}, ${item.target}, ${item.equipment},
          ${JSON.stringify(item.secondaryMuscles)}::jsonb,
          ${JSON.stringify(item.instructions)}::jsonb,
          ${JSON.stringify(item.mediaUrls)}::jsonb,
          ${item.level}, ${item.mechanic}, ${item.category}, ${item.metValue}, FALSE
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
          met_value = EXCLUDED.met_value
        WHERE exercises.is_custom = FALSE
        RETURNING (xmax = 0) AS inserted
      `;

      if (result.length === 0) {
        stats.skipped += 1;
      } else if (result[0].inserted) {
        stats.imported += 1;
      } else {
        stats.updated += 1;
      }
    } catch {
      stats.failed += 1;
    }
  }

  return stats;
}

async function seedFoods(sql) {
  const stats = { imported: 0, updated: 0, skipped: 0, failed: 0 };
  const candidates = [];

  for (const q of FOOD_SEED_QUERIES) {
    try {
      const mealRes = await fetch(
        `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`,
        { signal: AbortSignal.timeout(10000) }
      );
      if (mealRes.ok) {
        const mealJson = await mealRes.json();
        const meals = Array.isArray(mealJson?.meals) ? mealJson.meals : [];
        for (const meal of meals) {
          if (!meal?.idMeal || !meal?.strMeal) continue;
          const ingredients = [];
          for (let i = 1; i <= 20; i += 1) {
            const ing = String(meal[`strIngredient${i}`] || "").trim();
            const meas = String(meal[`strMeasure${i}`] || "").trim();
            if (ing) ingredients.push(meas ? `${meas} ${ing}` : ing);
          }
          const instructions = String(meal.strInstructions || "")
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean);

          candidates.push({
            slug: `mealdb_${String(meal.idMeal).trim()}`,
            title: String(meal.strMeal).trim(),
            category: meal.strCategory || null,
            calories: null,
            protein: null,
            carbs: null,
            fat: null,
            servingSize: null,
            readyInMinutes: null,
            imageUrl: sanitizeHttpsUrl(meal.strMealThumb) || null,
            ingredients,
            instructions,
            sourceUrl: sanitizeHttpsUrl(meal.strSource || meal.strYoutube) || null,
            source: "themealdb",
          });
        }
      }
    } catch {
      stats.failed += 1;
    }

    try {
      const offRes = await fetch(
        `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&json=1&page_size=6`,
        {
          headers: { "User-Agent": "FoodExer/1.0 (https://foodexer.vercel.app)" },
          signal: AbortSignal.timeout(10000),
        }
      );
      if (offRes.ok) {
        const offJson = await offRes.json();
        const products = Array.isArray(offJson?.products) ? offJson.products : [];
        for (const p of products) {
          const title = String(p?.product_name || p?.product_name_en || "").trim();
          if (!p?.code || !title) continue;
          const n = p.nutriments || {};
          candidates.push({
            slug: `off_${slugify(p.code)}`,
            title,
            category: p.categories_tags?.[0]?.replace(/^en:/, "") || "packaged",
            calories: roundOrNull(n["energy-kcal_100g"]),
            protein: roundOrNull(n.proteins_100g),
            carbs: roundOrNull(n.carbohydrates_100g),
            fat: roundOrNull(n.fat_100g),
            servingSize: p.serving_size || "100g",
            readyInMinutes: null,
            imageUrl:
              sanitizeHttpsUrl(
                p.image_front_small_url || p.image_small_url || p.image_url
              ) || null,
            ingredients: p.ingredients_text ? [p.ingredients_text] : [],
            instructions: [],
            sourceUrl:
              sanitizeHttpsUrl(p.url) ||
              `https://world.openfoodfacts.org/product/${encodeURIComponent(String(p.code).trim())}`,
            source: "openfoodfacts",
          });
        }
      }
    } catch {
      stats.failed += 1;
    }
  }

  for (const item of candidates) {
    try {
      const result = await sql`
        INSERT INTO foods (
          slug, title, category, calories, protein, carbs, fat,
          serving_size, ready_in_minutes, image_url,
          ingredients, instructions, source_url, source, is_custom
        ) VALUES (
          ${item.slug}, ${item.title}, ${item.category},
          ${item.calories}, ${item.protein}, ${item.carbs}, ${item.fat},
          ${item.servingSize}, ${item.readyInMinutes}, ${item.imageUrl},
          ${JSON.stringify(item.ingredients)}::jsonb,
          ${JSON.stringify(item.instructions)}::jsonb,
          ${item.sourceUrl}, ${item.source}, FALSE
        )
        ON CONFLICT (slug) DO UPDATE SET
          title = EXCLUDED.title,
          category = EXCLUDED.category,
          calories = EXCLUDED.calories,
          protein = EXCLUDED.protein,
          carbs = EXCLUDED.carbs,
          fat = EXCLUDED.fat,
          serving_size = EXCLUDED.serving_size,
          image_url = EXCLUDED.image_url,
          ingredients = EXCLUDED.ingredients,
          instructions = EXCLUDED.instructions,
          source_url = EXCLUDED.source_url
        WHERE foods.is_custom = FALSE
        RETURNING (xmax = 0) AS inserted
      `;

      if (result.length === 0) {
        stats.skipped += 1;
      } else if (result[0].inserted) {
        stats.imported += 1;
      } else {
        stats.updated += 1;
      }
    } catch {
      stats.failed += 1;
    }
  }

  return stats;
}

async function main() {
  const sql = getSql();
  if (!sql) {
    console.error("DATABASE_URL is not configured. Set it in .env before running seed.");
    process.exit(1);
  }

  console.log("Ensuring Neon PostgreSQL schema...");
  await ensureSchema(sql);

  console.log("Seeding exercises from free-exercise-db...");
  const exStats = await seedExercises(sql);
  console.log("Exercises seed result:", exStats);

  console.log("Seeding foods from TheMealDB & Open Food Facts...");
  const foodStats = await seedFoods(sql);
  console.log("Foods seed result:", foodStats);
}

main().catch((err) => {
  console.error("Seed failed:", err?.message || "Unknown error");
  process.exit(1);
});
