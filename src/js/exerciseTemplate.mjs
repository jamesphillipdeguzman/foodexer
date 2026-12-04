// exerciseTemplate.mjs - Renders self-hosted exercise cards with 2-frame media, collapsible instructions, and log actions.

import { escapeHtml, getSafeImageUrl, renderListWithTemplate, toTitleCase } from "./utils.mjs";

const FALLBACK_EXERCISE_IMG = "/assets/images/exercise-fallback.svg";

function exerciseTemplate(item) {
  if (!item || typeof item !== "object") {
    return "";
  }

  const id = escapeHtml(item.id || item.slug || item.name);
  const name = escapeHtml(toTitleCase(item.name || "Exercise"));
  const bodyPart = escapeHtml(toTitleCase(item.bodyPart || "General"));
  const target = escapeHtml(toTitleCase(item.target || "N/A"));
  const equipment = escapeHtml(toTitleCase(item.equipment || "Body Only"));

  const rawMedia =
    Array.isArray(item.mediaUrls) && item.mediaUrls.length > 0
      ? item.mediaUrls
      : Array.isArray(item.media_urls) && item.media_urls.length > 0
        ? item.media_urls
        : item.gifUrl
          ? [item.gifUrl]
          : [];

  const frame0 = escapeHtml(getSafeImageUrl(rawMedia[0], FALLBACK_EXERCISE_IMG));
  const frame1 =
    rawMedia.length > 1
      ? escapeHtml(getSafeImageUrl(rawMedia[1], ""))
      : "";
  const hasTwoFrames = Boolean(frame1 && frame1 !== FALLBACK_EXERCISE_IMG);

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
      <div class="exercise-media-wrap">
        <button type="button" class="card-trigger exercise-card-btn" data-exercise-id="${id}" aria-label="View full details for ${name}">
          <img
            src="${frame0}"
            alt="${name}"
            width="240"
            height="240"
            loading="lazy"
            decoding="async"
            referrerpolicy="no-referrer"
            data-frame-0="${frame0}"
            ${hasTwoFrames ? `data-frame-1="${frame1}"` : ""}
          >
          <span class="exercise-title">${name}</span>
        </button>
        ${
          hasTwoFrames
            ? `<button type="button" class="media-toggle-btn" aria-pressed="false" aria-label="Toggle demonstration frames for ${name}">Animate</button>`
            : ""
        }
      </div>
      <div class="exercise-tags">
        <span class="badge badge-exer">${bodyPart}</span>
        <span class="badge">Target: ${target}</span>
        <span class="badge">Equip: ${equipment}</span>
      </div>
      <p class="exercise-secondary"><strong>Secondary:</strong> ${secondaryText}</p>
      <details class="exercise-steps-toggle">
        <summary>
          <span>Instructions (${steps.length})</span>
          <span class="chevron" aria-hidden="true">▾</span>
        </summary>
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
