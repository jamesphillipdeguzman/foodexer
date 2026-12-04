// foodList.js - Debounced food search, AbortController cancellation, loading/error/retry states, and accessible recipe modal.

import {
  fetchFoodData,
  fetchFoodAPI,
  fetchRecipeData,
  fetchRecipeAPI,
} from "./food.mjs";
import FoodList from "./foodTemplate.mjs";
import {
  debounce,
  qs,
  removeHtmlTags,
  getIsLocalJsonFromStorage,
} from "./utils.mjs";
import { checkSignup } from "./app.mjs";

const modal = qs("#recipeModal");
const closeModalBtn = qs("#closeModal");
const foodContainer = qs("#food-container");
const foodPrompt = qs("#foodPrompt");
const fetchFoodBtn = qs("#fetchFood");
const searchInput = qs("#foodSearchInput");

const isLocalJson = getIsLocalJsonFromStorage();
const foodList = new FoodList("food", null, foodContainer);

let listController = null;
let recipeController = null;
let activeSearchId = 0;
let lastQuery = "";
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
        '<li class="food-items skeleton-card" aria-hidden="true"><div class="skeleton-img"></div><div class="skeleton-line"></div></li>'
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
      const allItems = Array.isArray(localData?.results)
        ? localData.results
        : Array.isArray(localData)
          ? localData
          : [];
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
      items = Array.isArray(apiData?.results) ? apiData.results : apiData;
    }

    if (searchId !== activeSearchId) {
      return;
    }

    foodList.renderList(items);
    const count = Array.isArray(items) ? items.length : 0;
    setStatusMessage(
      count > 0
        ? `Showing ${count} ${count === 1 ? "item" : "items"}.`
        : "No matching food items found."
    );
  } catch (error) {
    if (error.name === "AbortError" || searchId !== activeSearchId) {
      return;
    }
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
      recipeImg.src = recipe.image || "";
      recipeImg.alt = recipe.title || "Recipe image";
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

foodContainer?.addEventListener("click", (event) => {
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
  }, 350);

  searchInput.addEventListener("input", (event) => {
    debouncedSearch(event.target.value);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  checkSignup();
});
