// exerciseTemplate.mjs - Renders accessible exercise cards and ExerciseList helper.

import { escapeHtml, renderListWithTemplate, toTitleCase } from "./utils.mjs";

function exerciseTemplate(exerciseItems) {
  const items = Array.isArray(exerciseItems)
    ? exerciseItems
    : exerciseItems && typeof exerciseItems === "object"
      ? Object.values(exerciseItems)
      : [];

  return items
    .map((item) => {
      const id = escapeHtml(item.id || item.name);
      const name = escapeHtml(toTitleCase(item.name || "Exercise"));
      const bodyPart = escapeHtml(toTitleCase(item.bodyPart || ""));
      const target = escapeHtml(toTitleCase(item.target || ""));
      const equipment = escapeHtml(toTitleCase(item.equipment || ""));
      const gifUrl = escapeHtml(item.gifUrl || "");

      return `<li class="exercise-items">
        <button type="button" class="card-trigger exercise-card-btn" data-exercise-id="${id}" aria-label="View instructions for ${name}">
          ${
            gifUrl
              ? `<img src="${gifUrl}" alt="${name}" width="240" height="240" loading="lazy" decoding="async">`
              : ""
          }
          <span class="exercise-title">${name}</span>
          <span class="exercise-meta">${bodyPart}${target ? ` • ${target}` : ""}${equipment ? ` • ${equipment}` : ""}</span>
        </button>
      </li>`;
    })
    .join("");
}

export default class ExerciseList {
  constructor(title, dataSource, listElement) {
    this.title = title;
    this.dataSource = dataSource;
    this.listElement = listElement;
  }

  renderList(exerciseList) {
    const items = Array.isArray(exerciseList)
      ? exerciseList
      : exerciseList && typeof exerciseList === "object"
        ? Object.values(exerciseList)
        : [];

    if (items.length > 0) {
      renderListWithTemplate(
        exerciseTemplate,
        this.listElement,
        items,
        "afterbegin",
        true
      );
    } else {
      this.listElement.innerHTML =
        '<li class="empty-state">No exercises matched your filter. Try another body part or keyword.</li>';
    }
  }
}
