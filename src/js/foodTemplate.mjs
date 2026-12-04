// foodTemplate.mjs - Renders normalized food cards with nutrition badges, fallback images, and log actions.

import { escapeHtml, getSafeImageUrl, renderListWithTemplate } from "./utils.mjs";

const FALLBACK_FOOD_IMG = "/assets/images/food-fallback.svg";

function formatNutrient(value, unit) {
  return typeof value === "number" && Number.isFinite(value)
    ? `${value} ${unit}`
    : "N/A";
}

function foodTemplate(foodItems) {
  const items = Array.isArray(foodItems)
    ? foodItems
    : foodItems && typeof foodItems === "object"
      ? Object.values(foodItems)
      : [];

  return items
    .map((item) => {
      const id = escapeHtml(item.id);
      const title = escapeHtml(item.title || "Untitled Recipe");
      const image = escapeHtml(getSafeImageUrl(item.image, FALLBACK_FOOD_IMG));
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
          <button type="button" class="card-trigger" data-food-id="${id}" aria-label="View recipe for ${title}">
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
    })
    .join("");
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

    if (items.length > 0) {
      renderListWithTemplate(foodTemplate, this.listElement, items, "afterbegin", true);
    } else {
      this.listElement.innerHTML =
        '<li class="empty-state">No food items matched your search. Try another keyword.</li>';
    }
  }
}
