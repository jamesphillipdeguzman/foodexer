import { neon } from "@neondatabase/serverless";

export const DEFAULT_EXERCISE_MEDIA_BASE =
  process.env.EXERCISE_MEDIA_BASE_URL ||
  "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/";

export function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url || typeof url !== "string" || !url.trim()) {
    return null;
  }
  return neon(url.trim());
}

export function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

const MUSCLE_TO_BODY_PART = {
  chest: "chest",
  lats: "back",
  "lower back": "back",
  "middle back": "back",
  traps: "back",
  neck: "back",
  shoulders: "shoulders",
  biceps: "upper arms",
  triceps: "upper arms",
  forearms: "lower arms",
  quadriceps: "upper legs",
  hamstrings: "upper legs",
  glutes: "upper legs",
  abductors: "upper legs",
  adductors: "upper legs",
  calves: "lower legs",
  abdominals: "waist",
};

export function normalizeBodyPart(primaryMuscles, category = "") {
  if (String(category || "").toLowerCase() === "cardio") {
    return "cardio";
  }
  const primary = Array.isArray(primaryMuscles)
    ? String(primaryMuscles[0] || "").toLowerCase().trim()
    : "";
  return MUSCLE_TO_BODY_PART[primary] || "back";
}

export function normalizeFreeExerciseItem(
  item,
  mediaBaseUrl = DEFAULT_EXERCISE_MEDIA_BASE
) {
  if (!item || !item.id || !item.name) {
    return null;
  }

  const name = String(item.name).trim();
  const slug = slugify(item.id) || slugify(name);
  if (!slug || !name) {
    return null;
  }

  const primaryMuscles = Array.isArray(item.primaryMuscles)
    ? item.primaryMuscles.map((m) => String(m).trim()).filter(Boolean)
    : [];
  const secondaryMuscles = Array.isArray(item.secondaryMuscles)
    ? item.secondaryMuscles.map((m) => String(m).trim()).filter(Boolean)
    : [];
  const instructions = Array.isArray(item.instructions)
    ? item.instructions.map((s) => String(s).trim()).filter(Boolean)
    : [];

  const base = mediaBaseUrl.endsWith("/") ? mediaBaseUrl : `${mediaBaseUrl}/`;
  const mediaUrls = Array.isArray(item.images)
    ? item.images
        .map((rel) => String(rel || "").trim())
        .filter(Boolean)
        .map((rel) => (rel.startsWith("https://") ? rel : `${base}${rel}`))
    : [];

  const category = item.category ? String(item.category).trim() : null;
  const bodyPart = normalizeBodyPart(primaryMuscles, category);
  const target = primaryMuscles[0] || bodyPart;
  const equipment = item.equipment
    ? String(item.equipment).trim()
    : "body only";

  return {
    id: slug,
    slug,
    name,
    bodyPart,
    target,
    equipment,
    secondaryMuscles,
    instructions,
    mediaUrls,
    media_urls: mediaUrls,
    gifUrl: mediaUrls[0] || "",
    level: item.level ? String(item.level).trim() : null,
    mechanic: item.mechanic ? String(item.mechanic).trim() : null,
    category,
    metValue: bodyPart === "cardio" ? 7.0 : 4.5,
  };
}

export function sanitizeHttpsUrl(url) {
  if (typeof url !== "string") {
    return "";
  }
  const trimmed = url.trim();
  if (!trimmed) {
    return "";
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" ? parsed.href : "";
  } catch {
    return "";
  }
}

export async function writeThroughExercises(sql, records) {
  if (!sql || !Array.isArray(records) || records.length === 0) {
    return;
  }
  for (const r of records) {
    try {
      await sql`
        INSERT INTO exercises (
          slug, name, body_part, target, equipment,
          secondary_muscles, instructions, media_urls,
          level, mechanic, category, met_value, is_custom
        ) VALUES (
          ${r.slug}, ${r.name}, ${r.bodyPart}, ${r.target}, ${r.equipment},
          ${JSON.stringify(r.secondaryMuscles || [])}::jsonb,
          ${JSON.stringify(r.instructions || [])}::jsonb,
          ${JSON.stringify(r.mediaUrls || [])}::jsonb,
          ${r.level || null}, ${r.mechanic || null}, ${r.category || null},
          ${r.metValue ?? null}, FALSE
        )
        ON CONFLICT (slug) DO NOTHING
      `;
    } catch {
      // Ignore individual write-through conflicts/errors
    }
  }
}

export async function writeThroughFoods(sql, records) {
  if (!sql || !Array.isArray(records) || records.length === 0) {
    return;
  }
  for (const r of records) {
    try {
      await sql`
        INSERT INTO foods (
          slug, title, category, calories, protein, carbs, fat,
          serving_size, ready_in_minutes, image_url,
          ingredients, instructions, source_url, source, is_custom
        ) VALUES (
          ${r.id}, ${r.title}, ${r.category || null},
          ${r.calories}, ${r.protein}, ${r.carbs}, ${r.fat},
          ${r.servingSize || null}, ${r.readyInMinutes ?? null}, ${r.image || null},
          ${JSON.stringify(r.ingredients || [])}::jsonb,
          ${JSON.stringify(r.instructions || [])}::jsonb,
          ${r.sourceUrl || null}, ${r.source || "external"}, FALSE
        )
        ON CONFLICT (slug) DO NOTHING
      `;
    } catch {
      // Ignore individual write-through conflicts/errors
    }
  }
}
