// toast.mjs - Lightweight reusable accessible toast notification component.

let toastRegion = null;

function ensureToastRegion() {
  if (toastRegion && document.body.contains(toastRegion)) {
    return toastRegion;
  }
  toastRegion = document.createElement("div");
  toastRegion.id = "toast-region";
  toastRegion.className = "toast-region";
  toastRegion.setAttribute("aria-live", "polite");
  toastRegion.setAttribute("aria-atomic", "true");
  document.body.appendChild(toastRegion);
  return toastRegion;
}

export function showToast(message, variant = "info", durationMs = 4500) {
  if (!message) {
    return;
  }
  const region = ensureToastRegion();
  const toast = document.createElement("div");
  toast.className = `toast toast-${variant}`;
  toast.setAttribute("role", "status");
  toast.textContent = String(message);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "toast-close";
  closeBtn.setAttribute("aria-label", "Dismiss notification");
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", () => toast.remove());

  toast.appendChild(closeBtn);
  region.appendChild(toast);

  if (durationMs > 0) {
    setTimeout(() => {
      toast.remove();
    }, durationMs);
  }
}
