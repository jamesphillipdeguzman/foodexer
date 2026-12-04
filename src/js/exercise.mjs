// Exercise API client with versioned cache, structured errors, and abort support.
import { getCachedResponse, setCachedResponse } from "./utils.mjs";
const TTL = 10 * 60 * 1000;

export async function fetchExerciseData(bodyPart = "", signal) {
  let data = getCachedResponse("exercise_local", TTL);
  if (!data) {
    const response = await fetch("/json/exercise.json", { signal });
    if (!response.ok) throw new Error(`Failed to load local exercise data (${response.status})`);
    data = await response.json();
    setCachedResponse("exercise_local", data);
  }
  if (!bodyPart) return data;
  return Array.isArray(data) ? data.filter((item) => String(item.bodyPart || "").toLowerCase() === bodyPart.trim().toLowerCase()) : [];
}

export async function fetchExerciseAPI(bodyPart, signal) {
  const normalized = String(bodyPart || "").trim().toLowerCase();
  if (!normalized) throw new Error("Please select a body part first.");
  const key = `exercise_api_${normalized}`;
  const cached = getCachedResponse(key, TTL);
  if (cached) return cached;
  const response = await fetch(`/api/exercise/bodypart?bodyPart=${encodeURIComponent(normalized)}`, { signal });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.error) {
    throw new Error(data?.error || data?.message || `Exercise API request failed (HTTP ${response.status}).`);
  }
  const list = Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : [];
  if (!list.length || !list.some((item) => String(item?.name || "").trim())) {
    throw new Error("Exercise API returned no valid exercise records.");
  }
  setCachedResponse(key, list);
  return list;
}
