// exerciseTemplate.mjs - Renders normalized exercise cards with muscle/equipment tags, expandable instructions, and log actions.

import { escapeHtml, getSafeImageUrl, renderListWithTemplate, toTitleCase } from "./utils.mjs";

const FALLBACK_EXERCISE_IMG = "/assets/images/exercise-fallback.svg";

function exerciseTemplate(item) {
  if (!item || typeof item !== "object") {
    return "";
  }

  const id = escapeHtml(item.id || item.name);
  const name = escapeHtml(toTitleCase(item.name || "Exercise"));
  const bodyPart = escapeHtml(toTitleCase(item.bodyPart || "General"));
  const target = escapeHtml(toTitleCase(item.target || "N/A"));
  const equipment = escapeHtml(toTitleCase(item.equipment || "Body Weight"));
  const gifUrl = escapeHtml(getSafeImageUrl(item.gifUrl, FALLBACK_EXERCISE_IMG));

  const secondaryText =
    Array.isArray(item.secondaryMuscles) && item.secondaryMuscles.length > 0
      ? escapeHtml(item.secondaryMuscles.map(toTitleCase).join(", "))
      : "None listed";

  const steps = Array.isArray(item.instructions) ? item.instructions : [];
  const stepsHtml =
    steps.length > 0
      ? `<ol class="card-steps">${steps
          .map((step) => `<li>${escapeHtml(step)}</li>`)
          .join("")}</ol>`
      : `<p class="card-steps-empty">No instructions provided.</p>`;

  return `<li class="exercise-items">
    <article class="card-surface">
      <button type="button" class="card-trigger exercise-card-btn" data-exercise-id="${id}" aria-label="View full details for ${name}">
        <img src="${gifUrl}" alt="${name}" width="240" height="240" loading="lazy" decoding="async" referrerpolicy="no-referrer">
        <span class="exercise-title">${name}</span>
      </button>
      <div class="exercise-tags">
        <span class="badge badge-exer">${bodyPart}</span>
        <span class="badge">Target: ${target}</span>
        <span class="badge">Equip: ${equipment}</span>
      </div>
      <p class="exercise-secondary"><strong>Secondary:</strong> ${secondaryText}</p>
      <details class="exercise-steps-toggle">
        <summary>Instructions (${steps.length})</summary>
        ${stepsHtml}
      </details>
      <div class="card-actions">
        <button type="button" class="log-btn log-btn-exer" data-log-exercise-id="${id}">+ Log Exercise</button>
      </div>
    </article>
  </li>`;
}

export default class ExerciseList {
  constructor(title, dataSource, listElement) {
    this.title = title;
    this.dataSource = dataSource;
    this.listElement = listElement;
  }

  renderList(exerciseList) {
    const container =
      this.listElement || document.getElementById("exercise-container");
    if (!container) {
      return 0;
    }

    const items = Array.isArray(exerciseList)
      ? exerciseList
      : exerciseList?.items ||
        exerciseList?.exercises ||
        exerciseList?.data ||
        [];

    if (items.length > 0) {
      renderListWithTemplate(
        exerciseTemplate,
        container,
        items,
        "afterbegin",
        true
      );
      return container.children.length;
    }

    container.innerHTML =
      '<li class="empty-state">No exercises matched your filter. Try another body part or keyword.</li>';
    return 0;
  }
}
