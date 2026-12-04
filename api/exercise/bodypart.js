/**
 * Vercel Serverless Function: Proxy for ExerciseDB bodyPart lookup.
 * Keeps FOODEXER_API_KEY on the server and allowlists valid body parts.
 */
const ALLOWED_BODY_PARTS = new Set([
  "back",
  "cardio",
  "chest",
  "lower arms",
  "lower legs",
  "neck",
  "shoulders",
  "upper arms",
  "upper legs",
  "waist",
]);

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.FOODEXER_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: "Exercise API service is not configured on the server.",
    });
  }

  const rawBodyPart =
    typeof req.query.bodyPart === "string"
      ? req.query.bodyPart.trim().toLowerCase()
      : "";

  if (!ALLOWED_BODY_PARTS.has(rawBodyPart)) {
    return res.status(400).json({ error: "Invalid or missing bodyPart." });
  }

  const apiUrl = `https://exercisedb.p.rapidapi.com/exercises/bodyPart/${encodeURIComponent(rawBodyPart)}?limit=10&offset=0`;

  try {
    const upstream = await fetch(apiUrl, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "exercisedb.p.rapidapi.com",
      },
    });

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: "Upstream exercise API request failed.",
      });
    }

    const data = await upstream.json();
    res.setHeader("Cache-Control", "s-maxage=600, stale-while-revalidate=60");
    return res.status(200).json(data);
  } catch {
    return res.status(502).json({ error: "Failed to reach exercise API." });
  }
}
