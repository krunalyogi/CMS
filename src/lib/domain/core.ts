"use client";

import { useSyncExternalStore } from "react";
import { byId } from "./rules";
import { buildSeed } from "./seed";
import type { DemoState, Role, User } from "./types";

/* ───────────── external store (localStorage-backed, shared across tabs) ───────────── */
const KEY = "gunivan-demo-v2";
const SERVER_STATE = buildSeed();
let state: DemoState = SERVER_STATE;
let hydrated = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Who is signed in is per browser tab (like a session cookie); everything else is shared across tabs. */
const ME_KEY = `${KEY}-me`;
const isInstalledApp = () => window.matchMedia?.("(display-mode: standalone)").matches === true;
function load() {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) state = JSON.parse(raw) as DemoState;
  } catch {
    /* corrupt storage falls back to the seed */
  }
  try {
    // An installed app has a single window, so it keeps you signed in across launches; browser tabs stay independent.
    const me = window.sessionStorage.getItem(ME_KEY) || (isInstalledApp() ? window.localStorage.getItem(ME_KEY) : null);
    state = { ...state, currentUserId: me || null };
  } catch {
    /* session storage blocked: stay signed out */
  }
}
function persist() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...state, currentUserId: null }));
    window.sessionStorage.setItem(ME_KEY, state.currentUserId ?? "");
    if (isInstalledApp()) window.localStorage.setItem(ME_KEY, state.currentUserId ?? "");
  } catch {
    /* storage full or blocked: keep the in-memory state */
  }
}
function subscribe(cb: () => void) {
  if (!hydrated) {
    hydrated = true;
    load();
  }
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      load();
      emit();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}
/** Loads persisted state once on the client; safe to call repeatedly. */
export function ensureLoaded() {
  if (!hydrated && typeof window !== "undefined") {
    hydrated = true;
    load();
  }
  return state;
}
export const useDemo =(): DemoState => useSyncExternalStore(subscribe, () => state, () => SERVER_STATE);
export const getState = () => state;
export function useMe(): User | null {
  const s = useDemo();
  return byId(s.users, s.currentUserId) ?? null;
}
export function resetDemo() {
  state = { ...buildSeed(), currentUserId: state.currentUserId };
  persist();
  emit();
}

/* ───────────── result + transaction helpers ───────────── */
export type Result<T = undefined> = { ok: true; data: T; message?: string } | { ok: false; code: string; message: string };
export const fail = (code: string, message: string): Result<never> => ({ ok: false, code, message });
export const good = <T = undefined>(data?: T, message?: string): Result<T> => ({ ok: true, data: data as T, message });

/** One atomic "transaction": clone the state, mutate the clone, commit only if the operation succeeded. */
export function tx<T>(fn: (d: DemoState, me: User) => Result<T>, opts: { anon?: boolean } = {}): Result<T> {
  if (!hydrated && typeof window !== "undefined") {
    hydrated = true;
    load();
  }
  const d = structuredClone(state);
  const me = byId(d.users, d.currentUserId);
  if (!me && !opts.anon) return fail("UNAUTHENTICATED", "Please sign in.");
  if (me && me.status !== "ACTIVE" && !opts.anon) return fail("FORBIDDEN", "This account is not active.");
  const r = fn(d, me as User);
  if (r.ok) {
    state = d;
    persist();
    emit();
  }
  return r;
}

export const nid = (d: DemoState, p: string) => `${p}-${++d.seq}`;
export const log = (d: DemoState, actor: string, action: string, entity: string, detail: string) =>
  d.audit.unshift({ id: nid(d, "au"), at: d.now, actorId: actor, action, entity, detail });
export const notify = (d: DemoState, userId: string, title: string, body: string, href?: string) =>
  d.notifications.unshift({ id: nid(d, "nt"), userId, title, body, createdAt: d.now, read: false, href });
export const need = (me: User, ...roles: Role[]) => (roles.includes(me.role) ? null : fail("FORBIDDEN", "You do not have permission to do that."));
export const hodOf = (d: DemoState, deptId?: string) => d.departments.find((x) => x.id === deptId)?.hodId ?? null;
export const validDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
