// settings.mjs - Centralized Theme Manager, API Provider preference, and Accessible Settings Drawer.

import { showToast } from "./toast.mjs";
import { getCurrentUser, logoutAccount } from "./auth.mjs";

const THEME_KEY = "foodexer_theme";
const PROVIDER_KEY = "foodexer_api_provider";

let drawerEl = null;
let backdropEl = null;
let lastTriggerEl = null;

export function getTheme() {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark") {
      return stored;
    }
    if (window.matchMedia?.("(prefers-color-scheme: light)").matches) {
      return "light";
    }
  } catch {
    // Ignore storage access errors
  }
  return "dark";
}

export function applyTheme(theme) {
  const normalized = theme === "light" ? "light" : "dark";
  const root = document.documentElement;
  root.setAttribute("data-theme", normalized);
  root.style.colorScheme = normalized;
  root.style.backgroundColor = normalized === "light" ? "#f8fafc" : "#111113";
  return normalized;
}

export function setTheme(theme) {
  const normalized = applyTheme(theme);
  try {
    localStorage.setItem(THEME_KEY, normalized);
  } catch {
    // Ignore storage quota errors
  }
  syncDrawerInputs();
  return normalized;
}

export function getApiProvider() {
  try {
    const stored = localStorage.getItem(PROVIDER_KEY);
    return stored === "rapidapi" ? "rapidapi" : "neon";
  } catch {
    return "neon";
  }
}

export function setApiProvider(provider) {
  const normalized = provider === "rapidapi" ? "rapidapi" : "neon";
  try {
    localStorage.setItem(PROVIDER_KEY, normalized);
  } catch {
    // Ignore storage quota errors
  }
  syncDrawerInputs();
  window.dispatchEvent(
    new CustomEvent("foodexer:provider-change", { detail: { provider: normalized } })
  );
  return normalized;
}

function syncDrawerInputs() {
  if (!drawerEl) {
    return;
  }
  const currentTheme = getTheme();
  const currentProvider = getApiProvider();

  drawerEl.querySelectorAll('input[name="fx-theme"]').forEach((input) => {
    input.checked = input.value === currentTheme;
  });
  drawerEl.querySelectorAll('input[name="fx-provider"]').forEach((input) => {
    input.checked = input.value === currentProvider;
  });

  renderDrawerAccountSection();
}

function renderDrawerAccountSection() {
  const container = drawerEl?.querySelector("#settings-account-section");
  if (!container) {
    return;
  }
  const user = getCurrentUser();
  container.textContent = "";

  const card = document.createElement("div");
  card.className = "settings-account-card";

  if (user) {
    const info = document.createElement("p");
    info.className = "settings-account-info";
    info.textContent = `Signed in as ${user.name} (${user.email})`;

    const signOutBtn = document.createElement("button");
    signOutBtn.type = "button";
    signOutBtn.className = "settings-account-btn";
    signOutBtn.textContent = "Sign Out";
    signOutBtn.addEventListener("click", async () => {
      signOutBtn.disabled = true;
      await logoutAccount();
      showToast("Signed out.", "info", 2500);
    });

    card.appendChild(info);
    card.appendChild(signOutBtn);
  } else {
    const info = document.createElement("p");
    info.className = "settings-account-info";
    info.textContent = "Guest Mode";

    const sub = document.createElement("p");
    sub.className = "settings-account-sub";
    sub.textContent = "Logs are stored locally in this browser.";

    const link = document.createElement("a");
    link.href = "/index.html#login";
    link.className = "settings-account-btn";
    link.textContent = "Sign In / Create Account";

    card.appendChild(info);
    card.appendChild(sub);
    card.appendChild(link);
  }

  container.appendChild(card);
}

function openDrawer(triggerEl) {
  if (!drawerEl || !backdropEl) {
    return;
  }
  lastTriggerEl = triggerEl || document.activeElement;
  syncDrawerInputs();
  backdropEl.hidden = false;
  drawerEl.hidden = false;
  requestAnimationFrame(() => {
    backdropEl.classList.add("open");
    drawerEl.classList.add("open");
  });
  document.body.classList.add("drawer-open");
  drawerEl.querySelector("#closeSettingsBtn")?.focus();
}

function closeDrawer() {
  if (!drawerEl || !backdropEl) {
    return;
  }
  backdropEl.classList.remove("open");
  drawerEl.classList.remove("open");
  document.body.classList.remove("drawer-open");
  backdropEl.hidden = true;
  drawerEl.hidden = true;
  lastTriggerEl?.focus();
}

function buildSettingsDrawer() {
  if (document.getElementById("settingsDrawer")) {
    drawerEl = document.getElementById("settingsDrawer");
    backdropEl = document.getElementById("settingsBackdrop");
    return;
  }

  backdropEl = document.createElement("div");
  backdropEl.id = "settingsBackdrop";
  backdropEl.className = "settings-backdrop";
  backdropEl.hidden = true;

  drawerEl = document.createElement("aside");
  drawerEl.id = "settingsDrawer";
  drawerEl.className = "settings-drawer";
  drawerEl.setAttribute("role", "dialog");
  drawerEl.setAttribute("aria-modal", "true");
  drawerEl.setAttribute("aria-labelledby", "settingsTitle");
  drawerEl.hidden = true;

  drawerEl.innerHTML = `
    <div class="settings-header">
      <h2 id="settingsTitle">Settings</h2>
      <button type="button" id="closeSettingsBtn" class="settings-close-btn" aria-label="Close settings">&times;</button>
    </div>
    <div class="settings-body">
      <fieldset class="settings-group">
        <legend>Account</legend>
        <div id="settings-account-section"></div>
      </fieldset>

      <fieldset class="settings-group">
        <legend>Appearance</legend>
        <label class="settings-option">
          <input type="radio" name="fx-theme" value="dark">
          <span>
            <strong>Dark Mode</strong>
            <small>High-contrast dark surface (default)</small>
          </span>
        </label>
        <label class="settings-option">
          <input type="radio" name="fx-theme" value="light">
          <span>
            <strong>Light Mode</strong>
            <small>Bright daylight workspace</small>
          </span>
        </label>
      </fieldset>

      <fieldset class="settings-group">
        <legend>API Data Source</legend>
        <label class="settings-option">
          <input type="radio" name="fx-provider" value="neon">
          <span>
            <strong>Self-Hosted Neon DB (Default)</strong>
            <small>Zero-cost Neon PostgreSQL + open-source fallbacks</small>
          </span>
        </label>
        <label class="settings-option">
          <input type="radio" name="fx-provider" value="rapidapi">
          <span>
            <strong>RapidAPI Live (Optional)</strong>
            <small>Server-side RapidAPI with automatic Neon fallback</small>
          </span>
        </label>
      </fieldset>
    </div>
  `;

  document.body.appendChild(backdropEl);
  document.body.appendChild(drawerEl);

  drawerEl
    .querySelector("#closeSettingsBtn")
    ?.addEventListener("click", closeDrawer);
  backdropEl.addEventListener("click", closeDrawer);

  drawerEl.addEventListener("change", (event) => {
    const target = event.target;
    if (!target) {
      return;
    }
    if (target.name === "fx-theme") {
      const nextTheme = setTheme(target.value);
      showToast(
        `Appearance switched to ${nextTheme === "light" ? "Light" : "Dark"} Mode.`,
        "info",
        2500
      );
    } else if (target.name === "fx-provider") {
      const nextProvider = setApiProvider(target.value);
      showToast(
        nextProvider === "rapidapi"
          ? "API Data Source set to RapidAPI Live (with Neon fallback)."
          : "API Data Source set to Self-Hosted Neon DB.",
        "info",
        3000
      );
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && drawerEl && !drawerEl.hidden) {
      closeDrawer();
    }
  });
}

export function initSettingsDrawer() {
  applyTheme(getTheme());
  requestAnimationFrame(() => {
    document.documentElement.classList.add("theme-ready");
  });
  buildSettingsDrawer();

  const settingsButtons = document.querySelectorAll("[data-open-settings]");
  settingsButtons.forEach((btn) => {
    btn.addEventListener("click", () => openDrawer(btn));
  });
  window.addEventListener("foodexer:auth-change", renderDrawerAccountSection);
}
