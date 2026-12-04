/**
 * Vercel Serverless Function: Normalized food & nutrition search proxy.
 * Primary: Spoonacular (via FOODEXER_API_KEY).
 * Automatic free fallbacks: TheMealDB + Open Food Facts.
 */

function sanitizeHttpsUrl(url) {
  if (typeof url !== "string") {
    return "";
  }
  const trimmed = url.trim();
  if (!trimmed) {
    return "";
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" ? parsed.href : "";
  } catch {
    return "";
  }
}

function roundOrNull(val) {
  return typeof val === "number" && Number.isFinite(val) ? Math.round(val) : null;
}

function extractNutrientAmount(item, names) {
  const targetNames = names.map((n) => n.toLowerCase());

  const nutrientArray = item?.nutrition?.nutrients || item?.nutrients;
  if (Array.isArray(nutrientArray)) {
    const match = nutrientArray.find((n) =>
      targetNames.includes(String(n?.name || n?.title || "").toLowerCase())
    );
    if (match) {
      return roundOrNull(match.amount);
    }
  }

  const totalNutrients = item?.totalNutrients;
  if (totalNutrients && typeof totalNutrients === "object") {
    for (const key of Object.keys(totalNutrients)) {
      const entry = totalNutrients[key];
      if (
        entry &&
        targetNames.includes(String(entry.label || "").toLowerCase())
      ) {
        return roundOrNull(entry.quantity);
      }
    }
  }

  const flatSource =
    item?.nutrition && !Array.isArray(item.nutrition) ? item.nutrition : item;
  for (const name of targetNames) {
    const rounded = roundOrNull(flatSource?.[name]);
    if (rounded !== null) {
      return rounded;
    }
  }

  return null;
}

function normalizePrimaryItem(raw) {
  const item = raw?.recipe || raw;
  if (!item || typeof item !== "object") {
    return null;
  }

  const id = item.id ?? item.uri ?? null;
  const title =
    typeof (item.title ?? item.label ?? item.name) === "string"
      ? (item.title ?? item.label ?? item.name).trim()
      : "";

  if (!id || !title) {
    return null;
  }

  const image = sanitizeHttpsUrl(item.image ?? item.thumbnail ?? item.img);
  const readyInMinutes =
    typeof item.readyInMinutes === "number" && Number.isFinite(item.readyInMinutes)
      ? item.readyInMinutes
      : typeof item.totalTime === "number" && item.totalTime > 0
        ? item.totalTime
        : null;

  const sourceUrl = sanitizeHttpsUrl(item.sourceUrl ?? item.url) || null;

  return {
    id: String(id),
    title,
    image,
    calories: extractNutrientAmount(item, ["Calories", "Energy"]),
    protein: extractNutrientAmount(item, ["Protein"]),
    carbs: extractNutrientAmount(item, ["Carbohydrates", "Carbs"]),
    fat: extractNutrientAmount(item, ["Fat", "Total lipid (fat)"]),
    readyInMinutes,
    sourceUrl,
  };
}

function normalizeMealDbItem(meal) {
  if (!meal || !meal.idMeal || !meal.strMeal) {
    return null;
  }
  const title = String(meal.strMeal).trim();
  if (!title) {
    return null;
  }

  return {
    id: `mealdb_${String(meal.idMeal).trim()}`,
    title,
    image: sanitizeHttpsUrl(meal.strMealThumb),
    calories: null,
    protein: null,
    carbs: null,
    fat: null,
    readyInMinutes: null,
    sourceUrl: sanitizeHttpsUrl(meal.strSource || meal.strYoutube) || null,
  };
}

function normalizeOffItem(product) {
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
    id: `off_${String(product.code).trim()}`,
    title,
    image: sanitizeHttpsUrl(
      product.image_front_small_url ||
        product.image_small_url ||
        product.image_url
    ),
    calories: roundOrNull(n["energy-kcal_100g"]),
    protein: roundOrNull(n.proteins_100g),
    carbs: roundOrNull(n.carbohydrates_100g),
    fat: roundOrNull(n.fat_100g),
    readyInMinutes: null,
    sourceUrl:
      sanitizeHttpsUrl(product.url) ||
      `https://world.openfoodfacts.org/product/${encodeURIComponent(String(product.code).trim())}`,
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

async function fetchPrimaryFood(query, apiKey) {
  if (!apiKey) {
    return { ok: false, reason: "Missing FOODEXER_API_KEY" };
  }

  const params = new URLSearchParams({
    query,
    addRecipeNutrition: "true",
    instructionsRequired: "true",
    offset: "0",
    number: "12",
  });

  const apiUrl = `https://spoonacular-recipe-food-nutrition-v1.p.rapidapi.com/recipes/complexSearch?${params.toString()}`;

  try {
    const upstream = await fetch(apiUrl, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "spoonacular-recipe-food-nutrition-v1.p.rapidapi.com",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!upstream.ok) {
      return { ok: false, reason: `Primary HTTP ${upstream.status}` };
    }

    const payload = await upstream.json();
    const rawList = Array.isArray(payload?.results)
      ? payload.results
      : Array.isArray(payload?.hits)
        ? payload.hits
        : Array.isArray(payload?.recipes)
          ? payload.recipes
          : Array.isArray(payload)
            ? payload
            : null;

    if (!rawList) {
      return { ok: false, reason: "Malformed primary response" };
    }

    const results = deduplicateByTitle(
      rawList.map(normalizePrimaryItem).filter(Boolean)
    );
    if (results.length === 0) {
      return { ok: false, reason: "Primary returned zero valid results" };
    }

    return {
      ok: true,
      provider: "spoonacular",
      results,
      totalResults:
        typeof payload?.totalResults === "number"
          ? payload.totalResults
          : results.length,
    };
  } catch (err) {
    return { ok: false, reason: err?.message || "Primary request failed" };
  }
}

async function fetchFallbackFood(query) {
  const errors = [];
  const combined = [];

  // 1. TheMealDB
  try {
    const mealRes = await fetch(
      `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(query)}`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (mealRes.ok) {
      const mealJson = await mealRes.json();
      const meals = Array.isArray(mealJson?.meals) ? mealJson.meals : [];
      combined.push(...meals.map(normalizeMealDbItem).filter(Boolean).slice(0, 8));
    } else {
      errors.push(`TheMealDB HTTP ${mealRes.status}`);
    }
  } catch (err) {
    errors.push(`TheMealDB error: ${err?.message || "failed"}`);
  }

  // 2. Open Food Facts
  try {
    const offRes = await fetch(
      `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}&json=1&page_size=12`,
      {
        headers: {
          "User-Agent": "FoodExer/1.0 (https://foodexer.vercel.app)",
        },
        signal: AbortSignal.timeout(7000),
      }
    );
    if (offRes.ok) {
      const offJson = await offRes.json();
      const products = Array.isArray(offJson?.products) ? offJson.products : [];
      combined.push(...products.map(normalizeOffItem).filter(Boolean).slice(0, 8));
    } else {
      errors.push(`OpenFoodFacts HTTP ${offRes.status}`);
    }
  } catch (err) {
    errors.push(`OpenFoodFacts error: ${err?.message || "failed"}`);
  }

  const deduped = deduplicateByTitle(combined).slice(0, 12);
  return { results: deduped, errors };
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const query =
    typeof req.query.query === "string" && req.query.query.trim().length > 0
      ? req.query.query.trim().slice(0, 100)
      : "salad";

  const apiKey = process.env.FOODEXER_API_KEY;
  const primary = await fetchPrimaryFood(query, apiKey);

  if (primary.ok) {
    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json({
      provider: primary.provider,
      results: primary.results,
      totalResults: primary.totalResults,
    });
  }

  // Automatic free fallback when primary is unavailable, rate-limited, or empty
  const fallback = await fetchFallbackFood(query);
  if (fallback.results.length > 0) {
    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json({
      provider: "fallback",
      results: fallback.results,
      totalResults: fallback.results.length,
    });
  }

  return res.status(502).json({
    error: "All food search providers failed or returned no results.",
    details: [primary.reason, ...fallback.errors].filter(Boolean),
  });
}
