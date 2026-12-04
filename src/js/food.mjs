// food.mjs - Handles local JSON fixtures and proxied Food API requests with caching & abort support.

import { getCachedResponse, setCachedResponse } from "./utils.mjs";
import { getApiProvider } from "./settings.mjs";

const FOOD_CACHE_TTL_MS = 5 * 60 * 1000;

export async function fetchFoodData(signal) {
  const cached = getCachedResponse("food_local", FOOD_CACHE_TTL_MS);
  if (cached) {
    return cached;
  }

  const response = await fetch("/json/food.json", { signal });
  if (!response.ok) {
    throw new Error(`Failed to load local food data (${response.status})`);
  }

  const raw = await response.json();
  const rawList = Array.isArray(raw?.results) ? raw.results : Array.isArray(raw) ? raw : [];
  const normalized = {
    results: rawList
      .filter((item) => item && item.id && item.title)
      .map((item) => ({
        id: item.id,
        title: item.title,
        image: item.image || "",
        calories: typeof item.calories === "number" ? item.calories : null,
        protein: typeof item.protein === "number" ? item.protein : null,
        carbs: typeof item.carbs === "number" ? item.carbs : null,
        fat: typeof item.fat === "number" ? item.fat : null,
        readyInMinutes: typeof item.readyInMinutes === "number" ? item.readyInMinutes : null,
        sourceUrl: item.sourceUrl || null,
      })),
  };
  setCachedResponse("food_local", normalized);
  return normalized;
}

export async function fetchFoodAPI(query = "", signal) {
  const provider = getApiProvider();
  const normalizedQuery = String(query || "").trim().toLowerCase();
  const cacheKey = `food_api_${provider}_${normalizedQuery || "default"}`;
  const cached = getCachedResponse(cacheKey, FOOD_CACHE_TTL_MS);
  if (cached) {
    return cached;
  }

  const params = new URLSearchParams();
  if (normalizedQuery) {
    params.set("query", normalizedQuery);
  }
  if (provider === "rapidapi") {
    params.set("provider", "rapidapi");
  }
  const url = params.toString()
    ? `/api/food?${params.toString()}`
    : "/api/food";

  const headers =
    provider === "rapidapi" ? { "X-Api-Provider": "rapidapi" } : {};
  const response = await fetch(url, { signal, headers });
  if (response.status === 429) {
    throw new Error("Rate limit reached. Please wait a moment and try again.");
  }
  if (!response.ok) {
    throw new Error(`Food API request failed (${response.status})`);
  }

  const data = await response.json();
  setCachedResponse(cacheKey, data);
  return data;
}

export async function fetchRecipeData(foodId, signal) {
  let recipes = getCachedResponse("recipes_local", FOOD_CACHE_TTL_MS);
  if (!recipes) {
    const response = await fetch("/json/recipe.json", { signal });
    if (!response.ok) {
      throw new Error(`Failed to load local recipe data (${response.status})`);
    }
    recipes = await response.json();
    setCachedResponse("recipes_local", recipes);
  }

  const targetId = Number.parseInt(foodId, 10);
  const match = Array.isArray(recipes)
    ? recipes.find((recipe) => Number.parseInt(recipe.id, 10) === targetId)
    : null;

  if (!match) {
    throw new Error("Recipe details were not found.");
  }
  return match;
}

export async function fetchRecipeAPI(foodId, signal) {
  const cacheKey = `recipe_api_${foodId}`;
  const cached = getCachedResponse(cacheKey, FOOD_CACHE_TTL_MS);
  if (cached) {
    return cached;
  }

  const response = await fetch(
    `/api/food?id=${encodeURIComponent(foodId)}`,
    { signal }
  );
  if (response.status === 429) {
    throw new Error("Rate limit reached. Please wait a moment and try again.");
  }
  if (!response.ok) {
    throw new Error(`Recipe API request failed (${response.status})`);
  }

  const data = await response.json();
  setCachedResponse(cacheKey, data);
  return data;
}
