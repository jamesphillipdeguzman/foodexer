// auth.mjs - Shared client session manager (HTTP-only cookie backed, zero tokens in localStorage).

let currentUser = null;
let sessionPromise = null;

function notifyAuthChange() {
  window.dispatchEvent(
    new CustomEvent("foodexer:auth-change", { detail: { user: currentUser } })
  );
}

export function getCurrentUser() {
  return currentUser;
}

export async function fetchSession(force = false) {
  if (!force && sessionPromise) {
    return sessionPromise;
  }
  sessionPromise = (async () => {
    try {
      const res = await fetch("/api/auth", {
        method: "GET",
        credentials: "same-origin",
      });
      if (!res.ok) {
        currentUser = null;
      } else {
        const data = await res.json();
        currentUser = data?.user || null;
      }
    } catch {
      currentUser = null;
    }
    notifyAuthChange();
    return currentUser;
  })();

  const user = await sessionPromise;
  sessionPromise = null;
  return user;
}

export async function signupAccount({ name, email, password }) {
  const res = await fetch("/api/auth?action=signup", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || "Unable to create account.");
  }
  currentUser = data.user || null;
  notifyAuthChange();
  return currentUser;
}

export async function loginAccount({ email, password }) {
  const res = await fetch("/api/auth?action=login", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || "Invalid email or password.");
  }
  currentUser = data.user || null;
  notifyAuthChange();
  return currentUser;
}

export async function logoutAccount() {
  try {
    await fetch("/api/auth?action=logout", {
      method: "POST",
      credentials: "same-origin",
    });
  } finally {
    currentUser = null;
    notifyAuthChange();
  }
}

export async function initHeaderAuth() {
  // Remove any legacy account slot if present so top header stays fixed-width
  document.getElementById("nav-account-slot")?.remove();
  await fetchSession(true);
}
