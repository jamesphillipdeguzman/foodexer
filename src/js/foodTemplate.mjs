// foodTemplate.mjs - Renders one normalized food record per template invocation.

import { escapeHtml, renderListWithTemplate } from "./utils.mjs";

const FALLBACK_FOOD_IMG = "/assets/images/food-fallback.svg";

function formatNutrient(value, unit) {
  return typeof value === "number" && Number.isFinite(value)
    ? `${value} ${unit}`
    : "N/A";
}

// renderListWithTemplate maps this function over the array, so its argument
// is ONE food record, not the complete result list.
function foodTemplate(item) {
  if (!item || typeof item !== "object" || !String(item.title || "").trim()) {
    return "";
  }

  const id = escapeHtml(item.id);
  const title = escapeHtml(item.title.trim());
  const image = escapeHtml(item.image || FALLBACK_FOOD_IMG);
  const calories = escapeHtml(formatNutrient(item.calories, "kcal"));
  const protein = escapeHtml(formatNutrient(item.protein, "g"));
  const carbs = escapeHtml(formatNutrient(item.carbs, "g"));
  const fat = escapeHtml(formatNutrient(item.fat, "g"));
  const readyText =
    typeof item.readyInMinutes === "number"
      ? `${item.readyInMinutes} min`
      : "Time N/A";

  return `<li class="food-items">
    <article class="card-surface">
      <button type="button" class="card-trigger" data-food-id="${id}" data-food-source="${escapeHtml(item.source || "spoonacular")}" aria-label="View recipe for ${title}">
        <img src="${image}" alt="${title}" width="312" height="231" loading="lazy" decoding="async" referrerpolicy="no-referrer">
        <span class="card-title">${title}</span>
        <span class="card-submeta">${escapeHtml(readyText)}</span>
      </button>
      <div class="macro-badges" aria-label="Nutrition summary">
        <span class="badge badge-cal">Cal: ${calories}</span>
        <span class="badge">P: ${protein}</span>
        <span class="badge">C: ${carbs}</span>
        <span class="badge">F: ${fat}</span>
      </div>
      <div class="card-actions">
        <button type="button" class="log-btn" data-log-food-id="${id}">+ Log Food</button>
      </div>
    </article>
  </li>`;
}

export default class FoodList {
  constructor(title, dataSource, listElement) {
    this.title = title;
    this.dataSource = dataSource;
    this.listElement = listElement;
  }

  renderList(foodlist) {
    const items = Array.isArray(foodlist?.results)
      ? foodlist.results
      : Array.isArray(foodlist)
        ? foodlist
        : [];
    const validItems = items.filter(
      (item) => item && typeof item === "object" && String(item.title || "").trim()
    );

    if (validItems.length > 0) {
      renderListWithTemplate(foodTemplate, this.listElement, validItems, "afterbegin", true);
    } else {
      this.listElement.innerHTML =
        '<li class="empty-state">No valid food results were returned. Try another search or check the API status.</li>';
    }
  }
}
