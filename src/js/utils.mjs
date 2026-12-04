// utils.mjs - Contains utility functions used by other modules.

// wrapper for querySelector...returns matching element
export function qs(selector, parent = document) {
    return parent.querySelector(selector);
}
// or a more concise version if you are into that sort of thing:
// export const qs = (selector, parent = document) => parent.querySelector(selector);

// retrieve data from localstorage
export function getLocalStorage(key) {
    const storedData = localStorage.getItem(key);
    if (!storedData) {
        console.warn("No data found in local storage");
        return null;
    }

    try {
        return JSON.parse(storedData);

    } catch (error) {
        // console.error(`Error parsing JSON for key: ${key}`, error);
        return null;
    }

}
// save data to local storage
export function setLocalStorage(key, data) {
    localStorage.setItem(key, JSON.stringify(data));
}
// set a listener for both touchend and click
export function setClick(selector, callback) {
    qs(selector).addEventListener("touchend", (event) => {
        event.preventDefault();
        callback();
    });
    qs(selector).addEventListener("click", callback);
}

export function getParams(param) {
    const queryString = window.location.search;
    const urlParams = new URLSearchParams(queryString);
    const product = urlParams.get(param);
    return product;
}

export function renderListWithTemplate(
    templateFn,
    parentElement,
    list,
    position = "afterbegin",
    clear = false
) {
    if (!parentElement) {
        return;
    }

    const htmlStrings = list.map(templateFn);

    if (clear) {
        parentElement.innerHTML = "";
    }
    parentElement.insertAdjacentHTML(position, htmlStrings.join(""));
}



// In-memory TTL cache for API responses (respects short-lived caching rules)
const responseCache = new Map();

export function getCachedResponse(key, ttlMs = 5 * 60 * 1000) {
    const memEntry = responseCache.get(key);
    if (memEntry && Date.now() - memEntry.timestamp < ttlMs) {
        return memEntry.data;
    }

    try {
        const raw = sessionStorage.getItem(`fx_cache_${key}`);
        if (!raw) {
            return null;
        }
        const parsed = JSON.parse(raw);
        if (parsed && Date.now() - parsed.timestamp < ttlMs) {
            responseCache.set(key, parsed);
            return parsed.data;
        }
        sessionStorage.removeItem(`fx_cache_${key}`);
    } catch {
        return null;
    }
    return null;
}

export function setCachedResponse(key, data) {
    const entry = { timestamp: Date.now(), data };
    responseCache.set(key, entry);
    try {
        sessionStorage.setItem(`fx_cache_${key}`, JSON.stringify(entry));
    } catch {
        // Ignore sessionStorage quota errors
    }
}

export function debounce(fn, delayMs = 350) {
    let timerId;
    return (...args) => {
        clearTimeout(timerId);
        timerId = setTimeout(() => fn(...args), delayMs);
    };
}

export let isLocalJson;
export function checkIsLocalJsonState() {
    const testBox = document.querySelector(".test-box");
    if (testBox && !import.meta.env.DEV) {
        testBox.style.display = "none";
    }

    let storedIsLocalJson = getLocalStorage("isLocalJson");

    // If the value exists, use it; otherwise, default to true
    if (storedIsLocalJson === null || storedIsLocalJson === undefined) {
        isLocalJson = true; // Default to true
        setLocalStorage("isLocalJson", isLocalJson);
    } else {
        isLocalJson = Boolean(storedIsLocalJson);
    }

    const localjsonStatus = document.querySelector("#localjson-status");
    if (localjsonStatus) {
        localjsonStatus.textContent = "isLocalJson: " + isLocalJson;
    }

    const checkLocalJson = document.querySelector("#localjson-check");
    if (checkLocalJson) {
        checkLocalJson.checked = isLocalJson;
        checkLocalJson.addEventListener("click", () => {
            isLocalJson = checkLocalJson.checked;
            setLocalStorage("isLocalJson", isLocalJson);
            if (localjsonStatus) {
                localjsonStatus.textContent = "isLocalJson: " + isLocalJson;
            }
            window.location.reload();
        });
    }
}

export function getIsLocalJsonFromStorage() {

    let storedIsLocalJson = localStorage.getItem("isLocalJson");

    // If it's not found in localStorage, default to true
    if (storedIsLocalJson === null) {
        storedIsLocalJson = true;  // Default to true
        localStorage.setItem("isLocalJson", storedIsLocalJson);
    }

    return storedIsLocalJson === "true"; // Return boolean value
}


export function renderWithTemplate(template, parentElement, clear, data, callback) {

    if (clear) {
        parentElement.innerHTML = "";
    }

    parentElement.insertAdjacentHTML("afterbegin", template);

    if (callback) {
        callback(data);
    }

}

// Escape HTML special characters before interpolating untrusted strings into templates
export function escapeHtml(value) {
    if (value === null || value === undefined) {
        return "";
    }
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

// Safely strip HTML tags without executing inline event handlers in a live DOM element
export function removeHtmlTags(inputString) {
    if (!inputString) {
        return "";
    }
    const doc = new DOMParser().parseFromString(String(inputString), "text/html");
    return doc.body.textContent || "";
}

export function loadCarouselSlider() {
    const slides = document.querySelectorAll(".my-food-card");
    if (!slides.length) {
        return;
    }
    let slideIndex = 0;

    function initializeSlider() {
        slides[slideIndex].classList.add("displaySlide");
        setInterval(nextSlide, 5000);
    }

    function showSlide(index) {
        // // debugger;
        console.log("slideIndex", index);
        console.log("slideLength: ", slides.length);

        if (index >= slides.length) {
            // Loop back to the first slide
            slideIndex = 0;
        } else if (index < 0) {
            // Go to the last slide
            slideIndex = slides.length - 1;
        } else {
            slideIndex = index; // Valid index within bounds
        }

        // First, hide the slides
        slides.forEach(slide => {
            slide.classList.remove("displaySlide");
        });

        // Add the displaySlide class to the active slide
        slides[slideIndex].classList.add("displaySlide");


    }

    console.log("Slides: ", slides);

    function prevSlide() {
        // Move to the previous slide
        slideIndex--;
        showSlide(slideIndex);
    }

    function nextSlide() {
        // Move to the next slide
        slideIndex++;
        showSlide(slideIndex);
    }

    const prevBtn = qs("#prev");
    const nextBtn = qs("#next");

    if (prevBtn) {
        prevBtn.addEventListener("click", () => {
            // Show previous slide, when clicked
            prevSlide();
        });
    }

    if (nextBtn) {
        nextBtn.addEventListener("click", () => {
            // Show the next slide, when clicked
            nextSlide();
        });
    }

    initializeSlider();

}
// AI helped with this
export function toTitleCase(str) {
    return str
        .split(/(?=[A-Z])|\s/)  // Split at spaces or capital letters
        .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())  // Capitalize each word
        .join(" ");  // Join the words back together
}
