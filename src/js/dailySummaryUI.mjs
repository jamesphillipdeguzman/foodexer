// dailySummaryUI.mjs - Renders Neon-backed or Guest Daily Summary + optional Guest Migration prompt.

import {
  clearGuestLogs,
  deleteLogEntry,
  getGuestMigrationPayload,
  loadActiveDailySummary,
  migrateGuestLogsToAccount,
} from "./dailyLog.mjs";
import { getCurrentUser } from "./auth.mjs";
import { showToast } from "./toast.mjs";
import { toTitleCase } from "./utils.mjs";

function createStatCard(label, value, unit = "", accentClass = "") {
  const card = document.createElement("div");
  card.className = `summary-stat ${accentClass}`.trim();

  const labelEl = document.createElement("span");
  labelEl.className = "summary-stat-label";
  labelEl.textContent = label;

  const valueEl = document.createElement("strong");
  valueEl.className = "summary-stat-value";
  valueEl.textContent = unit ? `${value} ${unit}` : String(value);

  card.appendChild(labelEl);
  card.appendChild(valueEl);
  return card;
}

function createLogRow(text, onRemove) {
  const li = document.createElement("li");
  li.className = "summary-log-item";

  const span = document.createElement("span");
  span.textContent = text;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "summary-remove-btn";
  btn.textContent = "Remove";
  btn.addEventListener("click", onRemove);

  li.appendChild(span);
  li.appendChild(btn);
  return li;
}

function buildMigrationBanner(container) {
  const user = getCurrentUser();
  if (!user) {
    return null;
  }
  const { foodCount, exerciseCount } = getGuestMigrationPayload();
  if (foodCount === 0 && exerciseCount === 0) {
    return null;
  }

  const banner = document.createElement("div");
  banner.className = "migration-banner";

  const msg = document.createElement("p");
  msg.textContent = `You have ${foodCount} food and ${exerciseCount} exercise guest entries saved in this browser. Import them into your Neon account?`;

  const actions = document.createElement("div");
  actions.className = "migration-actions";

  const importBtn = document.createElement("button");
  importBtn.type = "button";
  importBtn.className = "migration-import-btn";
  importBtn.textContent = "Import Guest Logs";
  importBtn.addEventListener("click", async () => {
    importBtn.disabled = true;
    try {
      const res = await migrateGuestLogsToAccount();
      showToast(
        `Imported ${res.imported} entries (${res.duplicates} already present).`,
        "info"
      );
      await renderDailySummary(container);
    } catch (err) {
      importBtn.disabled = false;
      showToast(err.message || "Could not import guest logs.", "warning");
    }
  });

  const skipBtn = document.createElement("button");
  skipBtn.type = "button";
  skipBtn.className = "migration-skip-btn";
  skipBtn.textContent = "Skip & Keep Account Only";
  skipBtn.addEventListener("click", async () => {
    clearGuestLogs();
    showToast("Skipped guest log import.", "info", 2500);
    await renderDailySummary(container);
  });

  actions.appendChild(importBtn);
  actions.appendChild(skipBtn);
  banner.appendChild(msg);
  banner.appendChild(actions);
  return banner;
}

export async function renderDailySummary(container) {
  if (!container) {
    return;
  }

  let summary;
  try {
    summary = await loadActiveDailySummary();
  } catch (err) {
    container.textContent = "";
    const errEl = document.createElement("p");
    errEl.className = "summary-note";
    errEl.textContent = err.message || "Unable to load daily summary.";
    container.appendChild(errEl);
    return;
  }

  container.textContent = "";

  const migrationBanner = buildMigrationBanner(container);
  if (migrationBanner) {
    container.appendChild(migrationBanner);
  }

  const header = document.createElement("div");
  header.className = "summary-header";

  const title = document.createElement("h2");
  title.textContent = `Daily Summary (${summary.dateKey})`;

  const user = getCurrentUser();
  const counts = document.createElement("span");
  counts.className = "summary-counts";
  const storageTag =
    summary.source === "neon" && user
      ? `Synced to ${user.name}`
      : "Local Guest Storage";
  counts.textContent = `${summary.foodCount} food · ${summary.exerciseCount} exercise · ${storageTag}`;

  header.appendChild(title);
  header.appendChild(counts);
  container.appendChild(header);

  const grid = document.createElement("div");
  grid.className = "summary-stats-grid";
  grid.appendChild(
    createStatCard("Calories Consumed", summary.caloriesConsumed, "kcal", "stat-food")
  );
  grid.appendChild(
    createStatCard("Calories Burned", summary.caloriesBurned, "kcal", "stat-exercise")
  );
  grid.appendChild(
    createStatCard("Net Calories", summary.netCalories, "kcal", "stat-net")
  );
  grid.appendChild(createStatCard("Protein", summary.protein, "g"));
  grid.appendChild(createStatCard("Carbohydrates", summary.carbs, "g"));
  grid.appendChild(createStatCard("Fat", summary.fat, "g"));
  container.appendChild(grid);

  if (summary.missingNutritionCount > 0) {
    const note = document.createElement("p");
    note.className = "summary-note";
    note.textContent = `Note: ${summary.missingNutritionCount} logged food ${
      summary.missingNutritionCount === 1 ? "item lacks" : "items lack"
    } complete nutrition data and ${
      summary.missingNutritionCount === 1 ? "is" : "are"
    } excluded from missing macro totals.`;
    container.appendChild(note);
  }

  if (summary.foods.length === 0 && summary.exercises.length === 0) {
    const emptyNote = document.createElement("p");
    emptyNote.className = "summary-empty-note";
    emptyNote.textContent =
      "No meals or workouts logged yet today. Log a food item or exercise to update your calorie balance.";
    container.appendChild(emptyNote);
  }

  if (summary.foods.length > 0 || summary.exercises.length > 0) {
    const details = document.createElement("details");
    details.className = "summary-entries";

    const sumEl = document.createElement("summary");
    sumEl.textContent = "View / manage today's logged entries";
    details.appendChild(sumEl);

    const list = document.createElement("ul");
    list.className = "summary-log-list";

    summary.foods.forEach((food) => {
      const calText = food.calories !== null ? `${food.calories} kcal` : "Calories N/A";
      list.appendChild(
        createLogRow(`Food: ${food.title} (${calText})`, async () => {
          try {
            await deleteLogEntry("food", food, summary.dateKey);
            await renderDailySummary(container);
          } catch (err) {
            showToast(err.message || "Failed to remove food log.", "warning");
          }
        })
      );
    });

    summary.exercises.forEach((ex) => {
      list.appendChild(
        createLogRow(
          `Exercise: ${toTitleCase(ex.name)} (-${ex.caloriesBurned} kcal, ${ex.durationMin} min)`,
          async () => {
            try {
              await deleteLogEntry("exercise", ex, summary.dateKey);
              await renderDailySummary(container);
            } catch (err) {
              showToast(err.message || "Failed to remove exercise log.", "warning");
            }
          }
        )
      );
    });

    details.appendChild(list);
    container.appendChild(details);
  }
}
