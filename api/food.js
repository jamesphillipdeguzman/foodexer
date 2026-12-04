/**
 * Self-hosted Food & Recipe API (Neon PostgreSQL first -> TheMealDB + Open Food Facts fallback).
 * Zero RapidAPI dependency. Supports protected POST /api/food via ADMIN_API_SECRET.
 */
import crypto from "node:crypto";
import {
  getSql,
  sanitizeHttpsUrl,
  slugify,
  writeThroughFoods,
} from "./db/neon.js";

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

function roundOrNull(val) {
  return typeof val === "number" && Number.isFinite(val) ? Math.round(val) : null;
}

function mapDbRowToFood(row) {
  return {
    id: row.slug,
    title: row.title,
    category: row.category || null,
    image: row.image_url || "",
    calories: row.calories !== null ? Number(row.calories) : null,
    protein: row.protein !== null ? Number(row.protein) : null,
    carbs: row.carbs !== null ? Number(row.carbs) : null,
    fat: row.fat !== null ? Number(row.fat) : null,
    servingSize: row.serving_size || null,
    readyInMinutes:
      row.ready_in_minutes !== null ? Number(row.ready_in_minutes) : null,
    ingredients: Array.isArray(row.ingredients) ? row.ingredients : [],
    instructions: Array.isArray(row.instructions) ? row.instructions : [],
    sourceUrl: row.source_url || null,
    source: row.source || "neon",
  };
}

function normalizeMealDb(meal) {
  if (!meal || !meal.idMeal || !meal.strMeal) {
    return null;
  }
  const ingredients = [];
  for (let i = 1; i <= 20; i += 1) {
    const ing = String(meal[`strIngredient${i}`] || "").trim();
    const meas = String(meal[`strMeasure${i}`] || "").trim();
    if (ing) {
      ingredients.push(meas ? `${meas} ${ing}` : ing);
    }
  }
  const instructions = String(meal.strInstructions || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    id: `mealdb_${String(meal.idMeal).trim()}`,
    title: String(meal.strMeal).trim(),
    category: meal.strCategory || null,
    image: sanitizeHttpsUrl(meal.strMealThumb),
    calories: null,
    protein: null,
    carbs: null,
    fat: null,
    servingSize: null,
    readyInMinutes: null,
    ingredients,
    instructions,
    sourceUrl: sanitizeHttpsUrl(meal.strSource || meal.strYoutube) || null,
    source: "themealdb",
  };
}

function normalizeOff(product) {
  if (!product || !product.code) {
    return null;
  }
  const title = String(
    product.product_name || product.product_name_en || ""
  ).trim();
  if (!title) {
    return null;
  }
  const n = product.nutriments || {};
  return {
    id: `off_${slugify(product.code)}`,
    title,
    category:
      product.categories_tags?.[0]?.replace(/^en:/, "") || "packaged",
    image: sanitizeHttpsUrl(
      product.image_front_small_url ||
        product.image_small_url ||
        product.image_url
    ),
    calories: roundOrNull(n["energy-kcal_100g"]),
    protein: roundOrNull(n.proteins_100g),
    carbs: roundOrNull(n.carbohydrates_100g),
    fat: roundOrNull(n.fat_100g),
    servingSize: product.serving_size || "100g",
    readyInMinutes: null,
    ingredients: product.ingredients_text ? [product.ingredients_text] : [],
    instructions: [],
    sourceUrl:
      sanitizeHttpsUrl(product.url) ||
      `https://world.openfoodfacts.org/product/${encodeURIComponent(String(product.code).trim())}`,
    source: "openfoodfacts",
  };
}

function deduplicateByTitle(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = item.title.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

async function fetchSingleById(id, sql) {
  if (sql) {
    try {
      const rows = await sql`
        SELECT slug, title, category, calories, protein, carbs, fat,
               serving_size, ready_in_minutes, image_url,
               ingredients, instructions, source_url, source
        FROM foods
        WHERE slug = ${id}
        LIMIT 1
      `;
      if (rows.length > 0) {
        return { source: "neon", item: mapDbRowToFood(rows[0]) };
      }
    } catch {
      // Fallback to public API
    }
  }

  if (/^mealdb_\d{1,12}$/.test(id)) {
    const mealId = id.replace("mealdb_", "");
    const res = await fetch(
      `https://www.themealdb.com/api/json/v1/1/lookup.php?i=${encodeURIComponent(mealId)}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (res.ok) {
      const json = await res.json();
      const item = normalizeMealDb(json?.meals?.[0]);
      if (item) {
        await writeThroughFoods(sql, [item]);
        return { source: "themealdb", item };
      }
    }
  }

  if (/^off_[A-Za-z0-9_-]{3,40}$/.test(id)) {
    const code = id.replace("off_", "");
    const res = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
      {
        headers: { "User-Agent": "FoodExer/1.0 (https://foodexer.vercel.app)" },
        signal: AbortSignal.timeout(8000),
      }
    );
    if (res.ok) {
      const json = await res.json();
      const item = normalizeOff(json?.product);
      if (item) {
        await writeThroughFoods(sql, [item]);
        return { source: "openfoodfacts", item };
      }
    }
  }

  return null;
}

async function tryRapidApiFood(query, limit) {
  const apiKey = process.env.FOODEXER_API_KEY;
  if (!apiKey) {
    return { ok: false, reason: "RapidAPI key not configured on server." };
  }
  const params = new URLSearchParams({
    query,
    addRecipeNutrition: "true",
    instructionsRequired: "true",
    offset: "0",
    number: String(limit),
  });
  try {
    const res = await fetch(
      `https://spoonacular-recipe-food-nutrition-v1.p.rapidapi.com/recipes/complexSearch?${params.toString()}`,
      {
        headers: {
          "x-rapidapi-key": apiKey,
          "x-rapidapi-host": "spoonacular-recipe-food-nutrition-v1.p.rapidapi.com",
        },
        signal: AbortSignal.timeout(7000),
      }
    );
    if (!res.ok) {
      return { ok: false, reason: `RapidAPI returned HTTP ${res.status}.` };
    }
    const payload = await res.json();
    const rawList = Array.isArray(payload?.results) ? payload.results : [];
    const results = rawList
      .map((item) => {
        if (!item?.id || !item?.title) return null;
        const nutrients = item.nutrition?.nutrients || [];
        const getN = (names) => {
          const m = nutrients.find((n) =>
            names.includes(String(n?.name || "").toLowerCase())
          );
          return m ? roundOrNull(m.amount) : null;
        };
        return {
          id: String(item.id),
          title: String(item.title).trim(),
          image: sanitizeHttpsUrl(item.image),
          calories: getN(["calories", "energy"]),
          protein: getN(["protein"]),
          carbs: getN(["carbohydrates", "carbs"]),
          fat: getN(["fat"]),
          servingSize: null,
          readyInMinutes: roundOrNull(item.readyInMinutes),
          ingredients: [],
          instructions: [],
          sourceUrl: sanitizeHttpsUrl(item.sourceUrl) || null,
          source: "rapidapi",
        };
      })
      .filter(Boolean);
    if (results.length === 0) {
      return { ok: false, reason: "RapidAPI returned no valid results." };
    }
    return {
      ok: true,
      results,
      totalResults: payload.totalResults ?? results.length,
    };
  } catch {
    return { ok: false, reason: "RapidAPI request failed or timed out." };
  }
}

async function handleGet(req, res) {
  const id = typeof req.query.id === "string" ? req.query.id.trim() : "";
  const sql = getSql();
  const requestedProvider = String(
    req.query.provider ?? req.headers?.["x-api-provider"] ?? "neon"
  )
    .trim()
    .toLowerCase();

  if (id) {
    try {
      const found = await fetchSingleById(id, sql);
      if (!found) {
        return res.status(404).json({ error: "Food item not found." });
      }
      const item = found.item;
      res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
      return res.status(200).json({
        ...item,
        extendedIngredients: (item.ingredients || []).map((orig) => ({
          original: orig,
        })),
        summary: [item.category, item.servingSize ? `Serving: ${item.servingSize}` : ""]
          .filter(Boolean)
          .join(" • "),
        healthScore: null,
        pricePerServing: null,
        servings: item.servingSize || null,
      });
    } catch {
      return res.status(502).json({ error: "Failed to load food details." });
    }
  }

  const query =
    typeof (req.query.q ?? req.query.query) === "string" &&
    (req.query.q ?? req.query.query).trim().length > 0
      ? (req.query.q ?? req.query.query).trim().slice(0, 100)
      : "salad";
  const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 12, 1), 40);
  const offset = Math.max(Number.parseInt(req.query.offset, 10) || 0, 0);

  let fallbackReason = null;

  // Optional RapidAPI provider override (only when explicitly requested)
  if (requestedProvider === "rapidapi") {
    const rapid = await tryRapidApiFood(query, limit);
    if (rapid.ok) {
      res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=3600");
      return res.status(200).json({
        source: "rapidapi",
        actualSource: "rapidapi",
        results: rapid.results,
        totalResults: rapid.totalResults,
      });
    }
    fallbackReason = "RapidAPI is unavailable. Serving results from Self-Hosted Neon DB.";
  }

  // 1. Search Neon PostgreSQL first
  if (sql) {
    try {
      const qLike = `%${query.toLowerCase()}%`;
      const rows = await sql`
        SELECT slug, title, category, calories, protein, carbs, fat,
               serving_size, ready_in_minutes, image_url,
               ingredients, instructions, source_url, source
        FROM foods
        WHERE LOWER(title) LIKE ${qLike}
           OR LOWER(ingredients::text) LIKE ${qLike}
        ORDER BY (calories IS NOT NULL) DESC, title ASC
        LIMIT ${limit} OFFSET ${offset}
      `;
      if (rows.length > 0) {
        const results = rows.map(mapDbRowToFood);
        res.setHeader(
          "Cache-Control",
          "s-maxage=3600, stale-while-revalidate=86400"
        );
        return res.status(200).json({
          source: "neon",
          actualSource: "neon",
          ...(fallbackReason ? { fallbackReason } : {}),
          results,
          totalResults: results.length,
        });
      }
    } catch {
      // Fall through to free public sources
    }
  }

  // 2. Free public sources: TheMealDB + Open Food Facts
  const combined = [];
  const errors = [];

  try {
    const mealRes = await fetch(
      `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(query)}`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (mealRes.ok) {
      const mealJson = await mealRes.json();
      let meals = Array.isArray(mealJson?.meals) ? mealJson.meals : [];

      // For multi-word queries (e.g. "Chicken Adobo"), retry the last keyword if exact phrase had 0 hits
      if (meals.length === 0 && query.includes(" ")) {
        const parts = query.split(/\s+/).filter((w) => w.length >= 3);
        const lastWord = parts[parts.length - 1];
        if (lastWord) {
          const retryRes = await fetch(
            `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(lastWord)}`,
            { signal: AbortSignal.timeout(7000) }
          );
          if (retryRes.ok) {
            const retryJson = await retryRes.json();
            meals = Array.isArray(retryJson?.meals) ? retryJson.meals : [];
          }
        }
      }

      combined.push(...meals.map(normalizeMealDb).filter(Boolean).slice(0, 8));
    } else {
      errors.push(`TheMealDB HTTP ${mealRes.status}`);
    }
  } catch (err) {
    errors.push(`TheMealDB error: ${err?.message || "failed"}`);
  }

  try {
    const offRes = await fetch(
      `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}&json=1&page_size=12`,
      {
        headers: { "User-Agent": "FoodExer/1.0 (https://foodexer.vercel.app)" },
        signal: AbortSignal.timeout(7000),
      }
    );
    if (offRes.ok) {
      const offJson = await offRes.json();
      const products = Array.isArray(offJson?.products) ? offJson.products : [];
      combined.push(...products.map(normalizeOff).filter(Boolean).slice(0, 8));
    } else {
      errors.push(`OpenFoodFacts HTTP ${offRes.status}`);
    }
  } catch (err) {
    errors.push(`OpenFoodFacts error: ${err?.message || "failed"}`);
  }

  const results = deduplicateByTitle(combined).slice(0, limit);
  if (results.length > 0) {
    await writeThroughFoods(sql, results);
    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json({
      source: "fallback",
      actualSource: "fallback",
      ...(fallbackReason ? { fallbackReason } : {}),
      results,
      totalResults: results.length,
    });
  }

  if (errors.length > 0) {
    return res.status(502).json({
      error: "Food search providers are currently unavailable.",
      details: errors,
    });
  }

  return res.status(200).json({
    source: "fallback",
    results: [],
    totalResults: 0,
  });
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
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) {
    return res.status(400).json({ error: "'title' is required." });
  }

  const slug = slugify(body.slug || title);
  const category = typeof body.category === "string" ? body.category.trim() : null;
  const calories = roundOrNull(body.calories);
  const protein = roundOrNull(body.protein);
  const carbs = roundOrNull(body.carbs);
  const fat = roundOrNull(body.fat);
  const servingSize =
    typeof body.servingSize === "string" ? body.servingSize.trim() : null;
  const readyInMinutes = roundOrNull(body.readyInMinutes);
  const imageUrl = sanitizeHttpsUrl(body.imageUrl ?? body.image) || null;
  const sourceUrl = sanitizeHttpsUrl(body.sourceUrl) || null;
  const ingredients = Array.isArray(body.ingredients)
    ? body.ingredients.map((i) => String(i).trim()).filter(Boolean)
    : [];
  const instructions = Array.isArray(body.instructions)
    ? body.instructions.map((s) => String(s).trim()).filter(Boolean)
    : [];

  try {
    const inserted = await sql`
      INSERT INTO foods (
        slug, title, category, calories, protein, carbs, fat,
        serving_size, ready_in_minutes, image_url,
        ingredients, instructions, source_url, source, is_custom
      ) VALUES (
        ${slug}, ${title}, ${category}, ${calories}, ${protein}, ${carbs}, ${fat},
        ${servingSize}, ${readyInMinutes}, ${imageUrl},
        ${JSON.stringify(ingredients)}::jsonb,
        ${JSON.stringify(instructions)}::jsonb,
        ${sourceUrl}, 'custom', TRUE
      )
      ON CONFLICT (slug) DO UPDATE SET
        title = EXCLUDED.title,
        category = EXCLUDED.category,
        calories = EXCLUDED.calories,
        protein = EXCLUDED.protein,
        carbs = EXCLUDED.carbs,
        fat = EXCLUDED.fat,
        serving_size = EXCLUDED.serving_size,
        ready_in_minutes = EXCLUDED.ready_in_minutes,
        image_url = EXCLUDED.image_url,
        ingredients = EXCLUDED.ingredients,
        instructions = EXCLUDED.instructions,
        source_url = EXCLUDED.source_url,
        is_custom = TRUE
      RETURNING slug, title, category, calories, protein, carbs, fat, serving_size, ready_in_minutes, image_url, ingredients, instructions, source_url, source
    `;

    return res.status(201).json({
      source: "neon",
      food: mapDbRowToFood(inserted[0]),
    });
  } catch {
    return res.status(500).json({ error: "Failed to save custom food." });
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
