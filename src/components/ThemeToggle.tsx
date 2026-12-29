import { useState, useEffect } from "react";
import { Sun, Moon } from "lucide-react";

export type AppTheme = "light" | "dark";

const THEME_KEY = "fast-absen-theme";

export function applyTheme(theme: AppTheme) {
  const root = document.documentElement;
  if (theme === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", theme === "dark" ? "#141B26" : "#0F766E");
  }
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {}
}

export function getSavedTheme(): AppTheme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {}
  return "light";
}

export function ThemeToggle({
  variant = "card",
  showLabel = false,
}: {
  variant?: "card" | "header" | "sidebar";
  showLabel?: boolean;
}) {
  const [theme, setTheme] = useState<AppTheme>(() => getSavedTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const toggle = () => {
    const next: AppTheme = theme === "light" ? "dark" : "light";
    setTheme(next);
    applyTheme(next);
  };

  const isDark = theme === "dark";

  if (variant === "sidebar") {
    return (
      <button
        type="button"
        onClick={toggle}
        className="w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-300 hover:bg-white/10 hover:text-white transition-all"
        title={isDark ? "Ganti ke Mode Cerah" : "Ganti ke Mode Gelap"}
      >
        <span className="flex items-center gap-3">
          {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-teal-300" />}
          {isDark ? "Mode Cerah" : "Mode Gelap"}
        </span>
        <span
          className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
            isDark ? "bg-teal-500 justify-end" : "bg-slate-600 justify-start"
          }`}
        >
          <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
        </span>
      </button>
    );
  }

  if (variant === "header") {
    return (
      <button
        type="button"
        onClick={toggle}
        className="p-2.5 rounded-xl bg-white/12 hover:bg-white/22 active:scale-95 transition-all text-white flex items-center gap-1.5"
        title={isDark ? "Ganti ke Mode Cerah" : "Ganti ke Mode Gelap"}
        aria-label={isDark ? "Ganti ke Mode Cerah" : "Ganti ke Mode Gelap"}
      >
        {isDark ? <Sun className="w-4 h-4 text-amber-200" /> : <Moon className="w-4 h-4" />}
        {showLabel && (
          <span className="text-xs font-semibold">{isDark ? "Cerah" : "Gelap"}</span>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="inline-flex items-center gap-1.5 px-3 py-2 bg-card/95 backdrop-blur-md border border-border rounded-xl shadow-xs text-foreground hover:border-primary/40 active:scale-95 transition-all text-xs font-semibold"
      title={isDark ? "Ganti ke Mode Cerah" : "Ganti ke Mode Gelap"}
      aria-label={isDark ? "Ganti ke Mode Cerah" : "Ganti ke Mode Gelap"}
    >
      {isDark ? (
        <>
          <Sun className="w-4 h-4 text-amber-400" />
          {showLabel && <span>Cerah</span>}
        </>
      ) : (
        <>
          <Moon className="w-4 h-4 text-teal-700" />
          {showLabel && <span>Gelap</span>}
        </>
      )}
    </button>
  );
}
