"use client";

import { CalendarCheck, ClipboardCheck, QrCode, ShieldCheck, Users } from "lucide-react";
import type { ComponentType } from "react";
import { useEffect, useState } from "react";
import { Btn, Modal } from "@/components/ui/kit";
import { IconTile, cx } from "@/components/ui/card";
import type { Role } from "@/lib/domain/types";
import type { LucideProps } from "lucide-react";

type Step = { icon: ComponentType<LucideProps>; title: string; body: string };
const STEPS: Record<Role, Step[]> = {
  student: [
    { icon: QrCode, title: "Check in with your QR", body: "When a class opens, show your QR code to the teacher. It refreshes every 30 seconds and only works on your own phone." },
    { icon: ClipboardCheck, title: "See where you stand", body: "Attendance by subject, marks and assignments are on your dashboard. Anything below 75% is flagged early." },
    { icon: ShieldCheck, title: "Something wrong? Dispute it", body: "If an absence is a mistake, raise a dispute. Your teacher decides first; your class coordinator has the final say." },
  ],
  teacher: [
    { icon: QrCode, title: "Start a class", body: "Open your class, start attendance, then scan each student's QR. Confirm to mark them present." },
    { icon: ClipboardCheck, title: "Fill gaps by hand", body: "If a phone or network fails, mark the student present by hand and pick a reason. It stays on the record." },
    { icon: Users, title: "Disputes and corrections", body: "Review disputes from your classes. If you coordinate a section, you also decide escalated disputes and corrections." },
  ],
  hod: [
    { icon: CalendarCheck, title: "Leave and proxy classes", body: "Approve teacher leave, then assign an eligible teacher to cover each class that would otherwise be empty." },
    { icon: Users, title: "Timetable and people", body: "Create timetable slots with clash checks and see everyone in your department." },
    { icon: ShieldCheck, title: "Attendance stays with teachers", body: "Attendance is between teachers and students, so you are never asked to review it." },
  ],
  admin: [
    { icon: Users, title: "Set up the college", body: "Departments, programs, sections, people and enrolments are managed here, including CSV import." },
    { icon: ShieldCheck, title: "Rules in one place", body: "Settings control the lock window, leaderboard weights and more. Every change is written to the audit log." },
    { icon: ClipboardCheck, title: "Handle what has no owner", body: "Corrections that no coordinator can approve come to you on the dashboard." },
  ],
};

const flag = (userId: string) => `gunivan-tour-${userId}`;
export const SKIP_TOUR = "gunivan-skip-tour";
export const replayTour = (userId: string) => {
  try {
    window.localStorage.removeItem(flag(userId));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event("gunivan-tour"));
};

/** First-run welcome: three short steps, shown once per person and replayable from Demo controls. */
export function Tour({ role, userId, name }: { role: Role; userId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  useEffect(() => {
    const check = () => {
      try {
        if (window.localStorage.getItem(SKIP_TOUR) || window.localStorage.getItem(flag(userId))) return;
      } catch {
        return;
      }
      setI(0);
      setOpen(true);
    };
    check();
    window.addEventListener("gunivan-tour", check);
    return () => window.removeEventListener("gunivan-tour", check);
  }, [userId]);
  const close = () => {
    setOpen(false);
    try {
      window.localStorage.setItem(flag(userId), "1");
    } catch {
      /* ignore */
    }
  };
  const steps = STEPS[role];
  const s = steps[i];
  const Last = i === steps.length - 1;
  return (
    <Modal open={open} onClose={close} title={`Welcome, ${name.replace(/^(Dr|Prof)\.?\s+/, "").split(" ")[0]}`}>
      <div className="space-y-5">
        <div className="flex items-start gap-4">
          <IconTile icon={s.icon} tone="blue" size="lg" />
          <div>
            <h3 className="text-[16px] font-semibold">{s.title}</h3>
            <p className="mt-1 text-muted">{s.body}</p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <ol aria-label={`Step ${i + 1} of ${steps.length}`} className="flex gap-1.5">
            {steps.map((_, k) => <li key={k} aria-hidden className={cx("h-1.5 rounded-full transition-all duration-200", k === i ? "w-6 bg-primary" : "w-1.5 bg-line")} />)}
          </ol>
          <div className="flex gap-2">
            {i === 0 ? <Btn variant="ghost" onClick={close}>Skip</Btn> : <Btn variant="secondary" onClick={() => setI(i - 1)}>Back</Btn>}
            <Btn onClick={() => (Last ? close() : setI(i + 1))}>{Last ? "Get started" : "Next"}</Btn>
          </div>
        </div>
      </div>
    </Modal>
  );
}
