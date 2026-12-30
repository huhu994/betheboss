export type ThemeMode = "system" | "light" | "dark";

const STORAGE_KEY = "color-scheme";

function getSystemScheme(): "light" | "dark" {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function getStoredTheme(): ThemeMode {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === "light" || v === "dark") return v;
  } catch {
    // ignore storage restriction
  }
  return "system";
}

export function applyTheme(mode: ThemeMode): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  const content = mode === "system" ? "light dark" : mode;
  if (meta) {
    meta.content = content;
  }
  try {
    if (mode === "system") {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, mode);
    }
  } catch {
    // ignore storage restriction
  }
}

/** Two-state quick toggle: flips rendered scheme, clearing override when matching OS default. */
export function quickToggleTheme(): ThemeMode {
  const stored = getStoredTheme();
  const sys = getSystemScheme();
  const rendered = stored === "system" ? sys : stored;
  const target: "light" | "dark" = rendered === "dark" ? "light" : "dark";
  const next: ThemeMode = target === sys ? "system" : target;
  applyTheme(next);
  return next;
}

export function getEffectiveScheme(mode: ThemeMode): "light" | "dark" {
  return mode === "system" ? getSystemScheme() : mode;
}
