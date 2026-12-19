"use client";

import { Moon, Sun } from "lucide-react";
import { setDark, useDark } from "@/lib/theme";
import { cx } from "@/components/ui/card";

/** Light | Dark segmented switch. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const dark = useDark();
  const seg = (on: boolean) => cx("inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors duration-150", on ? "bg-primary text-on-primary" : "text-muted hover:text-ink");
  return (
    <div role="group" aria-label="Colour theme" className={cx("inline-flex items-center rounded-full bg-surface p-1 shadow-card", className)}>
      <button type="button" aria-label="Light" aria-pressed={!dark} onClick={() => setDark(false)} className={seg(!dark)}>
        <Sun aria-hidden className="size-4" /><span className="hidden sm:inline">Light</span>
      </button>
      <button type="button" aria-label="Dark" aria-pressed={dark} onClick={() => setDark(true)} className={seg(dark)}>
        <Moon aria-hidden className="size-4" /><span className="hidden sm:inline">Dark</span>
      </button>
    </div>
  );
}
