"use client";

import { useEffect, useRef } from "react";
import type { LiveRole } from "./shared";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

/** Calls the attendance server. Errors come back as plain sentences, never thrown. */
export async function liveApi<T>(path: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(`/api/live/${path}`, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    return res.ok ? { ok: true, data } : { ok: false, status: res.status, error: data.error ?? "Something went wrong. Try again." };
  } catch {
    return { ok: false, status: 0, error: "No connection to the attendance server. Check the internet and try again." };
  }
}

/** The portal sign-in also signs the phone in to the attendance server (students and teachers only). */
export async function liveSignIn(email: string, password: string, role: string) {
  if (role !== "student" && role !== "teacher") return { ok: true as const };
  return liveApi("login", { email, password, role });
}
export async function liveSignOut(role: LiveRole) {
  await liveApi("logout", { role });
}

/** Runs `load` now and then every `ms` while the page is visible. */
export function usePoll(load: () => Promise<void>, ms = 2000, enabled = true) {
  const ref = useRef(load);
  useEffect(() => { ref.current = load; });
  useEffect(() => {
    if (!enabled) return;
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
  }, [ms, enabled]);
}
