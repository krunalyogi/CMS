"use client";

import { Moon, Sun } from "lucide-react";
import { setDark, useDark } from "@/lib/theme";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const dark = useDark();
  return (
    <button type="button" aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} aria-pressed={dark} onClick={() => setDark(!dark)} className={`grid size-11 place-items-center rounded-xl text-ink transition-colors hover:bg-canvas ${className}`}>
      {dark ? <Sun aria-hidden className="size-5" /> : <Moon aria-hidden className="size-5" />}
    </button>
  );
}
