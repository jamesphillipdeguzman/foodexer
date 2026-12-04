// exercise.mjs
// Contains both local JSON and External APIs
// Local JSON: 1) fetchExerciseData
// External API: 1) fetchExerciseAPI

import { activity, myActivity } from "./app.mjs";
import { escapeHtml, getLocalStorage, setLocalStorage } from "./utils.mjs";

// Global timeout Id that can be cleared each time
let timeoutId;

// Utility function to handle loading state
function showLoadingMessage(message) {
    timeoutId = setTimeout(() => {
        if (myActivity) {
            myActivity.textContent = `Loading ${message}...`;
        }
    }, 500);
}

// Utility function to clear the loading message
function clearLoadingMessage() {
    clearTimeout(timeoutId);
    if (myActivity) {
        myActivity.textContent = "";
    }
}

export async function fetchExerciseData() {
    const activityEl = document.getElementById("myActivity") || myActivity;
    const statusEl = document.getElementById("fetchedData");

    if (activityEl) {
        activityEl.textContent = "";
    }

    showLoadingMessage(activity);

    try {
        const url = "/json/exercise.json";
        const response = await fetch(url);

        if (response.ok) {
            const exerciseData = await response.json();
            console.log("Exercise Data: ", exerciseData);

            // Store exercise data in localStorage if not already stored
            if (!getLocalStorage("exerLocal") || getLocalStorage("exerLocal").length === 0) {
                setLocalStorage("exerLocal", exerciseData);
            }

            clearLoadingMessage(); // Clear loading message after successful data retrieval

            // Check if we received the correct structure of exercise data
            if (Array.isArray(exerciseData) && exerciseData.length > 0) {
                const exerciseList = exerciseData.map(exercise => {
                    const secondaryMuscles = Array.isArray(exercise.secondaryMuscles)
                        ? escapeHtml(exercise.secondaryMuscles.join(", "))
                        : "";

                    const instructionsList = Array.isArray(exercise.instructions)
                        ? exercise.instructions
                              .map((instruction) => `<li>${escapeHtml(instruction)}</li>`)
                              .join("")
                        : "";

                    return `
                        <div class="exercise-card">
                            <h3>${escapeHtml(exercise.name)}</h3>
                            <img src="${escapeHtml(exercise.gifUrl)}" alt="${escapeHtml(exercise.name)}" loading="lazy" />
                            <p><strong>Body Part:</strong> ${escapeHtml(exercise.bodyPart)}</p>
                            <p><strong>Equipment:</strong> ${escapeHtml(exercise.equipment)}</p>
                            <p><strong>Target Muscles:</strong> ${escapeHtml(exercise.target)}</p>
                            <p><strong>Secondary Muscles:</strong> ${secondaryMuscles}</p>
                            <ul><strong>Instructions:</strong>${instructionsList}</ul>
                        </div>
                    `;
                }).join("");

                if (activityEl) {
                    activityEl.innerHTML = exerciseList;
                }
            } else if (statusEl) {
                statusEl.textContent = "Exercise data format is invalid.";
            }
        }
    } catch {
        clearLoadingMessage();
    }
}



// Async function to fetch JSON and display the exercise content from the backend proxy
export async function fetchExerciseAPI(bodyPart) {
    if (myActivity) {
        myActivity.textContent = "";
    }

    showLoadingMessage(activity);

    try {
        const response = await fetch(
            `/api/exercise/bodypart?bodyPart=${encodeURIComponent(bodyPart)}`
        );
        if (!response.ok) {
            throw new Error(`Exercise API error (${response.status})`);
        }
        const result = await response.json();
        setLocalStorage("exerAPI", result);

        clearLoadingMessage();
        if (myActivity) {
            myActivity.textContent = JSON.stringify(result, null, 2);
        }
        return result;
    } catch (error) {
        clearLoadingMessage();
        if (myActivity) {
            myActivity.textContent = `Error: ${error.message}`;
        }
        return null;
    }
}

