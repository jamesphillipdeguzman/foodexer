/**
 * Vercel Serverless Function: Normalized food & nutrition search proxy.
 * Uses FOODEXER_API_KEY exclusively on the server.
 */

function extractNutrientAmount(item, names) {
  const targetNames = names.map((n) => n.toLowerCase());

  // 1. Spoonacular / array-based nutrients: item.nutrition.nutrients[]
  const nutrientArray = item?.nutrition?.nutrients || item?.nutrients;
  if (Array.isArray(nutrientArray)) {
    const match = nutrientArray.find((n) =>
      targetNames.includes(String(n?.name || n?.title || "").toLowerCase())
    );
    if (match && typeof match.amount === "number" && Number.isFinite(match.amount)) {
      return Math.round(match.amount);
    }
  }

  // 2. Edamam-style totalNutrients object
  const totalNutrients = item?.totalNutrients;
  if (totalNutrients && typeof totalNutrients === "object") {
    for (const key of Object.keys(totalNutrients)) {
      const entry = totalNutrients[key];
      if (
        entry &&
        targetNames.includes(String(entry.label || "").toLowerCase()) &&
        typeof entry.quantity === "number" &&
        Number.isFinite(entry.quantity)
      ) {
        return Math.round(entry.quantity);
      }
    }
  }

  // 3. Flat or nested nutrition object fields
  const flatSource = item?.nutrition && !Array.isArray(item.nutrition) ? item.nutrition : item;
  for (const name of targetNames) {
    const val = flatSource?.[name];
    if (typeof val === "number" && Number.isFinite(val)) {
      return Math.round(val);
    }
  }

  return null;
}

function normalizeFoodItem(raw) {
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

  const image =
    typeof (item.image ?? item.thumbnail ?? item.img) === "string"
      ? (item.image ?? item.thumbnail ?? item.img).trim()
      : "";

  const readyInMinutes =
    typeof item.readyInMinutes === "number" && Number.isFinite(item.readyInMinutes)
      ? item.readyInMinutes
      : typeof item.totalTime === "number" && item.totalTime > 0
        ? item.totalTime
        : null;

  const sourceUrl =
    typeof (item.sourceUrl ?? item.url) === "string"
      ? (item.sourceUrl ?? item.url).trim()
      : null;

  return {
    id,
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

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const apiKey = process.env.FOODEXER_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: "Food API service is not configured on the server.",
    });
  }

  const query =
    typeof req.query.query === "string" && req.query.query.trim().length > 0
      ? req.query.query.trim().slice(0, 100)
      : "salad";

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
    });

    if (upstream.status === 429) {
      return res.status(429).json({
        error: "Food API rate limit reached. Please try again shortly.",
      });
    }

    if (!upstream.ok) {
      return res.status(502).json({
        error: "Upstream food API request failed.",
      });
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
      return res.status(502).json({
        error: "Malformed response from upstream food API.",
      });
    }

    const results = rawList.map(normalizeFoodItem).filter(Boolean);

    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json({
      results,
      totalResults:
        typeof payload?.totalResults === "number"
          ? payload.totalResults
          : results.length,
    });
  } catch {
    return res.status(502).json({ error: "Failed to reach food API." });
  }
}
