"use client";

import { ChevronLeft, ChevronRight, DoorOpen } from "lucide-react";
import { useState } from "react";
import { Badge, Card, cx, type Tone } from "@/components/ui/card";
import { Btn, Empty } from "@/components/ui/kit";
import { CalendarDays } from "lucide-react";
import { addDays, DEMO_TODAY, fmtShort, weekday } from "@/lib/domain/dates";
import { byId, effectiveStatus, nameOf, sectionLabel } from "@/lib/domain/rules";
import type { AttendanceStatus, ClassSession, DemoState, SessionStatus } from "@/lib/domain/types";

export const SESSION_TONE: Record<SessionStatus, Tone | "gray"> = { SCHEDULED: "blue", ACTIVE: "green", SUBMITTED: "violet", LOCKED: "gray", CANCELLED: "amber", MISSED: "red" };
export const SESSION_LABEL: Record<SessionStatus, string> = { SCHEDULED: "Scheduled", ACTIVE: "Open now", SUBMITTED: "Submitted", LOCKED: "Locked", CANCELLED: "Cancelled", MISSED: "Missed" };
export const ATT_TONE: Record<AttendanceStatus, Tone> = { PRESENT: "green", ABSENT: "red", EXCUSED: "amber" };
export const ATT_LABEL: Record<AttendanceStatus, string> = { PRESENT: "Present", ABSENT: "Absent", EXCUSED: "Excused" };

export const SessionBadge = ({ d, s }: { d: DemoState; s: ClassSession }) => {
  const st = effectiveStatus(d, s);
  return <Badge tone={SESSION_TONE[st]}>{SESSION_LABEL[st]}</Badge>;
};
export const pctTone = (p: number | null): "green" | "amber" | "red" => (p === null || p >= 85 ? "green" : p >= 75 ? "amber" : "red");
export const subjectOf = (d: DemoState, s: ClassSession) => byId(d.subjects, s.subjectId);
export const roomOf = (d: DemoState, s: ClassSession) => byId(d.rooms, s.roomId)?.code ?? "";

/** One class as a compact row (used in "today" lists). */
export function SessionRow({ d, s, who, children }: { d: DemoState; s: ClassSession; who?: "teacher" | "section"; children?: React.ReactNode }) {
  const sub = subjectOf(d, s);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="w-24 shrink-0 tabular-nums">
        <p className="font-semibold">{s.start}</p>
        <p className="text-xs text-muted">to {s.end}</p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{sub?.name}</p>
        <p className="flex flex-wrap items-center gap-x-2 text-muted">
          <span className="inline-flex items-center gap-1"><DoorOpen aria-hidden className="size-3.5" />{roomOf(d, s)}</span>
          <span>{who === "section" ? sectionLabel(d, s.sectionId) : nameOf(d, s.actualTeacherId)}</span>
          {s.type === "PROXY" ? <Badge tone="violet">Proxy for {nameOf(d, s.scheduledTeacherId)}</Badge> : null}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <SessionBadge d={d} s={s} />
        {children}
      </div>
    </li>
  );
}

/** Monday-to-Friday week view. Days stack on phones and sit side by side on desktop. */
export function WeekTimetable({ d, pick, who }: { d: DemoState; pick: (s: ClassSession) => boolean; who: "teacher" | "section" }) {
  const monday = addDays(DEMO_TODAY, -weekday(DEMO_TODAY));
  const [offset, setOffset] = useState(0);
  const start = addDays(monday, offset * 7);
  const days = [0, 1, 2, 3, 4].map((i) => addDays(start, i));
  const list = d.sessions.filter(pick);
  const any = days.some((day) => list.some((s) => s.date === day));
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold" aria-live="polite">{fmtShort(days[0]!)} – {fmtShort(days[4]!)}</p>
        <div className="flex items-center gap-2">
          <Btn size="sm" variant="secondary" aria-label="Previous week" onClick={() => setOffset((o) => o - 1)}><ChevronLeft aria-hidden className="size-4" /></Btn>
          <Btn size="sm" variant="secondary" onClick={() => setOffset(0)} disabled={offset === 0}>This week</Btn>
          <Btn size="sm" variant="secondary" aria-label="Next week" onClick={() => setOffset((o) => o + 1)}><ChevronRight aria-hidden className="size-4" /></Btn>
        </div>
      </div>
      {!any ? (
        <Card><Empty icon={CalendarDays} title="No classes this week">There is nothing scheduled for these dates.</Empty></Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-5">
          {days.map((day) => {
            const todays = list.filter((s) => s.date === day).sort((a, b) => a.start.localeCompare(b.start));
            const isToday = day === DEMO_TODAY;
            return (
              <section key={day} aria-label={fmtShort(day)} className={cx("min-w-0 rounded-2xl border bg-surface p-3 shadow-card", isToday ? "border-primary" : "border-line")}>
                <h3 className={cx("mb-2 text-[13px] font-semibold", isToday && "text-primary")}>{fmtShort(day)}{isToday ? " · Today" : ""}</h3>
                {todays.length === 0 ? <p className="py-3 text-xs text-muted">No classes</p> : (
                  <ul className="space-y-2">
                    {todays.map((s) => (
                      <li key={s.id} className="rounded-xl bg-canvas p-2.5">
                        <p className="text-xs font-semibold tabular-nums text-muted">{s.start} – {s.end} · {roomOf(d, s)}</p>
                        <p className="font-semibold leading-5">{subjectOf(d, s)?.name}</p>
                        <p className="truncate text-xs text-muted">{who === "section" ? sectionLabel(d, s.sectionId) : nameOf(d, s.actualTeacherId)}</p>
                        <div className="mt-1.5 flex flex-wrap gap-1"><SessionBadge d={d} s={s} />{s.type === "PROXY" ? <Badge tone="violet">Proxy</Badge> : null}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function downloadCsv(name: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const blob = new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
