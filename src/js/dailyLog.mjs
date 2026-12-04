// dailyLog.mjs - Dual-mode daily tracking (Guest localStorage + Authenticated Neon /api/logs + safe migration).

import { getCurrentUser } from "./auth.mjs";

const STORAGE_KEY = "foodexer_daily_logs_v1";
const DUPLICATE_GUARD_MS = 1500;
const recentActions = new Map();

export function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function readAllLogs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

function writeAllLogs(allLogs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(allLogs));
    return true;
  } catch {
    return false;
  }
}

function getDayBucket(allLogs, dateKey) {
  const existing = allLogs[dateKey];
  return {
    foods: Array.isArray(existing?.foods) ? existing.foods : [],
    exercises: Array.isArray(existing?.exercises) ? existing.exercises : [],
  };
}

function isDuplicateClick(actionKey) {
  const now = Date.now();
  const last = recentActions.get(actionKey);
  if (last && now - last < DUPLICATE_GUARD_MS) {
    return true;
  }
  recentActions.set(actionKey, now);
  return false;
}

function toFiniteOrNull(val) {
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

export function getDailyLog(dateKey = getLocalDateKey()) {
  const allLogs = readAllLogs();
  return getDayBucket(allLogs, dateKey);
}

export function addFoodLog(foodItem, dateKey = getLocalDateKey()) {
  if (!foodItem || !foodItem.id || !foodItem.title) {
    return { added: false, reason: "Invalid food item." };
  }
  if (isDuplicateClick(`food:${dateKey}:${foodItem.id}`)) {
    return { added: false, reason: "Duplicate click ignored." };
  }

  const allLogs = readAllLogs();
  const bucket = getDayBucket(allLogs, dateKey);

  const entry = {
    logId: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    id: String(foodItem.id),
    title: String(foodItem.title),
    calories: toFiniteOrNull(foodItem.calories),
    protein: toFiniteOrNull(foodItem.protein),
    carbs: toFiniteOrNull(foodItem.carbs),
    fat: toFiniteOrNull(foodItem.fat),
    loggedAt: new Date().toISOString(),
  };

  bucket.foods.push(entry);
  allLogs[dateKey] = bucket;
  writeAllLogs(allLogs);
  return { added: true, entry };
}

export function removeFoodLog(logId, dateKey = getLocalDateKey()) {
  const allLogs = readAllLogs();
  const bucket = getDayBucket(allLogs, dateKey);
  bucket.foods = bucket.foods.filter((item) => item.logId !== logId);
  allLogs[dateKey] = bucket;
  writeAllLogs(allLogs);
  return bucket;
}

export function addExerciseLog(
  exerciseItem,
  caloriesBurned = 100,
  durationMin = 15,
  dateKey = getLocalDateKey()
) {
  if (!exerciseItem || !exerciseItem.id || !exerciseItem.name) {
    return { added: false, reason: "Invalid exercise item." };
  }
  if (isDuplicateClick(`ex:${dateKey}:${exerciseItem.id}`)) {
    return { added: false, reason: "Duplicate click ignored." };
  }

  const allLogs = readAllLogs();
  const bucket = getDayBucket(allLogs, dateKey);

  const safeBurned =
    typeof caloriesBurned === "number" &&
    Number.isFinite(caloriesBurned) &&
    caloriesBurned >= 0
      ? Math.round(caloriesBurned)
      : 0;
  const safeDuration =
    typeof durationMin === "number" &&
    Number.isFinite(durationMin) &&
    durationMin > 0
      ? Math.round(durationMin)
      : 15;

  const entry = {
    logId: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    id: String(exerciseItem.id),
    name: String(exerciseItem.name),
    bodyPart: String(exerciseItem.bodyPart || ""),
    caloriesBurned: safeBurned,
    durationMin: safeDuration,
    loggedAt: new Date().toISOString(),
  };

  bucket.exercises.push(entry);
  allLogs[dateKey] = bucket;
  writeAllLogs(allLogs);
  return { added: true, entry };
}

export function removeExerciseLog(logId, dateKey = getLocalDateKey()) {
  const allLogs = readAllLogs();
  const bucket = getDayBucket(allLogs, dateKey);
  bucket.exercises = bucket.exercises.filter((item) => item.logId !== logId);
  allLogs[dateKey] = bucket;
  writeAllLogs(allLogs);
  return bucket;
}

function computeSummaryFromLists(dateKey, foods, exercises, source = "guest") {
  let caloriesConsumed = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let missingNutritionCount = 0;

  for (const food of foods) {
    if (
      food.calories === null ||
      food.protein === null ||
      food.carbs === null ||
      food.fat === null
    ) {
      missingNutritionCount += 1;
    }
    if (typeof food.calories === "number") caloriesConsumed += food.calories;
    if (typeof food.protein === "number") protein += food.protein;
    if (typeof food.carbs === "number") carbs += food.carbs;
    if (typeof food.fat === "number") fat += food.fat;
  }

  let caloriesBurned = 0;
  for (const ex of exercises) {
    if (typeof ex.caloriesBurned === "number") {
      caloriesBurned += ex.caloriesBurned;
    }
  }

  return {
    dateKey,
    source,
    foodCount: foods.length,
    exerciseCount: exercises.length,
    caloriesConsumed: Math.round(caloriesConsumed),
    caloriesBurned: Math.round(caloriesBurned),
    netCalories: Math.round(caloriesConsumed - caloriesBurned),
    protein: Math.round(protein),
    carbs: Math.round(carbs),
    fat: Math.round(fat),
    missingNutritionCount,
    foods,
    exercises,
  };
}

export function getDailySummary(dateKey = getLocalDateKey()) {
  const { foods, exercises } = getDayBucket(readAllLogs(), dateKey);
  return computeSummaryFromLists(dateKey, foods, exercises, "guest");
}

export async function loadActiveDailySummary(dateKey = getLocalDateKey()) {
  const user = getCurrentUser();
  if (!user) {
    return getDailySummary(dateKey);
  }

  const res = await fetch(`/api/logs?date=${encodeURIComponent(dateKey)}`, {
    method: "GET",
    credentials: "same-origin",
  });
  if (!res.ok) {
    throw new Error("Unable to load saved logs from Neon.");
  }
  const data = await res.json();
  const rows = Array.isArray(data?.logs) ? data.logs : [];

  const foods = [];
  const exercises = [];

  for (const row of rows) {
    if (row.entry_type === "food") {
      foods.push({
        dbId: row.id,
        logId: String(row.id),
        title: row.item_name,
        calories: row.calories,
        protein: row.protein,
        carbs: row.carbs,
        fat: row.fat,
      });
    } else if (row.entry_type === "exercise") {
      exercises.push({
        dbId: row.id,
        logId: String(row.id),
        name: row.item_name,
        bodyPart: row.metadata?.bodyPart || "",
        caloriesBurned: row.calories ?? 0,
        durationMin: row.duration_minutes ?? 15,
      });
    }
  }

  return computeSummaryFromLists(dateKey, foods, exercises, "neon");
}

export async function saveFoodEntry(foodItem, dateKey = getLocalDateKey()) {
  const user = getCurrentUser();
  if (!user) {
    return addFoodLog(foodItem, dateKey);
  }
  if (!foodItem || !foodItem.title) {
    return { added: false, reason: "Invalid food item." };
  }
  if (isDuplicateClick(`food:${user.id}:${dateKey}:${foodItem.id}`)) {
    return { added: false, reason: "Duplicate click ignored." };
  }

  const res = await fetch("/api/logs", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      log_date: dateKey,
      entry_type: "food",
      item_name: foodItem.title,
      calories: toFiniteOrNull(foodItem.calories),
      protein: toFiniteOrNull(foodItem.protein),
      carbs: toFiniteOrNull(foodItem.carbs),
      fat: toFiniteOrNull(foodItem.fat),
      duration_minutes: null,
      metadata: { food_id: String(foodItem.id || "") },
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || "Failed to save food log.");
  }
  const data = await res.json();
  return { added: true, entry: data.log };
}

export async function saveExerciseEntry(
  exerciseItem,
  caloriesBurned = 100,
  durationMin = 15,
  dateKey = getLocalDateKey()
) {
  const user = getCurrentUser();
  if (!user) {
    return addExerciseLog(exerciseItem, caloriesBurned, durationMin, dateKey);
  }
  if (!exerciseItem || !exerciseItem.name) {
    return { added: false, reason: "Invalid exercise item." };
  }
  if (isDuplicateClick(`ex:${user.id}:${dateKey}:${exerciseItem.id}`)) {
    return { added: false, reason: "Duplicate click ignored." };
  }

  const res = await fetch("/api/logs", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      log_date: dateKey,
      entry_type: "exercise",
      item_name: exerciseItem.name,
      calories: caloriesBurned,
      protein: null,
      carbs: null,
      fat: null,
      duration_minutes: durationMin,
      metadata: {
        exercise_id: String(exerciseItem.id || ""),
        bodyPart: String(exerciseItem.bodyPart || ""),
      },
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || "Failed to save exercise log.");
  }
  const data = await res.json();
  return { added: true, entry: data.log };
}

export async function deleteLogEntry(type, entry, dateKey = getLocalDateKey()) {
  const user = getCurrentUser();
  if (!user) {
    if (type === "food") {
      return removeFoodLog(entry.logId, dateKey);
    }
    return removeExerciseLog(entry.logId, dateKey);
  }

  const res = await fetch(`/api/logs?id=${encodeURIComponent(entry.dbId)}`, {
    method: "DELETE",
    credentials: "same-origin",
  });
  if (!res.ok) {
    throw new Error("Failed to remove log entry.");
  }
  return true;
}

export function getGuestMigrationPayload() {
  const allLogs = readAllLogs();
  const entries = [];
  let foodCount = 0;
  let exerciseCount = 0;

  for (const [dateKey, bucket] of Object.entries(allLogs)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !bucket) {
      continue;
    }
    const foods = Array.isArray(bucket.foods) ? bucket.foods : [];
    for (const f of foods) {
      if (!f?.title) continue;
      foodCount += 1;
      entries.push({
        log_date: dateKey,
        entry_type: "food",
        item_name: String(f.title),
        calories: toFiniteOrNull(f.calories),
        protein: toFiniteOrNull(f.protein),
        carbs: toFiniteOrNull(f.carbs),
        fat: toFiniteOrNull(f.fat),
        duration_minutes: null,
        metadata: {
          food_id: String(f.id || ""),
          client_import_key: `${dateKey}:food:${f.logId || f.id || f.title}`,
        },
      });
    }

    const exercises = Array.isArray(bucket.exercises) ? bucket.exercises : [];
    for (const ex of exercises) {
      if (!ex?.name) continue;
      exerciseCount += 1;
      entries.push({
        log_date: dateKey,
        entry_type: "exercise",
        item_name: String(ex.name),
        calories: toFiniteOrNull(ex.caloriesBurned),
        protein: null,
        carbs: null,
        fat: null,
        duration_minutes: toFiniteOrNull(ex.durationMin),
        metadata: {
          exercise_id: String(ex.id || ""),
          bodyPart: String(ex.bodyPart || ""),
          client_import_key: `${dateKey}:ex:${ex.logId || ex.id || ex.name}`,
        },
      });
    }
  }

  return { foodCount, exerciseCount, entries };
}

export async function migrateGuestLogsToAccount() {
  const { entries } = getGuestMigrationPayload();
  if (entries.length === 0) {
    return { imported: 0, duplicates: 0, skipped: 0 };
  }

  const res = await fetch("/api/logs?action=migrate", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ entries }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || "Guest migration failed.");
  }

  // Only clear localStorage guest records after confirmed server success
  localStorage.removeItem(STORAGE_KEY);
  return data;
}

export function clearGuestLogs() {
  localStorage.removeItem(STORAGE_KEY);
}
