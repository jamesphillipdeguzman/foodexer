// exercise.mjs - Handles local JSON fixtures and proxied Exercise API requests with caching & abort support.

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

export async function fetchExerciseAPI(bodyPart, signal) {
  const normalized = String(bodyPart || "").trim().toLowerCase();
  if (!normalized) {
    throw new Error("Please select a body part first.");
  }

  const cacheKey = `exercise_api_${normalized}`;
  const cached = getCachedResponse(cacheKey, EXERCISE_CACHE_TTL_MS);
  if (cached) {
    return cached;
  }

  const response = await fetch(
    `/api/exercise/bodypart?bodyPart=${encodeURIComponent(normalized)}`,
    { signal }
  );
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
