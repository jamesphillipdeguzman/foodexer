/**
 * Vercel Serverless Function: Proxy for Spoonacular food search.
 * Keeps FOODEXER_API_KEY on the server and validates query parameters.
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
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
      : "side salad";

  const params = new URLSearchParams({
    query,
    diet: "vegetarian",
    intolerances: "gluten",
    includeIngredients: "cheese,nuts",
    excludeIngredients: "eggs",
    instructionsRequired: "true",
    fillIngredients: "false",
    addRecipeInformation: "false",
    addRecipeInstructions: "false",
    addRecipeNutrition: "false",
    maxReadyTime: "45",
    ignorePantry: "true",
    sort: "max-used-ingredients",
    offset: "0",
    number: "20",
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

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: "Upstream food API request failed.",
      });
    }

    const data = await upstream.json();
    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=60");
    return res.status(200).json(data);
  } catch {
    return res.status(502).json({ error: "Failed to reach food API." });
  }
}
