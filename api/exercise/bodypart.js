/** Exercise search proxy: ExerciseDB primary, free-exercise-db keyless fallback. */
const ALLOWED = new Set(["back","cardio","chest","lower arms","lower legs","neck","shoulders","upper arms","upper legs","waist"]);

function normalizeExercise(item, requestedBodyPart) {
  if (!item || typeof item !== "object") return null;
  const name = String(item.name || item.title || "").trim();
  if (!name) return null;
  const images = Array.isArray(item.images) ? item.images : [];
  const image = item.gifUrl || item.image || images[0] || "";
  const instructions = Array.isArray(item.instructions)
    ? item.instructions.filter((step) => typeof step === "string" && step.trim()).map((step) => step.trim())
    : typeof item.instructions === "string" ? item.instructions.split(/\n+/).map((s) => s.trim()).filter(Boolean) : [];
  const primary = Array.isArray(item.primaryMuscles) ? item.primaryMuscles : [];
  const secondary = Array.isArray(item.secondaryMuscles) ? item.secondaryMuscles : [];
  return {
    id: String(item.id ?? name.toLowerCase().replace(/[^a-z0-9]+/g, "-")),
    name,
    bodyPart: String(item.bodyPart || (requestedBodyPart === "cardio" ? "Cardio" : item.category) || ""),
    target: String(item.target || item.targetMuscle || primary[0] || ""),
    equipment: String(item.equipment || ""),
    secondaryMuscles: secondary,
    gifUrl: image ? (image.startsWith("http") ? image : `https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/${image.replace(/^\//, "")}`) : "",
    instructions,
  };
}

function extractList(payload) {
  if (Array.isArray(payload)) return payload;
  for (const list of [payload?.results, payload?.data?.results, payload?.data?.exercises, payload?.exercises, payload?.data]) {
    if (Array.isArray(list)) return list;
  }
  return null;
}

function matchesBodyPart(item, bodyPart) {
  if (bodyPart === "cardio") return String(item.category || item.bodyPart || "").toLowerCase() === "cardio";
  const aliases = {
    "lower arms": ["forearms"], "upper arms": ["biceps","triceps"], "lower legs": ["calves"],
    "upper legs": ["quadriceps","hamstrings","glutes","adductors","abductors"],
    shoulders: ["shoulders","delts"], back: ["lats","traps","middle back","lower back"],
    chest: ["chest"], neck: ["neck"], waist: ["abdominals","obliques","core"],
  };
  const terms = aliases[bodyPart] || [bodyPart];
  const muscles = [...(item.primaryMuscles || []), ...(item.secondaryMuscles || [])].map((v) => String(v).toLowerCase());
  return muscles.some((muscle) => terms.some((term) => muscle.includes(term))) ||
    String(item.bodyPart || "").toLowerCase() === bodyPart;
}

async function freeExerciseFallback(bodyPart) {
  const response = await fetch("https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json");
  if (!response.ok) throw new Error(`free-exercise-db returned HTTP ${response.status}`);
  const payload = await response.json();
  if (!Array.isArray(payload)) throw new Error("free-exercise-db returned an unexpected payload.");
  return payload.filter((item) => matchesBodyPart(item, bodyPart)).map((item) => normalizeExercise(item, bodyPart)).filter(Boolean).slice(0, 12);
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }
  const bodyPart = typeof req.query.bodyPart === "string" ? req.query.bodyPart.trim().toLowerCase() : "";
  if (!ALLOWED.has(bodyPart)) return res.status(400).json({ error: "Invalid or missing bodyPart." });

  let upstreamStatus = null;
  let upstreamMessage = "ExerciseDB key is not configured.";
  const apiKey = process.env.FOODEXER_API_KEY;
  if (apiKey) {
    try {
      const response = await fetch(
        `https://exercisedb.p.rapidapi.com/exercises/bodyPart/${encodeURIComponent(bodyPart)}?limit=12&offset=0`,
        { headers: { "x-rapidapi-key": apiKey, "x-rapidapi-host": "exercisedb.p.rapidapi.com" } }
      );
      upstreamStatus = response.status;
      const payload = await response.json().catch(() => ({}));
      if (response.ok) {
        const raw = extractList(payload);
        const results = (raw || []).map(normalizeExercise).filter(Boolean);
        if (results.length) {
          res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=86400");
          return res.status(200).json(results);
        }
        upstreamMessage = "ExerciseDB returned no usable exercise records.";
      } else {
        upstreamMessage = payload?.message || payload?.error || payload?.detail || `ExerciseDB returned HTTP ${response.status}.`;
      }
    } catch (error) {
      upstreamMessage = error.message || "Unable to reach ExerciseDB.";
    }
  }

  try {
    const results = await freeExerciseFallback(bodyPart);
    if (results.length) {
      res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=86400");
      return res.status(200).json(results);
    }
    return res.status(502).json({ error: `No exercises found for "${bodyPart}". Primary API: ${upstreamMessage}`, upstreamStatus });
  } catch (error) {
    return res.status(502).json({ error: `Exercise providers unavailable. Primary API: ${upstreamMessage} Fallback: ${error.message}`, upstreamStatus });
  }
}
