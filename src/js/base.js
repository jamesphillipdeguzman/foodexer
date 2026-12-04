import { initSettingsDrawer } from "./settings.mjs";
import { initHeaderAuth } from "./auth.mjs";

document.addEventListener("DOMContentLoaded", () => {
  initSettingsDrawer();
  initHeaderAuth();
  function hamburgerMenuToggle() {
    const hamburgerBtn = document.querySelector("#menu");
    const navigationList = document.querySelector(".navlinks ul");

    if (hamburgerBtn && navigationList) {
      hamburgerBtn.setAttribute("aria-expanded", "false");
      hamburgerBtn.addEventListener("click", () => {
        const isOpen = hamburgerBtn.classList.toggle("open");
        navigationList.classList.toggle("open", isOpen);
        hamburgerBtn.setAttribute("aria-expanded", String(isOpen));
      });

      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && navigationList.classList.contains("open")) {
          hamburgerBtn.classList.remove("open");
          navigationList.classList.remove("open");
          hamburgerBtn.setAttribute("aria-expanded", "false");
          hamburgerBtn.focus();
        }
      });
    }
  }

  function setCurrentYear() {
    // debugger;
    // Get the year
    const todaysDate = new Date();
    // Set the current year for all elements with class 'currentyear'
    const yearElements = document.querySelectorAll(".currentyear");
    yearElements.forEach((element) => {
      element.textContent = todaysDate.getFullYear(); // simplified approach
    });
  }

  function setLastModifiedDate() {
    // Get the last modified date of the document as a string
    const lastModifiedString = document.lastModified;

    // Convert it into a Date object
    const lastModifiedDate = new Date(lastModifiedString);

    // Define date and time formats
    const dateFormat = { year: "numeric", month: "short", day: "numeric" };
    const formattedDate = lastModifiedDate.toLocaleDateString("en-US", dateFormat);
    const formattedTime = lastModifiedDate.toLocaleTimeString("en-US");

    // Combine formatted date and time
    const formattedDateTime = `${formattedDate} ${formattedTime}`;

    // Select elements where the last modified date will be displayed
    const lastModified = document.querySelector("#lastModified");

    if (lastModified) {
      lastModified.textContent = "";
      const span = document.createElement("span");
      span.className = "highlight2";
      span.textContent = formattedDateTime;
      lastModified.appendChild(span);
    }

    // If there's another place (e.g., #timestamp) to display the date
    const timestamp = document.querySelector("#timestamp");
    if (timestamp) {
      timestamp.textContent = "";
      const span = document.createElement("span");
      span.className = "highlight2";
      span.textContent = formattedDateTime;
      timestamp.appendChild(span);
    }
  }

  // Function to store the current local date, time, and username based on User Agent
  function storeAccessInfo() {
    const currentDateTime = new Date().toLocaleString(); // Get current local date and time
    const userId = getUserId() || "Guest"; // Retrieve user ID or default to 'Guest'

    // Retrieve existing access times from local storage
    const accessTimes = JSON.parse(localStorage.getItem("accessTimes")) || [];

    // Add the current date, time, user ID to the array
    accessTimes.push({ dateTime: currentDateTime, userId: userId });

    // Store the updated array back in local storage
    localStorage.setItem("accessTimes", JSON.stringify(accessTimes));
  }

  // Function to retrieve user ID from cookies or query parameters
  function getUserId() {
    // Check for user ID in cookies
    const cookieMatch = document.cookie.match(/userId=([^;]+)/);
    if (cookieMatch) {
      return cookieMatch[1]; // Return user ID from cookie
    }

    // Check for user ID in the query string
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get("userId"); // Return user ID from query string, if it exists
  }

  function logLastAccess() {
    return JSON.parse(localStorage.getItem("accessTimes")) || [];
  }

  hamburgerMenuToggle();
  setCurrentYear();
  setLastModifiedDate();

  storeAccessInfo();
  logLastAccess();
});
