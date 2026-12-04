/**
 * Recipe details proxy for Spoonacular and keyless TheMealDB.
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const source = typeof req.query.source === "string" ? req.query.source : "spoonacular";
  const rawId = typeof req.query.id === "string" ? req.query.id.trim() : "";
  if (!/^\d{1,12}$/.test(rawId)) {
    return res.status(400).json({ error: "Invalid recipe ID." });
  }

  try {
    if (source === "themealdb") {
      const response = await fetch(`https://www.themealdb.com/api/json/v1/1/lookup.php?i=${encodeURIComponent(rawId)}`);
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) return res.status(502).json({ error: payload?.message || `TheMealDB returned HTTP ${response.status}.` });
      const meal = Array.isArray(payload?.meals) ? payload.meals[0] : null;
      if (!meal) return res.status(404).json({ error: "Meal details were not found." });
      const ingredients = [];
      for (let i = 1; i <= 20; i += 1) {
        const ingredient = meal[`strIngredient${i}`]?.trim();
        const measure = meal[`strMeasure${i}`]?.trim();
        if (ingredient) ingredients.push({ original: [measure, ingredient].filter(Boolean).join(" ") });
      }
      const instructions = String(meal.strInstructions || "").split(/\\r?\\n+/).map((step) => step.trim()).filter(Boolean);
      res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=86400");
      return res.status(200).json({
        id: meal.idMeal, title: meal.strMeal, image: meal.strMealThumb,
        readyInMinutes: null, servings: null, healthScore: null, pricePerServing: null,
        summary: meal.strArea ? `${meal.strArea} cuisine` : "",
        extendedIngredients: ingredients, instructions,
      });
    }

    const apiKey = process.env.FOODEXER_API_KEY;
    if (!apiKey) return res.status(503).json({ error: "Spoonacular recipe service is not configured." });
    const apiUrl = `https://spoonacular-recipe-food-nutrition-v1.p.rapidapi.com/recipes/${encodeURIComponent(rawId)}/information?includeNutrition=true`;
    const upstream = await fetch(apiUrl, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "spoonacular-recipe-food-nutrition-v1.p.rapidapi.com",
      },
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) return res.status(502).json({ error: data?.message || data?.error || `Spoonacular returned HTTP ${upstream.status}.` });
    if (!data || typeof data !== "object" || !data.id || !String(data.title || "").trim()) {
      return res.status(502).json({ error: "Malformed response from Spoonacular recipe API." });
    }
    res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=86400");
    return res.status(200).json(data);
  } catch (error) {
    return res.status(502).json({ error: error.message || "Failed to reach recipe provider." });
  }
}
