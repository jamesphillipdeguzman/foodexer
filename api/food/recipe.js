/**
 * Vercel Serverless Function: Proxy for Spoonacular recipe details.
 * Keeps FOODEXER_API_KEY on the server and validates numeric recipe ID.
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.FOODEXER_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: "Recipe API service is not configured on the server.",
    });
  }

  const rawId = typeof req.query.id === "string" ? req.query.id.trim() : "";
  if (!/^\d{1,12}$/.test(rawId)) {
    return res.status(400).json({ error: "Invalid recipe ID." });
  }

  const apiUrl = `https://spoonacular-recipe-food-nutrition-v1.p.rapidapi.com/recipes/${encodeURIComponent(rawId)}/information`;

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
        error: "Upstream recipe API request failed.",
      });
    }

    const data = await upstream.json();
    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=60");
    return res.status(200).json(data);
  } catch {
    return res.status(502).json({ error: "Failed to reach recipe API." });
  }
}
