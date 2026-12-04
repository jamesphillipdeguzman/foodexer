// dailySummaryUI.mjs - Renders the Daily Nutrition & Exercise Summary panel cleanly using safe DOM APIs.

import {
  getDailySummary,
  removeFoodLog,
  removeExerciseLog,
} from "./dailyLog.mjs";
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

export function renderDailySummary(container) {
  if (!container) {
    return;
  }

  const summary = getDailySummary();
  container.textContent = "";

  const header = document.createElement("div");
  header.className = "summary-header";

  const title = document.createElement("h2");
  title.textContent = `Daily Summary (${summary.dateKey})`;

  const counts = document.createElement("span");
  counts.className = "summary-counts";
  counts.textContent = `${summary.foodCount} food · ${summary.exerciseCount} exercise`;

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
        createLogRow(`Food: ${food.title} (${calText})`, () => {
          removeFoodLog(food.logId, summary.dateKey);
          renderDailySummary(container);
        })
      );
    });

    summary.exercises.forEach((ex) => {
      list.appendChild(
        createLogRow(
          `Exercise: ${toTitleCase(ex.name)} (-${ex.caloriesBurned} kcal, ${ex.durationMin} min)`,
          () => {
            removeExerciseLog(ex.logId, summary.dateKey);
            renderDailySummary(container);
          }
        )
      );
    });

    details.appendChild(list);
    container.appendChild(details);
  }
}
