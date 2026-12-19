"use client";

import { ArrowRight, BookOpenCheck, CalendarDays, ClipboardList, Eye, EyeOff, GraduationCap, Megaphone, Plane, QrCode } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { site } from "@/config";
import { Btn, Callout, Field, Input } from "@/components/ui/kit";
import { cx } from "@/components/ui/card";
import { ensureLoaded } from "@/lib/domain/core";
import { auth } from "@/lib/domain/actions-attendance";
import { DEMO_PASSWORD } from "@/lib/domain/seed";
import { byId } from "@/lib/domain/rules";
import type { Role } from "@/lib/domain/types";

const DEMO = [
  { role: "student", label: "Student", who: "Aarav Mehta", email: "aarav.mehta@gunivan.example" },
  { role: "teacher", label: "Teacher", who: "Dr. Meera Iyer", email: "meera.iyer@gunivan.example" },
  { role: "hod", label: "HOD", who: "Prof. Rajiv Nair", email: "rajiv.nair@gunivan.example" },
  { role: "admin", label: "Admin", who: "Ananya Rao", email: "ananya.rao@gunivan.example" },
] as const;

const noop = () => () => {};
const BLURB: Record<Role, string> = {
  student: "Attendance, timetable, marks, assignments and leave.",
  teacher: "Take attendance, review disputes, marks and assignments.",
  hod: "Department leave, proxy classes, timetable and people.",
  admin: "Structure, people, settings and audit across the college.",
};

const TODAY = [
  { icon: CalendarDays, what: "Timetable", detail: "4 classes today, first at 09:00 in B-204" },
  { icon: QrCode, what: "Attendance", detail: "Scan in class, 91% this semester" },
  { icon: BookOpenCheck, what: "Marks", detail: "Unit test 2 results are out" },
  { icon: ClipboardList, what: "Assignments", detail: "ER diagram due Saturday" },
  { icon: Plane, what: "Leave and proxy", detail: "Friday's class covered by a proxy" },
  { icon: Megaphone, what: "Notices", detail: "End-semester schedule published" },
];

/** The brand panel previews a real day in the portal: every module, not just attendance. */
function Brand() {
  return (
    <section className="hidden flex-col justify-between border-r border-line bg-sidebar p-12 text-ink lg:flex">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-lg bg-primary text-white"><GraduationCap aria-hidden className="size-5" /></span>
        <span className="text-lg font-semibold tracking-tight">{site.product}</span>
      </div>
      <div className="max-w-lg">
        <h1 className="text-[40px] font-semibold leading-[1.1] tracking-tight">Your whole college day, in one place.</h1>
        <p className="mt-4 text-[17px] leading-7 text-muted">Classes, attendance, marks, assignments, leave and notices for students, teachers and staff.</p>
        <figure aria-label="What a student sees today" className="mt-10 overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          <figcaption className="flex items-baseline justify-between border-b border-line px-4 py-3">
            <span className="font-medium">Today for a student</span>
            <span className="text-[13px] text-muted">Thu, 3 Dec</span>
          </figcaption>
          <ul className="divide-y divide-line">
            {TODAY.map(({ icon: Icon, what, detail }) => (
              <li key={what} className="flex items-center gap-3 px-4 py-2.5 text-[13.5px]">
                <Icon aria-hidden className="size-4 shrink-0 text-primary" />
                <span className="w-32 shrink-0 font-medium">{what}</span>
                <span className="min-w-0 text-muted">{detail}</span>
              </li>
            ))}
          </ul>
        </figure>
      </div>
      <p className="text-sm text-muted">{site.college}</p>
    </section>
  );
}

/** Landing page: pick which kind of account you are signing in as. */
export function RoleChooser() {
  return (
    <div className="grid min-h-dvh bg-canvas lg:grid-cols-[1.05fr_1fr]">
      <Brand />
      <main id="main" className="relative flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="rise w-full max-w-[26rem] space-y-6 rounded-2xl border border-line bg-surface p-6 shadow-card sm:p-8">
          <div className="lg:hidden">
            <span className="mb-3 grid size-10 place-items-center rounded-lg bg-primary text-white"><GraduationCap aria-hidden className="size-5" /></span>
          </div>
          <header>
            <h1 className="text-2xl font-semibold lg:hidden">{site.product}</h1>
            <h2 className="text-2xl font-semibold max-lg:mt-1 max-lg:text-lg max-lg:font-medium">Who is signing in?</h2>
            <p className="mt-1 text-muted">Choose your account type. Each one has its own sign-in.</p>
          </header>
          <ul className="space-y-3">
            {DEMO.map((a) => (
              <li key={a.role}>
                <Link href={`/login/${a.role}`} className="group flex min-h-16 items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 transition-colors hover:border-primary/40 hover:bg-raised">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{a.label} sign in</span>
                    <span className="block text-[13px] text-muted">{BLURB[a.role]}</span>
                  </span>
                  <ArrowRight aria-hidden className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/live" className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-primary/40 px-4 py-3 text-[13.5px] hover:bg-primary-soft">
            <span><span className="block font-medium text-link">Live QR attendance prototype</span><span className="block text-xs text-muted">Real server: one phone shows the code, another scans it.</span></span>
            <ArrowRight aria-hidden className="size-4 shrink-0 text-link" />
          </Link>
          <p className="text-center text-xs text-muted">{site.demoNote}</p>
        </div>
      </main>
    </div>
  );
}

export function LoginView({ role }: { role: Role }) {
  const demo = DEMO.find((a) => a.role === role)!;
  const router = useRouter();
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!hydrated) return;
    const s = ensureLoaded();
    const me = byId(s.users, s.currentUserId);
    if (me && me.status === "ACTIVE" && me.role === role) router.replace(`/${me.role}`);
  }, [hydrated, role, router]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = auth.login(email, password, role);
    if (r.ok) router.push(`/${r.data.role}`);
    else {
      setError(r.message);
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-dvh bg-canvas lg:grid-cols-[1.05fr_1fr]">
      <Brand />

      <main id="main" className="relative flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="rise w-full max-w-[26rem] space-y-6 rounded-2xl border border-line bg-surface p-6 shadow-card sm:p-8">
          <div className="lg:hidden">
            <span className="mb-3 grid size-10 place-items-center rounded-lg bg-primary text-white"><GraduationCap aria-hidden className="size-5" /></span>
          </div>
          <header>
            <h1 className="text-[24px] font-semibold tracking-tight">{demo.label} sign in</h1>
            <p className="mt-1 text-muted">Use your college email and password. <Link href="/" className="font-medium text-link underline">Not a {demo.label.toLowerCase()}?</Link></p>
          </header>

          <form onSubmit={submit} className="space-y-4" noValidate>
            {error ? <Callout tone="bad">{error}</Callout> : null}
            <Field label="Email">
              <Input type="email" name="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@college.edu" />
            </Field>
            <Field label="Password">
              <div className="relative">
                <Input type={show ? "text" : "password"} name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="pr-12" />
                <button type="button" aria-label={show ? "Hide password" : "Show password"} aria-pressed={show} onClick={() => setShow((v) => !v)} className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-canvas">
                  {show ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
                </button>
              </div>
            </Field>
            <Btn type="submit" className="w-full" disabled={busy || !email || !password}>{busy ? "Signing in…" : "Sign in"}</Btn>
          </form>

          <section aria-labelledby="demo-h" className="rounded-xl border border-line bg-surface p-4">
            <h2 id="demo-h" className="text-[13px] font-semibold">Demo {demo.label.toLowerCase()} account</h2>
            <p className="mb-3 text-xs text-muted">Fill the form with the demo account, then press Sign in. Password: <code className="rounded bg-canvas px-1.5 py-0.5 font-mono text-ink">{DEMO_PASSWORD}</code></p>
            <button type="button" onClick={() => { setEmail(demo.email); setPassword(DEMO_PASSWORD); setError(""); }} className={cx("min-h-14 w-full rounded-xl border px-3 py-2 text-left transition-colors hover:bg-canvas", email === demo.email ? "border-primary bg-primary-soft" : "border-line")}>
              <span className="block text-[13px] font-semibold">{demo.who}</span>
              <span className="block truncate text-xs text-muted">{demo.email}</span>
            </button>
          </section>
          <p className="text-center text-xs text-muted">{site.demoNote}</p>
        </div>
      </main>
    </div>
  );
}
