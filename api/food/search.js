/** Food search proxy: Spoonacular primary, TheMealDB keyless fallback. */
function nutrient(item, names) {
  const wanted = names.map((name) => name.toLowerCase());
  const list = item?.nutrition?.nutrients || item?.nutrients;
  if (Array.isArray(list)) {
    const match = list.find((entry) => wanted.includes(String(entry?.name || entry?.title || "").toLowerCase()));
    if (Number.isFinite(match?.amount)) return Math.round(match.amount);
  }
  const source = item?.totalNutrients;
  if (source && typeof source === "object") {
    for (const entry of Object.values(source)) {
      if (wanted.includes(String(entry?.label || "").toLowerCase()) && Number.isFinite(entry?.quantity)) {
        return Math.round(entry.quantity);
      }
    }
  }
  const flat = item?.nutrition && !Array.isArray(item.nutrition) ? item.nutrition : item;
  for (const key of wanted) if (Number.isFinite(flat?.[key])) return Math.round(flat[key]);
  return null;
}

function normalizeFood(raw) {
  const item = raw?.recipe || raw;
  if (!item || typeof item !== "object") return null;
  const title = String(item.title || item.label || item.name || "").trim();
  const id = item.id ?? item.idMeal ?? item.uri ?? null;
  if (!title || !id) return null;
  return {
    id: String(id),
    title,
    image: String(item.image || item.strMealThumb || item.thumbnail || ""),
    calories: nutrient(item, ["calories", "energy"]),
    protein: nutrient(item, ["protein"]),
    carbs: nutrient(item, ["carbohydrates", "carbs"]),
    fat: nutrient(item, ["fat", "total lipid (fat)"]),
    readyInMinutes: Number.isFinite(item.readyInMinutes) ? item.readyInMinutes : null,
    sourceUrl: item.sourceUrl || item.strSource || item.strYoutube || null,
    instructions: item.strInstructions || item.instructions || "",
    ingredients: item.extendedIngredients || null,
    source: item.idMeal ? "themealdb" : "spoonacular",
  };
}

function extractList(payload) {
  if (Array.isArray(payload)) return payload;
  for (const candidate of [
    payload?.results, payload?.data?.results, payload?.data?.meals,
    payload?.meals, payload?.exercises, payload?.data?.hits,
    payload?.hits, payload?.recipes, payload?.data,
  ]) {
    if (Array.isArray(candidate)) return candidate;
  }
  return null;
}

async function mealDbFallback(query) {
  const url = `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(query)}`;
  const response = await fetch(url);
  const payload = await response.json();
  if (!response.ok) throw new Error(`TheMealDB returned HTTP ${response.status}`);
  return (Array.isArray(payload?.meals) ? payload.meals : [])
    .map(normalizeFood)
    .filter(Boolean);
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const query = typeof req.query.query === "string" && req.query.query.trim()
    ? req.query.query.trim().slice(0, 100) : "salad";
  const apiKey = process.env.FOODEXER_API_KEY;
  let upstreamStatus = null;
  let upstreamMessage = "Spoonacular key is not configured.";

  if (apiKey) {
    const params = new URLSearchParams({
      query, addRecipeNutrition: "true", instructionsRequired: "true", offset: "0", number: "12",
    });
    try {
      const response = await fetch(
        `https://spoonacular-recipe-food-nutrition-v1.p.rapidapi.com/recipes/complexSearch?${params}`,
        { headers: {
          "x-rapidapi-key": apiKey,
          "x-rapidapi-host": "spoonacular-recipe-food-nutrition-v1.p.rapidapi.com",
        } }
      );
      upstreamStatus = response.status;
      const payload = await response.json().catch(() => ({}));
      if (response.ok) {
        const raw = extractList(payload);
        const results = (raw || []).map(normalizeFood).filter(Boolean);
        if (results.length) {
          res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=86400");
          return res.status(200).json({ results, totalResults: payload.totalResults ?? results.length, source: "spoonacular" });
        }
        upstreamMessage = "Spoonacular returned no usable food records.";
      } else {
        upstreamMessage = payload?.message || payload?.error || payload?.detail || `Spoonacular returned HTTP ${response.status}.`;
      }
    } catch (error) {
      upstreamMessage = error.message || "Unable to reach Spoonacular.";
    }
  }

  try {
    const results = await mealDbFallback(query);
    if (results.length) {
      res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=86400");
      return res.status(200).json({ results, totalResults: results.length, source: "themealdb", notice: "Nutrition values are unavailable for TheMealDB results." });
    }
    return res.status(502).json({ error: `No food results found. Primary API: ${upstreamMessage}`, upstreamStatus });
  } catch (error) {
    return res.status(502).json({
      error: `Food providers unavailable. Primary API: ${upstreamMessage} Fallback: ${error.message}`,
      upstreamStatus,
    });
  }
}
