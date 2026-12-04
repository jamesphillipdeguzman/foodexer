// exerciseList.js - Debounced exercise search (300ms), AbortController cancellation, daily logging, and accessible modal.

import { fetchExerciseData, fetchExerciseAPI } from "./exercise.mjs";
import ExerciseList from "./exerciseTemplate.mjs";
import { saveExerciseEntry } from "./dailyLog.mjs";
import { renderDailySummary } from "./dailySummaryUI.mjs";
import { getApiProvider } from "./settings.mjs";
import { showToast } from "./toast.mjs";
import {
  debounce,
  getSafeImageUrl,
  qs,
  removeHtmlTags,
  toTitleCase,
  getIsLocalJsonFromStorage,
} from "./utils.mjs";

const FALLBACK_EXERCISE_IMG = "/assets/images/exercise-fallback.svg";

const modal = qs("#exerciseModal");
const closeModalBtn = qs("#closeModal");
const exerciseContainer = document.getElementById("exercise-container");
const bodyPartSelect = qs("#bodyPartSelect");
const fetchExerciseBtn = qs("#fetchExercise");
const exercisePrompt = qs("#exercisePrompt");
const searchInput = qs("#exerciseSearchInput");
const summaryContainer = qs("#daily-summary");
const sourceBadge = qs("#exerciseSourceBadge");

function updateSourceBadge(actualSource) {
  if (!sourceBadge) {
    return;
  }
  const effective = actualSource || getApiProvider();
  const isRapid = effective === "rapidapi";
  sourceBadge.textContent = isRapid
    ? "Source: RapidAPI"
    : "Source: Self-Hosted Neon DB";
  sourceBadge.dataset.source = isRapid ? "rapidapi" : "neon";
}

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

  if (!isLocalJson && !bodyPart && !query.trim()) {
    setStatusMessage("Please select a body part or enter a search keyword.");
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
  clearAllFrameAnimations();
  setStatusMessage("Loading exercises...");
  showLoadingSkeletons();

  try {
    const raw = isLocalJson
      ? await fetchExerciseData(bodyPart, activeController.signal)
      : await fetchExerciseAPI({ bodyPart, q: query }, activeController.signal);

    if (searchId !== activeSearchId) {
      return;
    }

    const baseList = Array.isArray(raw)
      ? raw
      : raw?.items || raw?.exercises || raw?.data || [];
    loadedExercises = isLocalJson ? applyTextFilter(baseList, query) : baseList;
    if (!isLocalJson) {
      updateSourceBadge(raw?.actualSource || raw?.source);
      if (raw?.fallbackReason) {
        showToast(raw.fallbackReason, "warning");
      }
    }
    const renderedCount = exerList.renderList(loadedExercises);

    setStatusMessage(
      renderedCount > 0
        ? `Showing ${renderedCount} ${renderedCount === 1 ? "exercise" : "exercises"}.`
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

// Two-frame demonstration animation (respects prefers-reduced-motion & touch devices)
const frameTimers = new WeakMap();
const activeFrameTimers = new Set();
const preloadedUrls = new Set();

const prefersReducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function preloadFrame(url) {
  if (!url || preloadedUrls.has(url)) {
    return;
  }
  preloadedUrls.add(url);
  const preloader = new Image();
  preloader.referrerPolicy = "no-referrer";
  preloader.src = url;
}

function clearAllFrameAnimations() {
  for (const timer of activeFrameTimers) {
    clearInterval(timer);
  }
  activeFrameTimers.clear();
}

function stopFrameAnimation(card, resetToStart = true) {
  const timer = frameTimers.get(card);
  if (timer) {
    clearInterval(timer);
    activeFrameTimers.delete(timer);
    frameTimers.delete(card);
  }
  const img = card.querySelector("img[data-frame-0]");
  if (resetToStart && img && img.dataset.frame0) {
    img.src = img.dataset.frame0;
  }
}

function startFrameAnimation(card, immediateSwap = false) {
  const img = card.querySelector("img[data-frame-1]");
  if (!img || !img.dataset.frame0 || !img.dataset.frame1) {
    return;
  }
  preloadFrame(img.dataset.frame1);
  stopFrameAnimation(card, false);

  let showingSecond = immediateSwap;
  if (immediateSwap) {
    img.src = img.dataset.frame1;
  }

  const timer = setInterval(() => {
    showingSecond = !showingSecond;
    img.src = showingSecond ? img.dataset.frame1 : img.dataset.frame0;
  }, 800);
  frameTimers.set(card, timer);
  activeFrameTimers.add(timer);
}

exerciseContainer?.addEventListener("pointerenter", (event) => {
  const card = event.target.closest(".exercise-media-wrap");
  const img = card?.querySelector("img[data-frame-1]");
  if (!card || !img) {
    return;
  }
  preloadFrame(img.dataset.frame1);
  if (prefersReducedMotion()) {
    return;
  }
  const toggleBtn = card.querySelector(".media-toggle-btn");
  if (toggleBtn?.getAttribute("aria-pressed") === "true") {
    return;
  }
  startFrameAnimation(card, false);
}, true);

exerciseContainer?.addEventListener("pointerleave", (event) => {
  const card = event.target.closest(".exercise-media-wrap");
  if (!card) {
    return;
  }
  const toggleBtn = card.querySelector(".media-toggle-btn");
  if (toggleBtn?.getAttribute("aria-pressed") === "true") {
    return;
  }
  stopFrameAnimation(card, true);
}, true);

exerciseContainer?.addEventListener("click", async (event) => {
  const mediaBtn = event.target.closest(".media-toggle-btn");
  if (mediaBtn) {
    const card = mediaBtn.closest(".exercise-media-wrap");
    const img = card?.querySelector("img[data-frame-1]");
    if (!card || !img) {
      return;
    }
    preloadFrame(img.dataset.frame1);
    const isPressed = mediaBtn.getAttribute("aria-pressed") === "true";
    if (prefersReducedMotion()) {
      const nextSecond = !isPressed;
      img.src = nextSecond ? img.dataset.frame1 : img.dataset.frame0;
      mediaBtn.setAttribute("aria-pressed", String(nextSecond));
      mediaBtn.textContent = nextSecond ? "Start Pose" : "End Pose";
      return;
    }
    if (isPressed) {
      mediaBtn.setAttribute("aria-pressed", "false");
      mediaBtn.textContent = "Animate";
      stopFrameAnimation(card, true);
    } else {
      mediaBtn.setAttribute("aria-pressed", "true");
      mediaBtn.textContent = "Stop";
      startFrameAnimation(card, true);
    }
    return;
  }

  const logBtn = event.target.closest("[data-log-exercise-id]");
  if (logBtn) {
    const id = logBtn.getAttribute("data-log-exercise-id");
    const item = loadedExercises.find(
      (ex) => String(ex.id || ex.name) === String(id)
    );
    if (item) {
      logBtn.disabled = true;
      const estimated = estimateCaloriesBurned(item.bodyPart);
      try {
        const result = await saveExerciseEntry(item, estimated, 15);
        if (result.added) {
          await renderDailySummary(summaryContainer);
          setStatusMessage(
            `Logged "${toTitleCase(item.name)}" (-${estimated} kcal, 15 min) to today's summary.`
          );
        }
      } catch (err) {
        showToast(err.message || "Failed to log exercise.", "warning");
      } finally {
        logBtn.disabled = false;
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
  updateSourceBadge();
  renderDailySummary(summaryContainer);
});

window.addEventListener("foodexer:auth-change", () => {
  renderDailySummary(summaryContainer);
});

window.addEventListener("foodexer:provider-change", () => {
  updateSourceBadge();
  if (bodyPartSelect?.value || searchInput?.value?.trim()) {
    loadExercises();
  }
});
