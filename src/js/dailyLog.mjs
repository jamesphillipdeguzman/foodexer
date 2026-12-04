// dailyLog.mjs - Modular local-date persistence for daily food and exercise tracking.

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
    typeof caloriesBurned === "number" && Number.isFinite(caloriesBurned) && caloriesBurned >= 0
      ? Math.round(caloriesBurned)
      : 0;
  const safeDuration =
    typeof durationMin === "number" && Number.isFinite(durationMin) && durationMin > 0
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

export function getDailySummary(dateKey = getLocalDateKey()) {
  const { foods, exercises } = getDayBucket(readAllLogs(), dateKey);

  let caloriesConsumed = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let missingNutritionCount = 0;

  for (const food of foods) {
    if (food.calories === null || food.protein === null || food.carbs === null || food.fat === null) {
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
    foodCount: foods.length,
    exerciseCount: exercises.length,
    caloriesConsumed,
    caloriesBurned,
    netCalories: caloriesConsumed - caloriesBurned,
    protein,
    carbs,
    fat,
    missingNutritionCount,
    foods,
    exercises,
  };
}
