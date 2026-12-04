// exercise.mjs - Handles local JSON fixtures (dev only) and self-hosted Exercise API requests.

import { getCachedResponse, setCachedResponse } from "./utils.mjs";

const EXERCISE_CACHE_TTL_MS = 10 * 60 * 1000;

export async function fetchExerciseData(bodyPart = "", signal) {
  let exercises = getCachedResponse("exercise_local", EXERCISE_CACHE_TTL_MS);
  if (!exercises) {
    const response = await fetch("/json/exercise.json", { signal });
    if (!response.ok) {
      throw new Error(`Failed to load local exercise data (${response.status})`);
    }
    exercises = await response.json();
    setCachedResponse("exercise_local", exercises);
  }

  if (!bodyPart) {
    return exercises;
  }
  const normalized = bodyPart.trim().toLowerCase();
  return Array.isArray(exercises)
    ? exercises.filter(
        (item) => String(item.bodyPart || "").toLowerCase() === normalized
      )
    : [];
}

export async function fetchExerciseAPI(
  { bodyPart = "", q = "", target = "", equipment = "" } = {},
  signal
) {
  const normBodyPart = String(bodyPart || "").trim().toLowerCase();
  const normQ = String(q || "").trim().toLowerCase();
  const normTarget = String(target || "").trim().toLowerCase();
  const normEquip = String(equipment || "").trim().toLowerCase();

  if (!normBodyPart && !normQ && !normTarget && !normEquip) {
    throw new Error("Please select a body part or enter a search keyword.");
  }

  const params = new URLSearchParams();
  if (normBodyPart) params.set("bodyPart", normBodyPart);
  if (normQ) params.set("q", normQ);
  if (normTarget) params.set("target", normTarget);
  if (normEquip) params.set("equipment", normEquip);

  const cacheKey = `exercise_api_${params.toString()}`;
  const cached = getCachedResponse(cacheKey, EXERCISE_CACHE_TTL_MS);
  if (cached) {
    return cached;
  }

  const response = await fetch(`/api/exercise?${params.toString()}`, { signal });
  if (response.status === 429) {
    throw new Error("Rate limit reached. Please wait a moment and try again.");
  }
  if (!response.ok) {
    throw new Error(`Exercise API request failed (${response.status})`);
  }

  const data = await response.json();
  setCachedResponse(cacheKey, data);
  return data;
}
