"use client";

import { Eye, EyeOff, GraduationCap, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { site } from "@/config";
import { Btn, Callout, Field, Input } from "@/components/ui/kit";
import { cx } from "@/components/ui/card";
import { ensureLoaded } from "@/lib/domain/core";
import { auth } from "@/lib/domain/actions-attendance";
import { DEMO_PASSWORD } from "@/lib/domain/seed";
import { byId } from "@/lib/domain/rules";

const DEMO = [
  { role: "student", label: "Student", who: "Aarav Mehta", email: "aarav.mehta@gunivan.example" },
  { role: "teacher", label: "Teacher", who: "Dr. Meera Iyer", email: "meera.iyer@gunivan.example" },
  { role: "hod", label: "HOD", who: "Prof. Rajiv Nair", email: "rajiv.nair@gunivan.example" },
  { role: "admin", label: "Admin", who: "Ananya Rao", email: "ananya.rao@gunivan.example" },
] as const;

const noop = () => () => {};
export function LoginView() {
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
    if (me && me.status === "ACTIVE") router.replace(`/${me.role}`);
  }, [hydrated, router]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = auth.login(email, password);
    if (r.ok) router.push(`/${r.data.role}`);
    else {
      setError(r.message);
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <section className="hidden flex-col justify-between bg-[#0f1f4d] p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-primary"><GraduationCap aria-hidden className="size-6" /></span>
          <span className="text-xl font-semibold">{site.product}</span>
        </div>
        <div>
          <h1 className="max-w-md text-4xl font-semibold leading-tight">Attendance you can trust. Records nobody has to chase.</h1>
          <p className="mt-4 max-w-md text-lg text-white/75">{site.tagline}</p>
          <ul className="mt-8 space-y-3 text-white/85">
            {["Device-bound QR check-in, confirmed by the teacher", "Disputes decided by the teacher and class coordinator", "Timetable, leave and proxy classes without clashes", "A fair, transparent Playground leaderboard"].map((t) => (
              <li key={t} className="flex items-start gap-3"><ShieldCheck aria-hidden className="mt-1 size-4 shrink-0 text-[#7fa6ff]" />{t}</li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-white/60">{site.college}</p>
      </section>

      <main id="main" className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden">
            <span className="mb-3 grid size-11 place-items-center rounded-xl bg-[#0f1f4d] text-white"><GraduationCap aria-hidden className="size-6" /></span>
          </div>
          <header>
            <h2 className="text-2xl font-semibold">Sign in to {site.product}</h2>
            <p className="mt-1 text-muted">Use your college email and password.</p>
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

          <section aria-labelledby="demo-h" className="rounded-2xl border border-line bg-surface p-4">
            <h3 id="demo-h" className="text-[13px] font-semibold">Demo accounts</h3>
            <p className="mb-3 text-xs text-muted">Pick one to fill the form, then press Sign in. Password for all: <code className="rounded bg-canvas px-1.5 py-0.5 font-mono text-ink">{DEMO_PASSWORD}</code></p>
            <div className="grid gap-2 sm:grid-cols-2">
              {DEMO.map((a) => (
                <button key={a.role} type="button" onClick={() => { setEmail(a.email); setPassword(DEMO_PASSWORD); setError(""); }} className={cx("min-h-14 rounded-xl border px-3 py-2 text-left transition-colors hover:bg-canvas", email === a.email ? "border-primary bg-primary-soft" : "border-line")}>
                  <span className="block text-[13px] font-semibold">{a.label}</span>
                  <span className="block truncate text-xs text-muted">{a.who}</span>
                </button>
              ))}
            </div>
          </section>
          <p className="text-center text-xs text-muted">{site.demoNote}</p>
        </div>
      </main>
    </div>
  );
}
