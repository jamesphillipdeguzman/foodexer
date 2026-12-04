// foodTemplate.mjs - Renders accessible food cards and FoodList helper.

import { escapeHtml, renderListWithTemplate } from "./utils.mjs";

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
      const image = escapeHtml(item.image || "");

      return `<li class="food-items">
        <button type="button" class="card-trigger" data-food-id="${id}" aria-label="View recipe for ${title}">
          <img src="${image}" alt="${title}" width="312" height="231" loading="lazy" decoding="async">
          <span class="card-title">${title}</span>
        </button>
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
        : foodlist && typeof foodlist === "object"
          ? Object.values(foodlist)
          : [];

    if (items.length > 0) {
      renderListWithTemplate(foodTemplate, this.listElement, items, "afterbegin", true);
    } else {
      this.listElement.innerHTML =
        '<li class="empty-state">No food items matched your search. Try another keyword.</li>';
    }
  }
}
