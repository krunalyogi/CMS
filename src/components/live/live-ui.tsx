"use client";

import { GraduationCap, LogOut } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Btn, Callout, Field, Input } from "@/components/ui/kit";
import type { LiveRole } from "@/lib/live/shared";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

export async function api<T>(path: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(`/api/live/${path}`, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    return res.ok ? { ok: true, data } : { ok: false, status: res.status, error: data.error ?? "Something went wrong. Try again." };
  } catch {
    return { ok: false, status: 0, error: "No connection. Check the phone's internet and try again." };
  }
}

/** Polls `load` every `ms` while the tab is visible; returns a function to refresh at once. */
export function usePoll(load: () => Promise<void>, ms = 2000) {
  const ref = useRef(load);
  useEffect(() => { ref.current = load; });
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (document.visibilityState === "visible") await ref.current();
      if (alive) timer = setTimeout(tick, ms);
    };
    tick();
    const wake = () => document.visibilityState === "visible" && ref.current();
    document.addEventListener("visibilitychange", wake);
    return () => { alive = false; clearTimeout(timer); document.removeEventListener("visibilitychange", wake); };
  }, [ms]);
}

export function LiveShell({ role, who, onSignOut, children }: { role?: LiveRole; who?: string; onSignOut?: () => void; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-3 px-4">
          <Link href="/live" className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-lg bg-primary text-white"><GraduationCap aria-hidden className="size-4" /></span>
            <span className="font-semibold tracking-tight">Live classroom</span>
          </Link>
          {role ? <span className="text-[13px] text-muted">{role === "teacher" ? "Teacher" : "Student"}</span> : null}
          {who ? (
            <div className="ml-auto flex items-center gap-2">
              <span className="hidden text-[13px] sm:inline">{who}</span>
              <button type="button" onClick={onSignOut} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-muted hover:bg-raised hover:text-ink"><LogOut aria-hidden className="size-4" />Sign out</button>
            </div>
          ) : null}
        </div>
      </header>
      <main id="main" className="mx-auto max-w-3xl space-y-5 px-4 pb-16 pt-6">{children}</main>
    </div>
  );
}

export function LiveLogin({ role, accounts, onDone }: { role: LiveRole; accounts: { name: string; email: string }[]; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await api("login", { email, password, role });
    setBusy(false);
    if (r.ok) onDone();
    else setError(r.error);
  }
  return (
    <section className="rounded-xl border border-line bg-surface p-6">
      <h1 className="text-[22px] font-semibold tracking-tight">{role === "teacher" ? "Teacher sign in" : "Student sign in"}</h1>
      <p className="mt-1 text-muted">This part of Gunivan runs on a real server, so two phones see the same class.</p>
      <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
        {error ? <Callout tone="bad">{error}</Callout> : null}
        <Field label="Email"><Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@college.edu" /></Field>
        <Field label="Password"><Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Btn type="submit" className="w-full" disabled={busy || !email || !password}>{busy ? "Signing in…" : "Sign in"}</Btn>
      </form>
      <div className="mt-5 border-t border-line pt-4">
        <p className="text-[13px] font-medium">Demo accounts</p>
        <p className="text-xs text-muted">Password <code className="rounded bg-raised px-1">Demo@2026pass</code>{role === "student" ? ". Use a different student on each phone." : "."}</p>
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {accounts.map((a) => (
            <li key={a.email}>
              <button type="button" onClick={() => { setEmail(a.email); setPassword("Demo@2026pass"); setError(""); }} className="w-full rounded-lg border border-line px-3 py-2 text-left hover:border-primary/40 hover:bg-raised">
                <span className="block text-[13px] font-medium">{a.name}</span>
                <span className="block truncate text-xs text-muted">{a.email}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export const STUDENT_ACCOUNTS = [
  { name: "Aarav Mehta", email: "aarav.mehta@gunivan.example" },
  { name: "Tanvi Joshi", email: "tanvi.joshi@gunivan.example" },
  { name: "Pooja Bhatt", email: "pooja.bhatt@gunivan.example" },
  { name: "Yash Chauhan", email: "yash.chauhan@gunivan.example" },
  { name: "Vihaan Kapoor", email: "vihaan.kapoor@gunivan.example" },
  { name: "Ishaan Verma", email: "ishaan.verma@gunivan.example" },
];
export const TEACHER_ACCOUNTS = [{ name: "Dr. Meera Iyer", email: "meera.iyer@gunivan.example" }];

export const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
export function useCountdown(until: string | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!until) return null;
  const s = Math.max(0, Math.round((new Date(until).getTime() - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
