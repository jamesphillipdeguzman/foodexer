import {
  checkIsLocalJsonState,
  qs,
  getLocalStorage,
  setLocalStorage,
} from "./utils.mjs";
import { renderDailySummary } from "./dailySummaryUI.mjs";
import { showToast } from "./toast.mjs";

export const currentUrl = new URL(window.location.href);

export function checkSignup() {
  const signup = getLocalStorage("signup");
  const isGuest = localStorage.getItem("foodexer_guest") === "true";
  const userEl = qs("#user");
  const welcomeMessage = qs("#welcome-message");
  const userName = qs("#user-name");

  if (!userEl || !welcomeMessage || !userName) {
    return;
  }

  if (Array.isArray(signup) && signup.length > 0) {
    userEl.classList.add("hide");
    welcomeMessage.classList.remove("hide");
    userName.textContent = signup[signup.length - 1];
    setLocalStorage("isAnimTriggered", true);
  } else if (isGuest) {
    userEl.classList.add("hide");
    welcomeMessage.classList.remove("hide");
    userName.textContent = "Guest";
  } else {
    userEl.classList.remove("hide");
    welcomeMessage.classList.add("hide");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  checkSignup();
  checkIsLocalJsonState();

  const summaryEl = qs("#daily-summary");
  if (summaryEl && document.body.dataset.page === "home") {
    renderDailySummary(summaryEl);
  }

  const form = qs("form[name='sign-up']");
  const email = qs("#email");
  const emailError = qs("#email + span.error");
  const guestBtn = qs("#guest-btn");
  const switchProfileBtn = qs("#switch-profile-btn");

  const validDomains = [
    "@gmail.com",
    "@yahoo.com",
    "@outlook.com",
    "@info.com",
    "@hotmail.com",
  ];

  function showError() {
    if (!email || !emailError) {
      return;
    }
    emailError.textContent = "";

    if (email.validity.valueMissing) {
      emailError.textContent = "Please enter an email address.";
    } else if (email.validity.typeMismatch) {
      emailError.textContent = "Please enter a valid email address.";
    } else if (email.validity.tooShort) {
      emailError.textContent = `Email should be at least ${email.minLength} characters.`;
    } else if (!validDomains.some((domain) => email.value.trim().endsWith(domain))) {
      emailError.textContent =
        "Please enter a valid email domain (e.g., @gmail.com).";
    }

    if (emailError.textContent) {
      email.classList.add("shake");
      emailError.classList.add("active", "shake");
    } else {
      email.classList.remove("shake");
      emailError.classList.remove("active", "shake");
    }
  }

  if (email) {
    email.addEventListener("input", showError);
    email.addEventListener("animationend", () => {
      email.classList.remove("shake");
    });
  }

  if (form && email) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      showError();
      if (!email.validity.valid || emailError?.textContent) {
        return;
      }
      const userEmail = email.value.trim();
      const signup = getLocalStorage("signup") || [];
      signup.push(userEmail);
      setLocalStorage("signup", signup);
      localStorage.removeItem("foodexer_guest");
      checkSignup();
      showToast(`Signed in as ${userEmail}`, "info", 3000);
    });
  }

  if (guestBtn) {
    guestBtn.addEventListener("click", () => {
      localStorage.setItem("foodexer_guest", "true");
      checkSignup();
      showToast("Continuing as Guest.", "info", 2500);
    });
  }

  if (switchProfileBtn) {
    switchProfileBtn.addEventListener("click", () => {
      localStorage.removeItem("foodexer_guest");
      localStorage.removeItem("signup");
      localStorage.removeItem("isAnimTriggered");
      checkSignup();
      qs("#email")?.focus();
    });
  }
});
