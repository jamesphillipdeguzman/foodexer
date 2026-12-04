// foodList.js - Debounced food search (300ms), AbortController cancellation, daily logging, and accessible recipe modal.

import {
  fetchFoodData,
  fetchFoodAPI,
  fetchRecipeData,
  fetchRecipeAPI,
} from "./food.mjs";
import FoodList from "./foodTemplate.mjs";
import { saveFoodEntry } from "./dailyLog.mjs";
import { renderDailySummary } from "./dailySummaryUI.mjs";
import { getApiProvider } from "./settings.mjs";
import { showToast } from "./toast.mjs";
import {
  debounce,
  getSafeImageUrl,
  qs,
  removeHtmlTags,
  getIsLocalJsonFromStorage,
} from "./utils.mjs";

const FALLBACK_FOOD_IMG = "/assets/images/food-fallback.svg";

const modal = qs("#recipeModal");
const closeModalBtn = qs("#closeModal");
const foodContainer = document.getElementById("food-container");
const foodPrompt = qs("#foodPrompt");
const fetchFoodBtn = qs("#fetchFood");
const searchInput = qs("#foodSearchInput");
const summaryContainer = qs("#daily-summary");
const sourceBadge = qs("#foodSourceBadge");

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
const foodList = new FoodList("food", null, foodContainer);

let listController = null;
let recipeController = null;
let activeSearchId = 0;
let lastQuery = "";
let loadedFoodItems = [];
let lastFocusedEl = null;

function setLabeledText(element, label, value) {
  if (!element) {
    return;
  }
  element.textContent = "";
  const strong = document.createElement("strong");
  strong.textContent = label;
  element.appendChild(strong);
  element.appendChild(document.createTextNode(` ${value ?? "N/A"}`));
}

function setStatusMessage(message, isError = false, onRetry = null) {
  if (!foodPrompt) {
    return;
  }
  foodPrompt.textContent = message;
  foodPrompt.classList.toggle("is-error", isError);

  if (isError && typeof onRetry === "function") {
    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "retry-button";
    retryBtn.textContent = "Retry";
    retryBtn.addEventListener("click", onRetry);
    foodPrompt.appendChild(document.createTextNode(" "));
    foodPrompt.appendChild(retryBtn);
  }
}

function showLoadingSkeletons(count = 6) {
  if (!foodContainer) {
    return;
  }
  foodContainer.innerHTML = Array.from({ length: count })
    .map(
      () =>
        '<li class="food-items skeleton-card" aria-hidden="true"><div class="skeleton-img"></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></li>'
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
foodContainer?.addEventListener(
  "error",
  (event) => {
    const img = event.target;
    if (img && img.tagName === "IMG" && !img.dataset.fallbackApplied) {
      img.dataset.fallbackApplied = "1";
      img.src = FALLBACK_FOOD_IMG;
    }
  },
  true
);

async function loadFoodList(query = "") {
  lastQuery = query;
  const searchId = ++activeSearchId;

  if (listController) {
    listController.abort();
  }
  listController = new AbortController();

  if (fetchFoodBtn) {
    fetchFoodBtn.disabled = true;
  }
  setStatusMessage("Loading healthy food options...");
  showLoadingSkeletons();

  try {
    let items;
    if (isLocalJson) {
      const localData = await fetchFoodData(listController.signal);
      const allItems = Array.isArray(localData)
        ? localData
        : localData?.items || localData?.results || localData?.data || [];
      const q = query.trim().toLowerCase();
      items = q
        ? allItems.filter((item) =>
            String(item.title || "")
              .toLowerCase()
              .includes(q)
          )
        : allItems;
    } else {
      const apiData = await fetchFoodAPI(query, listController.signal);
      items = Array.isArray(apiData)
        ? apiData
        : apiData?.items || apiData?.results || apiData?.data || [];
      updateSourceBadge(apiData?.actualSource || apiData?.source);
      if (apiData?.fallbackReason) {
        showToast(apiData.fallbackReason, "warning");
      }
    }

    if (searchId !== activeSearchId) {
      return;
    }

    loadedFoodItems = items;
    const renderedCount = foodList.renderList(items);
    setStatusMessage(
      renderedCount > 0
        ? `Showing ${renderedCount} ${renderedCount === 1 ? "item" : "items"}.`
        : "No matching food items found."
    );
  } catch (error) {
    if (error.name === "AbortError" || searchId !== activeSearchId) {
      return;
    }
    loadedFoodItems = [];
    foodContainer.innerHTML = "";
    setStatusMessage(
      error.message || "Unable to load food data.",
      true,
      () => loadFoodList(lastQuery)
    );
  } finally {
    if (searchId === activeSearchId && fetchFoodBtn) {
      fetchFoodBtn.disabled = false;
    }
  }
}

async function openRecipeDetails(foodId) {
  if (recipeController) {
    recipeController.abort();
  }
  recipeController = new AbortController();

  setStatusMessage("Loading recipe details...");

  try {
    const recipe = isLocalJson
      ? await fetchRecipeData(foodId, recipeController.signal)
      : await fetchRecipeAPI(foodId, recipeController.signal);

    if (!recipe) {
      setStatusMessage("Recipe details were not found.", true);
      return;
    }

    const titleEl = qs("#recipeTitle");
    if (titleEl) {
      titleEl.textContent = "";
      const heading = document.createElement("h2");
      heading.textContent = recipe.title || "Recipe Details";
      titleEl.appendChild(heading);
    }

    const recipeImg = qs("#recipeImage");
    if (recipeImg) {
      recipeImg.referrerPolicy = "no-referrer";
      recipeImg.src = getSafeImageUrl(recipe.image, FALLBACK_FOOD_IMG);
      recipeImg.alt = recipe.title || "Recipe image";
      recipeImg.onerror = () => {
        recipeImg.onerror = null;
        recipeImg.src = FALLBACK_FOOD_IMG;
      };
    }

    setLabeledText(qs("#healthScore"), "Health Score:", recipe.healthScore);
    setLabeledText(
      qs("#pricePerServing"),
      "Price per Serving:",
      recipe.pricePerServing
    );
    setLabeledText(
      qs("#readyInMinutes"),
      "Ready in Minutes:",
      recipe.readyInMinutes
    );
    setLabeledText(qs("#servings"), "Servings:", recipe.servings);

    const summaryEl = qs("#recipeSummary");
    if (summaryEl) {
      setLabeledText(summaryEl, "Summary:", removeHtmlTags(recipe.summary));
    }

    const ingredientList = qs("#ingredientList");
    if (ingredientList) {
      ingredientList.textContent = "";
      const ingredients = Array.isArray(recipe.extendedIngredients)
        ? recipe.extendedIngredients
        : [];
      ingredients.forEach((ingredient) => {
        const listItem = document.createElement("li");
        listItem.textContent = ingredient.original || "";
        ingredientList.appendChild(listItem);
      });
    }

    const instructionList = qs("#recipeInstruction");
    if (instructionList) {
      instructionList.textContent = "";
      let instructionsArray = [];
      if (typeof recipe.instructions === "string") {
        instructionsArray = recipe.instructions
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);
      } else if (Array.isArray(recipe.instructions)) {
        instructionsArray = recipe.instructions;
      }

      instructionsArray.forEach((instruction) => {
        const listItem = document.createElement("li");
        listItem.textContent = removeHtmlTags(instruction);
        instructionList.appendChild(listItem);
      });
    }

    setStatusMessage("");
    openModal();
  } catch (error) {
    if (error.name === "AbortError") {
      return;
    }
    setStatusMessage(
      error.message || "Failed to load recipe details.",
      true,
      () => openRecipeDetails(foodId)
    );
  }
}

foodContainer?.addEventListener("click", async (event) => {
  const logBtn = event.target.closest("[data-log-food-id]");
  if (logBtn) {
    const id = logBtn.getAttribute("data-log-food-id");
    const item = loadedFoodItems.find((f) => String(f.id) === String(id));
    if (item) {
      logBtn.disabled = true;
      try {
        const result = await saveFoodEntry(item);
        if (result.added) {
          await renderDailySummary(summaryContainer);
          setStatusMessage(`Logged "${item.title}" to today's summary.`);
        }
      } catch (err) {
        showToast(err.message || "Failed to log food.", "warning");
      } finally {
        logBtn.disabled = false;
      }
    }
    return;
  }

  const trigger = event.target.closest("[data-food-id]");
  if (!trigger) {
    return;
  }
  const foodId = trigger.getAttribute("data-food-id");
  if (foodId) {
    lastFocusedEl = trigger;
    openRecipeDetails(foodId);
  }
});

fetchFoodBtn?.addEventListener("click", () => {
  loadFoodList(searchInput?.value || "");
});

if (searchInput) {
  const debouncedSearch = debounce((value) => {
    loadFoodList(value);
  }, 300);

  searchInput.addEventListener("input", (event) => {
    debouncedSearch(event.target.value);
  });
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
  if (loadedFoodItems.length > 0) {
    loadFoodList(searchInput?.value || "");
  }
});
