/**
 * Vercel Serverless Function: Recipe / food details proxy.
 * Supports numeric Spoonacular IDs, mealdb_* IDs, and off_* barcodes.
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const rawId = typeof req.query.id === "string" ? req.query.id.trim() : "";

  // 1. TheMealDB fallback item
  if (/^mealdb_\d{1,12}$/.test(rawId)) {
    const mealId = rawId.replace("mealdb_", "");
    try {
      const mealRes = await fetch(
        `https://www.themealdb.com/api/json/v1/1/lookup.php?i=${encodeURIComponent(mealId)}`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (!mealRes.ok) {
        return res.status(502).json({ error: "Failed to load meal details." });
      }
      const mealJson = await mealRes.json();
      const meal = mealJson?.meals?.[0];
      if (!meal) {
        return res.status(404).json({ error: "Meal not found." });
      }

      const extendedIngredients = [];
      for (let i = 1; i <= 20; i += 1) {
        const ing = String(meal[`strIngredient${i}`] || "").trim();
        const meas = String(meal[`strMeasure${i}`] || "").trim();
        if (ing) {
          extendedIngredients.push({
            original: meas ? `${meas} ${ing}` : ing,
          });
        }
      }

      res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
      return res.status(200).json({
        id: rawId,
        title: meal.strMeal,
        image: meal.strMealThumb || "",
        healthScore: null,
        pricePerServing: null,
        readyInMinutes: null,
        servings: null,
        summary: [meal.strCategory, meal.strArea].filter(Boolean).join(" • "),
        extendedIngredients,
        instructions: meal.strInstructions || "",
      });
    } catch {
      return res.status(502).json({ error: "Failed to reach TheMealDB." });
    }
  }

  // 2. Open Food Facts fallback item
  if (/^off_[A-Za-z0-9_-]{3,32}$/.test(rawId)) {
    const code = rawId.replace("off_", "");
    try {
      const offRes = await fetch(
        `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
        {
          headers: { "User-Agent": "FoodExer/1.0 (https://foodexer.vercel.app)" },
          signal: AbortSignal.timeout(8000),
        }
      );
      if (!offRes.ok) {
        return res.status(502).json({ error: "Failed to load product details." });
      }
      const offJson = await offRes.json();
      const product = offJson?.product;
      if (!product) {
        return res.status(404).json({ error: "Product not found." });
      }

      res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
      return res.status(200).json({
        id: rawId,
        title: product.product_name || product.product_name_en || "Packaged Food",
        image: product.image_url || product.image_front_small_url || "",
        healthScore: null,
        pricePerServing: null,
        readyInMinutes: null,
        servings: product.serving_size || null,
        summary: product.brands
          ? `Brand: ${product.brands}`
          : "Packaged food item from Open Food Facts.",
        extendedIngredients: product.ingredients_text
          ? [{ original: product.ingredients_text }]
          : [],
        instructions: [],
      });
    } catch {
      return res.status(502).json({ error: "Failed to reach Open Food Facts." });
    }
  }

  // 3. Primary Spoonacular numeric ID
  if (!/^\d{1,12}$/.test(rawId)) {
    return res.status(400).json({ error: "Invalid recipe ID." });
  }

  const apiKey = process.env.FOODEXER_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: "Recipe API service is not configured on the server.",
    });
  }

  const apiUrl = `https://spoonacular-recipe-food-nutrition-v1.p.rapidapi.com/recipes/${encodeURIComponent(rawId)}/information?includeNutrition=true`;

  try {
    const upstream = await fetch(apiUrl, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "spoonacular-recipe-food-nutrition-v1.p.rapidapi.com",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (upstream.status === 429) {
      return res.status(429).json({
        error: "Recipe API rate limit reached. Please try again shortly.",
      });
    }

    if (!upstream.ok) {
      return res.status(502).json({
        error: "Upstream recipe API request failed.",
      });
    }

    const data = await upstream.json();
    if (!data || typeof data !== "object" || !data.id) {
      return res.status(502).json({
        error: "Malformed response from upstream recipe API.",
      });
    }

    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json(data);
  } catch {
    return res.status(502).json({ error: "Failed to reach recipe API." });
  }
}
