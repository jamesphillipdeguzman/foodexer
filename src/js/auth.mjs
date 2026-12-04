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

export function renderHeaderAccountState() {
  const navList = document.getElementById("primary-nav");
  if (!navList) {
    return;
  }

  let slot = document.getElementById("nav-account-slot");
  if (!slot) {
    slot = document.createElement("li");
    slot.id = "nav-account-slot";
    slot.className = "nav-account-slot";
    navList.appendChild(slot);
  }

  slot.textContent = "";

  if (currentUser) {
    const badge = document.createElement("span");
    badge.className = "nav-user-pill";
    badge.textContent = currentUser.name;
    badge.title = `Signed in as ${currentUser.email}`;

    const signOutBtn = document.createElement("button");
    signOutBtn.type = "button";
    signOutBtn.className = "nav-auth-btn";
    signOutBtn.textContent = "Sign Out";
    signOutBtn.addEventListener("click", async () => {
      signOutBtn.disabled = true;
      await logoutAccount();
    });

    slot.appendChild(badge);
    slot.appendChild(signOutBtn);
  } else {
    const guestTag = document.createElement("span");
    guestTag.className = "nav-guest-pill";
    guestTag.textContent = "Guest";

    const signInLink = document.createElement("a");
    signInLink.href = "/index.html#login";
    signInLink.className = "nav-signin-link";
    signInLink.textContent = "Sign In";

    slot.appendChild(guestTag);
    slot.appendChild(signInLink);
  }
}

export async function initHeaderAuth() {
  renderHeaderAccountState();
  window.addEventListener("foodexer:auth-change", renderHeaderAccountState);
  await fetchSession(true);
}
