"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { cx } from "./card";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pad = (n: number) => String(n).padStart(2, "0");

/** Month grid. `today` and `marked` are YYYY-MM-DD strings so it never depends on the real clock. */
export function MiniCalendar({ today, marked }: { today: string; marked: ReadonlySet<string> }) {
  const [y0, m0] = today.split("-").map(Number);
  const [view, setView] = useState({ y: y0, m: m0 - 1 });
  const first = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay();
  const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const step = (n: number) => setView((v) => { const t = new Date(Date.UTC(v.y, v.m + n, 1)); return { y: t.getUTCFullYear(), m: t.getUTCMonth() }; });
  const iso = (d: number) => `${view.y}-${pad(view.m + 1)}-${pad(d)}`;
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[16px] font-semibold" aria-live="polite">{MONTHS[view.m]} {view.y}</h3>
        <div className="flex gap-1">
          <button type="button" aria-label="Previous month" onClick={() => step(-1)} className="grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-canvas"><ChevronLeft aria-hidden className="size-4" /></button>
          <button type="button" aria-label="Next month" onClick={() => step(1)} className="grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-canvas"><ChevronRight aria-hidden className="size-4" /></button>
        </div>
      </div>
      <div aria-hidden className="grid grid-cols-7 pb-1 text-center text-xs font-medium text-muted">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i}>{d}</span>)}
      </div>
      <ul aria-label={`${MONTHS[view.m]} ${view.y}`} className="grid grid-cols-7 gap-y-1 text-center text-xs">
        {cells.map((d, i) => {
          if (d === null) return <li key={`b${i}`} aria-hidden />;
          const key = iso(d);
          const isToday = key === today;
          const has = marked.has(key);
          return (
            <li key={key} aria-current={isToday ? "date" : undefined} aria-label={`${d} ${MONTHS[view.m]}${isToday ? ", today" : ""}${has ? ", has classes" : ""}`} className="grid place-items-center py-0.5">
              <span aria-hidden className={cx("relative grid size-8 place-items-center rounded-full text-[13px] tabular-nums", isToday ? "bg-primary font-semibold text-white" : "text-ink")}>
                {d}
                {has && !isToday ? <span className="absolute bottom-0.5 size-1 rounded-full bg-primary" /> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
