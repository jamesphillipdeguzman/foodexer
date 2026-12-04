// exerciseList.js - Debounced exercise search (300ms), AbortController cancellation, daily logging, and accessible modal.

import { fetchExerciseData, fetchExerciseAPI } from "./exercise.mjs";
import ExerciseList from "./exerciseTemplate.mjs";
import { addExerciseLog } from "./dailyLog.mjs";
import { renderDailySummary } from "./dailySummaryUI.mjs";
import {
  debounce,
  getSafeImageUrl,
  qs,
  removeHtmlTags,
  toTitleCase,
  getIsLocalJsonFromStorage,
} from "./utils.mjs";
import { checkSignup } from "./app.mjs";

const FALLBACK_EXERCISE_IMG = "/assets/images/exercise-fallback.svg";

const modal = qs("#exerciseModal");
const closeModalBtn = qs("#closeModal");
const exerciseContainer = qs("#exercise-container");
const bodyPartSelect = qs("#bodyPartSelect");
const fetchExerciseBtn = qs("#fetchExercise");
const exercisePrompt = qs("#exercisePrompt");
const searchInput = qs("#exerciseSearchInput");
const summaryContainer = qs("#daily-summary");

const isLocalJson = getIsLocalJsonFromStorage();
const exerList = new ExerciseList("exercise", null, exerciseContainer);

let activeController = null;
let activeSearchId = 0;
let loadedExercises = [];
let lastFocusedEl = null;

function setStatusMessage(message, isError = false, onRetry = null) {
  if (!exercisePrompt) {
    return;
  }
  exercisePrompt.textContent = message;
  exercisePrompt.classList.toggle("is-error", isError);

  if (isError && typeof onRetry === "function") {
    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "retry-button";
    retryBtn.textContent = "Retry";
    retryBtn.addEventListener("click", onRetry);
    exercisePrompt.appendChild(document.createTextNode(" "));
    exercisePrompt.appendChild(retryBtn);
  }
}

function showLoadingSkeletons(count = 6) {
  if (!exerciseContainer) {
    return;
  }
  exerciseContainer.innerHTML = Array.from({ length: count })
    .map(
      () =>
        '<li class="exercise-items skeleton-card" aria-hidden="true"><div class="skeleton-img"></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></li>'
    )
    .join("");
}

function openModal() {
  if (!modal) {
    return;
  }
  modal.style.display = "block";
  modal.setAttribute("aria-hidden", "false");
  closeModalBtn?.focus();
}

function closeModal() {
  if (!modal) {
    return;
  }
  modal.style.display = "none";
  modal.setAttribute("aria-hidden", "true");
  lastFocusedEl?.focus();
}

closeModalBtn?.addEventListener("click", closeModal);

window.addEventListener("click", (event) => {
  if (event.target === modal) {
    closeModal();
  }
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && modal && modal.style.display === "block") {
    closeModal();
  }
});

// Safe image fallback without inline onerror attributes
exerciseContainer?.addEventListener(
  "error",
  (event) => {
    const img = event.target;
    if (img && img.tagName === "IMG" && !img.dataset.fallbackApplied) {
      img.dataset.fallbackApplied = "1";
      img.src = FALLBACK_EXERCISE_IMG;
    }
  },
  true
);

function applyTextFilter(items, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) {
    return items;
  }
  return items.filter((item) => {
    const haystack = [item.name, item.target, item.equipment, item.bodyPart]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

async function loadExercises() {
  const bodyPart = bodyPartSelect?.value || "";
  const query = searchInput?.value || "";

  if (!isLocalJson && !bodyPart) {
    setStatusMessage("Please select a body part to load exercises.");
    return;
  }

  const searchId = ++activeSearchId;
  if (activeController) {
    activeController.abort();
  }
  activeController = new AbortController();

  if (fetchExerciseBtn) {
    fetchExerciseBtn.disabled = true;
  }
  setStatusMessage("Loading exercises...");
  showLoadingSkeletons();

  try {
    const raw = isLocalJson
      ? await fetchExerciseData(bodyPart, activeController.signal)
      : await fetchExerciseAPI(bodyPart, activeController.signal);

    if (searchId !== activeSearchId) {
      return;
    }

    const baseList = Array.isArray(raw)
      ? raw
      : raw?.items || raw?.exercises || raw?.data || [];
    loadedExercises = applyTextFilter(baseList, query);
    exerList.renderList(loadedExercises);

    setStatusMessage(
      loadedExercises.length > 0
        ? `Showing ${loadedExercises.length} ${loadedExercises.length === 1 ? "exercise" : "exercises"}.`
        : "No matching exercises found."
    );
  } catch (error) {
    if (error.name === "AbortError" || searchId !== activeSearchId) {
      return;
    }
    loadedExercises = [];
    exerciseContainer.innerHTML = "";
    setStatusMessage(
      error.message || "Unable to load exercise data.",
      true,
      loadExercises
    );
  } finally {
    if (searchId === activeSearchId && fetchExerciseBtn) {
      fetchExerciseBtn.disabled = false;
    }
  }
}

function estimateCaloriesBurned(bodyPart) {
  return String(bodyPart || "").toLowerCase() === "cardio" ? 150 : 90;
}

function openExerciseDetails(exerciseId) {
  const exercise = loadedExercises.find(
    (item) => String(item.id || item.name) === String(exerciseId)
  );
  if (!exercise) {
    return;
  }

  const titleEl = qs("#exerciseTitle");
  if (titleEl) {
    titleEl.textContent = "";
    const heading = document.createElement("h2");
    heading.textContent = toTitleCase(exercise.name || "Exercise");
    titleEl.appendChild(heading);
  }

  const imageEl = qs("#exerciseImage");
  if (imageEl) {
    imageEl.referrerPolicy = "no-referrer";
    imageEl.src = getSafeImageUrl(exercise.gifUrl, FALLBACK_EXERCISE_IMG);
    imageEl.alt = exercise.name || "Exercise demonstration";
    imageEl.onerror = () => {
      imageEl.onerror = null;
      imageEl.src = FALLBACK_EXERCISE_IMG;
    };
  }

  const metaEl = qs("#exerciseMeta");
  if (metaEl) {
    const secondary = Array.isArray(exercise.secondaryMuscles) && exercise.secondaryMuscles.length > 0
      ? exercise.secondaryMuscles.map(toTitleCase).join(", ")
      : "None";
    metaEl.textContent = `Body Part: ${toTitleCase(exercise.bodyPart || "")} • Target: ${toTitleCase(exercise.target || "")} • Equipment: ${toTitleCase(exercise.equipment || "")} • Secondary: ${secondary}`;
  }

  const instructionList = qs("#exerciseInstruction");
  if (instructionList) {
    instructionList.textContent = "";
    const instructionsArray = Array.isArray(exercise.instructions)
      ? exercise.instructions
      : typeof exercise.instructions === "string"
        ? exercise.instructions
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
        : [];

    instructionsArray.forEach((instruction) => {
      const listItem = document.createElement("li");
      listItem.textContent = removeHtmlTags(instruction);
      instructionList.appendChild(listItem);
    });
  }

  openModal();
}

exerciseContainer?.addEventListener("click", (event) => {
  const logBtn = event.target.closest("[data-log-exercise-id]");
  if (logBtn) {
    const id = logBtn.getAttribute("data-log-exercise-id");
    const item = loadedExercises.find(
      (ex) => String(ex.id || ex.name) === String(id)
    );
    if (item) {
      const estimated = estimateCaloriesBurned(item.bodyPart);
      const result = addExerciseLog(item, estimated, 15);
      if (result.added) {
        renderDailySummary(summaryContainer);
        setStatusMessage(
          `Logged "${toTitleCase(item.name)}" (-${estimated} kcal, 15 min) to today's summary.`
        );
      }
    }
    return;
  }

  const trigger = event.target.closest("[data-exercise-id]");
  if (!trigger) {
    return;
  }
  const exerciseId = trigger.getAttribute("data-exercise-id");
  if (exerciseId) {
    lastFocusedEl = trigger;
    openExerciseDetails(exerciseId);
  }
});

bodyPartSelect?.addEventListener("change", () => {
  if (bodyPartSelect.value || isLocalJson) {
    loadExercises();
  }
});

fetchExerciseBtn?.addEventListener("click", loadExercises);

if (searchInput) {
  const debouncedFilter = debounce(() => {
    loadExercises();
  }, 300);

  searchInput.addEventListener("input", debouncedFilter);
}

document.addEventListener("DOMContentLoaded", () => {
  checkSignup();
  renderDailySummary(summaryContainer);
});
