// utils.mjs - Contains utility functions used by other modules.

export function qs(selector, parent = document) {
    return parent.querySelector(selector);
}

export function getLocalStorage(key) {
    const storedData = localStorage.getItem(key);
    if (!storedData) return null;
    try { return JSON.parse(storedData); } catch { return null; }
}

export function setLocalStorage(key, data) {
    localStorage.setItem(key, JSON.stringify(data));
}

export function setClick(selector, callback) {
    qs(selector).addEventListener("touchend", (event) => {
        event.preventDefault();
        callback();
    });
    qs(selector).addEventListener("click", callback);
}

export function getParams(param) {
    return new URLSearchParams(window.location.search).get(param);
}

export function renderListWithTemplate(templateFn, parentElement, list, position = "afterbegin", clear = false) {
    if (!parentElement) return;
    const htmlStrings = list.map(templateFn).filter(Boolean);
    if (clear) parentElement.innerHTML = "";
    parentElement.insertAdjacentHTML(position, htmlStrings.join(""));
}

// Versioned cache namespace invalidates all older malformed sessionStorage entries.
const CACHE_PREFIX = "foodexer_v2_";
const responseCache = new Map();

export function getCachedResponse(key, ttlMs = 5 * 60 * 1000) {
    const memEntry = responseCache.get(key);
    if (memEntry && Date.now() - memEntry.timestamp < ttlMs) return memEntry.data;

    try {
        const raw = sessionStorage.getItem(`${CACHE_PREFIX}${key}`);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed && Date.now() - parsed.timestamp < ttlMs) {
            responseCache.set(key, parsed);
            return parsed.data;
        }
        sessionStorage.removeItem(`${CACHE_PREFIX}${key}`);
    } catch {
        return null;
    }
    return null;
}

export function setCachedResponse(key, data) {
    // Never persist errors, empty arrays, or empty API result envelopes.
    if (!data || data.error || (Array.isArray(data) && data.length === 0) ||
        (Array.isArray(data.results) && data.results.length === 0)) {
        return false;
    }
    const entry = { timestamp: Date.now(), data };
    responseCache.set(key, entry);
    try {
        sessionStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(entry));
    } catch {
        // Ignore sessionStorage quota errors.
    }
    return true;
}

export function debounce(fn, delayMs = 300) {
    let timerId;
    return (...args) => {
        clearTimeout(timerId);
        timerId = setTimeout(() => fn(...args), delayMs);
    };
}

export let isLocalJson = false;
export function checkIsLocalJsonState() {
    const testBox = document.querySelector(".test-box");
    if (!import.meta.env.DEV) {
        isLocalJson = false;
        testBox?.remove();
        return;
    }

    const storedIsLocalJson = getLocalStorage("isLocalJson");
    if (storedIsLocalJson === null || storedIsLocalJson === undefined) {
        isLocalJson = false;
        setLocalStorage("isLocalJson", isLocalJson);
    } else {
        isLocalJson = Boolean(storedIsLocalJson);
    }

    const localjsonStatus = document.querySelector("#localjson-status");
    if (localjsonStatus) localjsonStatus.textContent = "isLocalJson: " + isLocalJson;

    const checkLocalJson = document.querySelector("#localjson-check");
    if (checkLocalJson) {
        checkLocalJson.checked = isLocalJson;
        checkLocalJson.addEventListener("click", () => {
            isLocalJson = checkLocalJson.checked;
            setLocalStorage("isLocalJson", isLocalJson);
            if (localjsonStatus) localjsonStatus.textContent = "isLocalJson: " + isLocalJson;
            window.location.reload();
        });
    }
}

export function getIsLocalJsonFromStorage() {
    if (!import.meta.env.DEV) return false;
    return localStorage.getItem("isLocalJson") === "true";
}

export function renderWithTemplate(template, parentElement, clear, data, callback) {
    if (clear) parentElement.innerHTML = "";
    parentElement.insertAdjacentHTML("afterbegin", template);
    if (callback) callback(data);
}

export function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

export function removeHtmlTags(inputString) {
    if (!inputString) return "";
    const doc = new DOMParser().parseFromString(String(inputString), "text/html");
    return doc.body.textContent || "";
}

export function loadCarouselSlider() {
    const slides = document.querySelectorAll(".my-food-card");
    if (!slides.length) return;
    let slideIndex = 0;
    function showSlide(index) {
        if (index >= slides.length) slideIndex = 0;
        else if (index < 0) slideIndex = slides.length - 1;
        else slideIndex = index;
        slides.forEach((slide) => slide.classList.remove("displaySlide"));
        slides[slideIndex].classList.add("displaySlide");
    }
    function nextSlide() { slideIndex++; showSlide(slideIndex); }
    const prevBtn = qs("#prev");
    const nextBtn = qs("#next");
    prevBtn?.addEventListener("click", () => { slideIndex--; showSlide(slideIndex); });
    nextBtn?.addEventListener("click", nextSlide);
    slides[slideIndex].classList.add("displaySlide");
    setInterval(nextSlide, 5000);
}

export function toTitleCase(str) {
    return String(str || "").split(/(?=[A-Z])|\s/)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join(" ");
}
