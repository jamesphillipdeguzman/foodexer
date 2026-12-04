/**
 * Vercel Serverless Function: Normalized ExerciseDB bodyPart proxy.
 * Uses FOODEXER_API_KEY exclusively on the server.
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

function normalizeExerciseItem(item) {
  if (!item || typeof item !== "object") {
    return null;
  }

  const id = item.id ?? null;
  const name =
    typeof (item.name ?? item.title) === "string"
      ? (item.name ?? item.title).trim()
      : "";

  if (!id || !name) {
    return null;
  }

  const bodyPart =
    typeof item.bodyPart === "string" ? item.bodyPart.trim() : "";
  const target =
    typeof (item.target ?? item.targetMuscle) === "string"
      ? (item.target ?? item.targetMuscle).trim()
      : "";
  const equipment =
    typeof item.equipment === "string" ? item.equipment.trim() : "";
  const gifUrl =
    typeof (item.gifUrl ?? item.image) === "string"
      ? (item.gifUrl ?? item.image).trim()
      : "";

  const secondaryMuscles = Array.isArray(item.secondaryMuscles)
    ? item.secondaryMuscles
        .map((m) => (typeof m === "string" ? m.trim() : ""))
        .filter(Boolean)
    : [];

  const instructions = Array.isArray(item.instructions)
    ? item.instructions
        .map((step) => (typeof step === "string" ? step.trim() : ""))
        .filter(Boolean)
    : typeof item.instructions === "string"
      ? item.instructions
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  return {
    id: String(id),
    name,
    bodyPart,
    target,
    equipment,
    secondaryMuscles,
    gifUrl,
    instructions,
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

  const apiUrl = `https://exercisedb.p.rapidapi.com/exercises/bodyPart/${encodeURIComponent(rawBodyPart)}?limit=12&offset=0`;

  try {
    const upstream = await fetch(apiUrl, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "exercisedb.p.rapidapi.com",
      },
    });

    if (upstream.status === 429) {
      return res.status(429).json({
        error: "Exercise API rate limit reached. Please try again shortly.",
      });
    }

    if (!upstream.ok) {
      return res.status(502).json({
        error: "Upstream exercise API request failed.",
      });
    }

    const payload = await upstream.json();
    const rawList = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.results)
        ? payload.results
        : null;

    if (!rawList) {
      return res.status(502).json({
        error: "Malformed response from upstream exercise API.",
      });
    }

    const normalized = rawList.map(normalizeExerciseItem).filter(Boolean);

    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json(normalized);
  } catch {
    return res.status(502).json({ error: "Failed to reach exercise API." });
  }
}
