import { checkIsLocalJsonState, qs } from "./utils.mjs";
import { renderDailySummary } from "./dailySummaryUI.mjs";
import {
  getCurrentUser,
  loginAccount,
  logoutAccount,
  signupAccount,
} from "./auth.mjs";
import { showToast } from "./toast.mjs";

export const currentUrl = new URL(window.location.href);

export function checkSignup() {
  const user = getCurrentUser();
  const isGuest = localStorage.getItem("foodexer_guest") === "true";
  const authPanel = qs("#auth-forms-panel");
  const welcomeMessage = qs("#welcome-message");
  const userName = qs("#user-name");
  const welcomeSubtext = qs("#welcome-subtext");
  const signOutCardBtn = qs("#signout-card-btn");
  const switchBtn = qs("#switch-profile-btn");

  if (!authPanel || !welcomeMessage || !userName) {
    return;
  }

  if (user) {
    authPanel.classList.add("hide");
    welcomeMessage.classList.remove("hide");
    userName.textContent = user.name;
    if (welcomeSubtext) {
      welcomeSubtext.textContent = `Signed in as ${user.email}. Your logs sync across devices with Neon PostgreSQL.`;
    }
    signOutCardBtn?.classList.remove("hide");
    switchBtn?.classList.add("hide");
  } else if (isGuest) {
    authPanel.classList.add("hide");
    welcomeMessage.classList.remove("hide");
    userName.textContent = "Guest";
    if (welcomeSubtext) {
      welcomeSubtext.textContent = "Using local browser storage. Sign in anytime to sync across devices.";
    }
    signOutCardBtn?.classList.add("hide");
    switchBtn?.classList.remove("hide");
  } else {
    authPanel.classList.remove("hide");
    welcomeMessage.classList.add("hide");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  checkIsLocalJsonState();
  checkSignup();

  const summaryEl = qs("#daily-summary");
  if (summaryEl && document.body.dataset.page === "home") {
    renderDailySummary(summaryEl);
  }

  window.addEventListener("foodexer:auth-change", () => {
    checkSignup();
    if (summaryEl && document.body.dataset.page === "home") {
      renderDailySummary(summaryEl);
    }
  });

  const tabSignIn = qs("#tab-signin");
  const tabSignUp = qs("#tab-signup");
  const signInForm = qs("#signin-form");
  const signUpForm = qs("#signup-form");
  const signInError = qs("#signin-error");
  const signUpError = qs("#signup-error");
  const guestBtn = qs("#guest-btn");
  const switchBtn = qs("#switch-profile-btn");
  const signOutCardBtn = qs("#signout-card-btn");

  function switchTab(mode) {
    const isSignIn = mode === "signin";
    tabSignIn?.classList.toggle("active", isSignIn);
    tabSignUp?.classList.toggle("active", !isSignIn);
    tabSignIn?.setAttribute("aria-selected", String(isSignIn));
    tabSignUp?.setAttribute("aria-selected", String(!isSignIn));
    signInForm?.classList.toggle("hide", !isSignIn);
    signUpForm?.classList.toggle("hide", isSignIn);
    if (signInError) signInError.textContent = "";
    if (signUpError) signUpError.textContent = "";
  }

  tabSignIn?.addEventListener("click", () => switchTab("signin"));
  tabSignUp?.addEventListener("click", () => switchTab("signup"));

  document.querySelectorAll("[data-toggle-pw]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = document.getElementById(btn.getAttribute("data-toggle-pw"));
      if (!input) return;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.textContent = show ? "Hide" : "Show";
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
    });
  });

  signInForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (signInError) signInError.textContent = "";

    const email = qs("#signin-email")?.value?.trim() || "";
    const password = qs("#signin-password")?.value || "";
    if (!email || !password) {
      if (signInError) signInError.textContent = "Please enter your email and password.";
      return;
    }

    const submitBtn = qs("#signin-submit");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Signing in...";
    }

    try {
      const user = await loginAccount({ email, password });
      localStorage.removeItem("foodexer_guest");
      showToast(`Welcome back, ${user.name}!`, "info", 3000);
    } catch (err) {
      if (signInError) signInError.textContent = err.message || "Sign in failed.";
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Sign In";
      }
    }
  });

  signUpForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (signUpError) signUpError.textContent = "";

    const name = qs("#signup-name")?.value?.trim() || "";
    const email = qs("#signup-email")?.value?.trim() || "";
    const password = qs("#signup-password")?.value || "";
    const confirm = qs("#signup-confirm")?.value || "";

    if (!name) {
      if (signUpError) signUpError.textContent = "Please enter your name.";
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      if (signUpError) signUpError.textContent = "Please enter a valid email address.";
      return;
    }
    if (password.length < 8) {
      if (signUpError) signUpError.textContent = "Password must be at least 8 characters.";
      return;
    }
    if (password !== confirm) {
      if (signUpError) signUpError.textContent = "Passwords do not match.";
      return;
    }

    const submitBtn = qs("#signup-submit");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Creating account...";
    }

    try {
      const user = await signupAccount({ name, email, password });
      localStorage.removeItem("foodexer_guest");
      showToast(`Account created for ${user.name}!`, "info", 3000);
    } catch (err) {
      if (signUpError) signUpError.textContent = err.message || "Could not create account.";
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Create Account";
      }
    }
  });

  guestBtn?.addEventListener("click", () => {
    localStorage.setItem("foodexer_guest", "true");
    checkSignup();
    showToast("Continuing as Guest.", "info", 2500);
  });

  switchBtn?.addEventListener("click", () => {
    localStorage.removeItem("foodexer_guest");
    checkSignup();
    qs("#signin-email")?.focus();
  });

  signOutCardBtn?.addEventListener("click", async () => {
    await logoutAccount();
    showToast("Signed out.", "info", 2500);
  });
});
