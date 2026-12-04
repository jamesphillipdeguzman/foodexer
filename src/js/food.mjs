// food.mjs
// Contains both local JSON and External APIs
// Local JSON: 1) fetchFoodData 2) fetchRecipeData
// External APIs 1) fetchFoodAPI 2) fetchRecipeAPI

import { fetchedData, handleCardClick } from "./app.mjs";
import { getLocalStorage, setLocalStorage } from "./utils.mjs";

// Global timeout Id that can be cleared each time
let timeoutId;
// This function grabs the the food local json data asynchronously
const myActivity = document.querySelector("pre");
export async function fetchFoodData() {
  // debugger;
  if (myActivity) {

    myActivity.innerHTML = "";

    timeoutId = setTimeout(() => {
      myActivity.innerHTML = `Loading food json...`;
    }, 500);

  }


  try {

    // Local json for food
    let url = "/json/food.json";
    // Convert promise to a response object
    const response = await fetch(url);

    // Check if response returned between 200-299, otherwise, throw error of "Data not found"
    if (response.ok) {
      const data = await response.json();
      const foodData = data;
      // Display it in the console
      // alert(foodData);
      // debugger;
      console.log("FoodData: ", foodData);
      // Only run this if food key was not found in localstorage
      if (!getLocalStorage("foodLocal") || getLocalStorage("foodLocal").length === 0) {
        setLocalStorage("foodLocal", foodData);

      }

      clearTimeout(timeoutId);
      if (myActivity) {
        myActivity.innerHTML = "";
        // Display results on the HTML page
        myActivity.innerHTML = JSON.stringify(foodData, null, 2);
      }

      // Determine if local data or API was fetched
      // fetchedData.textContent = "You fetched a local JSON data";
    } else {
      console.log("Data not found");
    }
    // Catch other errors here...
  } catch (error) {
    console.log(`Error: ${error.message}`);
  }

}

// List of Third-Party APIs from https://rapidapi.com/

// Async function to fetch JSON and display the food content
export async function fetchFoodAPI() {
  if (myActivity) {
    myActivity.textContent = "";

    timeoutId = setTimeout(() => {
      myActivity.textContent = "Loading food API...";
    }, 500);
  }

  try {
    const response = await fetch("/api/food/search");
    if (!response.ok) {
      throw new Error(`Food API error (${response.status})`);
    }
    const foodResult = await response.json();

    if (!getLocalStorage("foodAPI") || getLocalStorage("foodAPI").length === 0) {
      setLocalStorage("foodAPI", foodResult);
    }

    clearTimeout(timeoutId);
    if (myActivity) {
      myActivity.textContent = JSON.stringify(foodResult, null, 2);
    }
    return foodResult;
  } catch (error) {
    clearTimeout(timeoutId);
    if (myActivity) {
      myActivity.textContent = `Error: ${error.message}`;
    }
    return null;
  }
}


// This function grabs the the food local json data asynchronously

export async function fetchRecipeData(foodId) {
  if (myActivity) {
    myActivity.textContent = "";

    timeoutId = setTimeout(() => {
      myActivity.textContent = "Loading recipe json...";
    }, 500);
  }


  try {

    // Local json for food
    let url = "/json/recipe.json";
    // Convert promise to a response object
    const response = await fetch(url);

    // Check if response returned between 200-299, otherwise, throw error of "Data not found"
    if (response.ok) {
      const data = await response.json();
      const recipeData = data;
      // Display it in the console
      // alert(recipeData);
      // debugger;
      console.log("RecipeData: ", recipeData);
      // Find the recipe with a matching id
      const matchingRecipe = recipeData.find(recipe => parseInt(foodId) === recipe.id);

      // If matching recipe is found, save it to localStorage
      if (matchingRecipe && (!getLocalStorage("recipeLocal") || getLocalStorage("recipeLocal").length === 0)) {
        setLocalStorage("recipeLocal", matchingRecipe);
      } else {
        setLocalStorage("recipeLocal", matchingRecipe);
      }

      clearTimeout(timeoutId);
      if (myActivity) {
        myActivity.innerHTML = "";
        // Display results on the HTML page
        myActivity.innerHTML = JSON.stringify(recipeData, null, 2);
      }

      // Determine if local data or API was fetched
      // fetchedData.textContent = "You fetched a local json data";
    } else {
      console.log("Data not found");
    }
    // Catch other errors here...
  } catch (error) {
    console.log(`Error: ${error.message}`);
  }

}


// Async function to fetch JSON and display the recipe information
export async function fetchRecipeAPI(foodId) {
  if (myActivity) {
    myActivity.textContent = "";
    timeoutId = setTimeout(() => {
      myActivity.textContent = "Loading food recipe API...";
    }, 500);
  }

  try {
    const response = await fetch(
      `/api/food/recipe?id=${encodeURIComponent(foodId)}`
    );
    if (!response.ok) {
      throw new Error(`Recipe API error (${response.status})`);
    }
    const recipeResult = await response.json();

    setLocalStorage("recipeAPI", recipeResult);

    clearTimeout(timeoutId);
    if (myActivity) {
      myActivity.textContent = JSON.stringify(recipeResult, null, 2);
    }
    return recipeResult;
  } catch (error) {
    clearTimeout(timeoutId);
    if (myActivity) {
      myActivity.textContent = `Error: ${error.message}`;
    }
    return null;
  }
}