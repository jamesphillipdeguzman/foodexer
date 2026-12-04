// Food API client with versioned cache, structured errors, and abort support.
import { getCachedResponse, setCachedResponse } from "./utils.mjs";
const TTL = 5 * 60 * 1000;

async function readApiResponse(response, label) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.error) {
    throw new Error(data?.error || data?.message || `${label} request failed (HTTP ${response.status}).`);
  }
  return data;
}

export async function fetchFoodData(signal) {
  const cached = getCachedResponse("food_local", TTL);
  if (cached) return cached;
  const response = await fetch("/json/food.json", { signal });
  if (!response.ok) throw new Error(`Failed to load local food data (${response.status})`);
  const raw = await response.json();
  const list = Array.isArray(raw?.results) ? raw.results : Array.isArray(raw) ? raw : [];
  const normalized = { results: list.filter((item) => item?.id && String(item.title || "").trim()).map((item) => ({
    id: item.id, title: item.title, image: item.image || "",
    calories: Number.isFinite(item.calories) ? item.calories : null,
    protein: Number.isFinite(item.protein) ? item.protein : null,
    carbs: Number.isFinite(item.carbs) ? item.carbs : null,
    fat: Number.isFinite(item.fat) ? item.fat : null,
    readyInMinutes: Number.isFinite(item.readyInMinutes) ? item.readyInMinutes : null,
    sourceUrl: item.sourceUrl || null,
  })) };
  setCachedResponse("food_local", normalized);
  return normalized;
}

export async function fetchFoodAPI(query = "", signal) {
  const normalized = String(query || "").trim().toLowerCase();
  const key = `food_api_${normalized || "default"}`;
  const cached = getCachedResponse(key, TTL);
  if (cached) return cached;
  const params = new URLSearchParams();
  if (normalized) params.set("query", normalized);
  const response = await fetch(`/api/food/search${params.size ? `?${params}` : ""}`, { signal });
  const data = await readApiResponse(response, "Food API");
  if (!Array.isArray(data.results) || data.results.length === 0) {
    throw new Error("Food API returned no valid food records.");
  }
  setCachedResponse(key, data);
  return data;
}

export async function fetchRecipeData(foodId, signal) {
  let recipes = getCachedResponse("recipes_local", TTL);
  if (!recipes) {
    const response = await fetch("/json/recipe.json", { signal });
    if (!response.ok) throw new Error(`Failed to load local recipe data (${response.status})`);
    recipes = await response.json();
    setCachedResponse("recipes_local", recipes);
  }
  const match = Array.isArray(recipes) ? recipes.find((recipe) => Number.parseInt(recipe.id, 10) === Number.parseInt(foodId, 10)) : null;
  if (!match) throw new Error("Recipe details were not found.");
  return match;
}

export async function fetchRecipeAPI(foodId, signal, source = "spoonacular") {
  const key = `recipe_api_${source}_${foodId}`;
  const cached = getCachedResponse(key, TTL);
  if (cached) return cached;
  const response = await fetch(`/api/food/recipe?id=${encodeURIComponent(foodId)}&source=${encodeURIComponent(source)}`, { signal });
  const data = await readApiResponse(response, "Recipe API");
  if (!data || typeof data !== "object" || !String(data.title || "").trim()) throw new Error("Recipe API returned incomplete recipe details.");
  setCachedResponse(key, data);
  return data;
}
