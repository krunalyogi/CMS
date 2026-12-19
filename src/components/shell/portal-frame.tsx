"use client";

import { Bell, ChevronDown, FlaskConical, GraduationCap, LogOut, MoreHorizontal, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { site } from "@/config";
import { cx } from "@/components/ui/card";
import { ThemeToggle } from "./theme-toggle";
import { Tour, replayTour } from "./tour";
import { Avatar, Btn, Field, Input, Modal, Skeleton, Toaster, toast } from "@/components/ui/kit";
import { ensureLoaded, resetDemo, useDemo } from "@/lib/domain/core";
import { auth, sessions } from "@/lib/domain/actions-attendance";
import { coordinatedSections, audienceMatches, byId } from "@/lib/domain/rules";
import { fmtDateTime } from "@/lib/domain/dates";
import type { DemoState, Role, User } from "@/lib/domain/types";
import { NAV, ROLE_LABEL, type NavItem } from "./nav";

const noopSub = () => () => {};
const useHydrated = () => useSyncExternalStore(noopSub, () => true, () => false);

function navFor(role: Role, d: DemoState, me: User): NavItem[] {
  return NAV[role].filter((n) => !n.coordinatorOnly || coordinatedSections(d, me.id).length > 0);
}
const hrefOf = (role: Role, slug: string) => (slug ? `/${role}/${slug}` : `/${role}`);
const isActive = (path: string, role: Role, slug: string) => (slug ? path === hrefOf(role, slug) || path.startsWith(`${hrefOf(role, slug)}/`) : path === `/${role}`);

function Sidebar({ role, items, path, d }: { role: Role; items: NavItem[]; path: string; d: DemoState }) {
  return (
    <div className="flex h-full flex-col rounded-[28px] bg-sidebar p-4 text-white shadow-pop">
      <div className="flex items-center gap-3 px-2 pb-5 pt-2">
        <span className="grid size-11 place-items-center rounded-2xl bg-primary"><GraduationCap aria-hidden className="size-6" /></span>
        <div>
          <p className="text-lg font-semibold leading-5">{site.product}</p>
          <p className="text-xs text-white/70">{ROLE_LABEL[role]} portal</p>
        </div>
      </div>
      <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto py-1">
        {items.map((item) => {
          const active = isActive(path, role, item.slug);
          const Icon = item.icon;
          return (
            <Link key={item.slug} href={hrefOf(role, item.slug)} aria-current={active ? "page" : undefined} className={cx("flex min-h-10 items-center gap-3 rounded-xl px-3.5 text-[14px] font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.98]", active ? "bg-primary text-white shadow-[0_6px_16px_rgb(66_86_216/0.45)]" : "text-white/80 hover:bg-white/10 hover:text-white")}>
              <Icon aria-hidden className="size-[18px]" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-3 rounded-2xl bg-white/[0.07] p-4">
        <p className="text-[13px] font-semibold">{byId(d.departments, byId(d.users, d.currentUserId)?.deptId)?.name ?? d.settings.institution}</p>
        {byId(d.departments, byId(d.users, d.currentUserId)?.deptId) ? <p className="mt-0.5 text-xs text-white/70">{d.settings.institution}</p> : null}
      </div>
    </div>
  );
}

function useClickAway(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open, close]);
  return ref;
}

function SearchBox({ role, items, d, me }: { role: Role; items: NavItem[]; d: DemoState; me: User }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const id = useId();
  const term = q.trim().toLowerCase();
  const pages = items.filter((n) => n.label.toLowerCase().includes(term)).map((n) => ({ label: n.label, hint: "Page", href: hrefOf(role, n.slug) }));
  const found = d.announcements.filter((a) => a.title.toLowerCase().includes(term) && audienceMatches(d, a, me)).map((a) => ({ label: a.title, hint: "Announcement", href: hrefOf(role, "announcements") }));
  const results = term ? [...pages, ...found].slice(0, 6) : [];
  return (
    <div className="relative hidden w-full max-w-md sm:block" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <label htmlFor={id} className="sr-only">Search pages and announcements</label>
      <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
      <input id={id} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={(e) => e.key === "Escape" && setOpen(false)} placeholder="Search pages and announcements" autoComplete="off" className="min-h-11 w-full rounded-2xl border border-line/70 bg-surface pl-10 pr-3 text-[14px] shadow-card placeholder:text-muted" />
      {open && term ? (
        <ul className="pop absolute left-0 right-0 top-12 z-30 rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
          {results.length === 0 ? <li className="px-3 py-2 text-muted">Nothing matches “{q}”.</li> : null}
          {results.map((r) => (
            <li key={r.hint + r.label}>
              <Link href={r.href} onClick={() => { setOpen(false); setQ(""); }} className="flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 hover:bg-canvas">
                <span className="truncate">{r.label}</span>
                <span className="shrink-0 text-xs text-muted">{r.hint}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Bells({ role, d, me }: { role: Role; d: DemoState; me: User }) {
  const [open, setOpen] = useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  const mine = d.notifications.filter((n) => n.userId === me.id);
  const unread = mine.filter((n) => !n.read).length;
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={`Notifications, ${unread} unread`} aria-expanded={open} onClick={() => setOpen((v) => !v)} className="relative grid size-11 place-items-center rounded-xl bg-surface shadow-card transition-colors hover:bg-raised">
        <Bell aria-hidden className="size-5" />
        {unread ? <span aria-hidden className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-bad px-1 text-[10px] font-semibold text-white">{unread}</span> : null}
      </button>
      {open ? (
        <div className="pop absolute right-0 top-12 z-30 w-[min(21rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-2 shadow-pop">
          <p className="px-3 py-2 text-[13px] font-semibold">Notifications</p>
          {mine.length === 0 ? <p className="px-3 py-4 text-muted">You are all caught up.</p> : null}
          <ul>
            {mine.slice(0, 4).map((n) => (
              <li key={n.id}>
                <Link href={n.href ?? hrefOf(role, "notifications")} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 hover:bg-canvas">
                  <span className={cx("block text-[13px] leading-5", n.read ? "font-medium" : "font-semibold")}>{n.title}</span>
                  <span className="line-clamp-1 text-xs text-muted">{n.body}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Link href={hrefOf(role, "notifications")} onClick={() => setOpen(false)} className="mt-1 block rounded-lg px-3 py-2.5 text-center text-[13px] font-semibold text-link hover:bg-canvas">View all</Link>
        </div>
      ) : null}
    </div>
  );
}

const PRESETS: { label: string; iso: string }[] = [
  { label: "Thu 3 Dec · 08:50", iso: "2026-12-03T08:50:00+05:30" },
  { label: "Thu 3 Dec · 09:10", iso: "2026-12-03T09:10:00+05:30" },
  { label: "Thu 3 Dec · 11:30", iso: "2026-12-03T11:30:00+05:30" },
  { label: "Thu 3 Dec · 16:00", iso: "2026-12-03T16:00:00+05:30" },
  { label: "Fri 4 Dec · 08:45", iso: "2026-12-04T08:45:00+05:30" },
  { label: "Mon 7 Dec · 09:00", iso: "2026-12-07T09:00:00+05:30" },
];
function DemoControls({ d }: { d: DemoState }) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState("");
  const go = (iso: string) => {
    if (Date.parse(iso) < Date.parse(d.now)) return toast("The demo clock only moves forward. Reset the demo to go back.", "err");
    const r = sessions.advanceClock(iso);
    if (r.ok) toast(r.message ?? `Demo time is now ${fmtDateTime(iso.slice(0, 16))}.`);
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-warn/30 bg-warn-soft px-3 text-[13px] font-semibold text-warn transition-transform active:scale-[0.97]">
        <FlaskConical aria-hidden className="size-4" />
        <span className="hidden sm:inline">Demo</span>
        <span className="tabular-nums">{d.now.slice(11, 16)}</span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Demo controls">
        <div className="space-y-4">
          <p className="text-muted">These are for presenting only. In the real system the clock is real time. Demo time now: <strong className="text-ink">{fmtDateTime(d.now.slice(0, 16))}</strong>.</p>
          <div>
            <p className="mb-2 text-[13px] font-medium">Jump the demo clock</p>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => <Btn key={p.iso} size="sm" variant="secondary" onClick={() => go(p.iso)}>{p.label}</Btn>)}
            </div>
          </div>
          <Field label="Or choose a time" hint="Classes not started within 30 minutes become “missed”.">
            <Input type="datetime-local" value={custom} onChange={(e) => setCustom(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Btn onClick={() => custom && go(`${custom}:00+05:30`)} disabled={!custom}>Set time</Btn>
            <Btn variant="secondary" onClick={() => { setOpen(false); replayTour(d.currentUserId ?? ""); }}>Show welcome tour</Btn>
            <Btn variant="danger" onClick={() => { resetDemo(); setOpen(false); toast("Demo data reset to the starting state."); }}>Reset demo data</Btn>
          </div>
        </div>
      </Modal>
    </>
  );
}

function UserMenu({ role, me }: { role: Role; me: User }) {
  const [open, setOpen] = useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  const router = useRouter();
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={`Account menu for ${me.name}`} aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-11 items-center gap-2.5 rounded-2xl bg-surface px-2 shadow-card transition-colors hover:bg-raised">
        <Avatar name={me.name} />
        <span className="hidden text-left leading-tight md:block">
          <span className="block text-[13px] font-semibold">{me.name}</span>
          <span className="block text-xs text-muted">{ROLE_LABEL[role]}</span>
        </span>
        <ChevronDown aria-hidden className="hidden size-4 text-muted md:block" />
      </button>
      {open ? (
        <div className="pop absolute right-0 top-12 z-30 w-56 rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
          <p className="truncate px-3 py-2 text-xs text-muted">{me.email}</p>
          <Link href={hrefOf(role, "profile")} onClick={() => setOpen(false)} className="flex min-h-10 items-center rounded-lg px-3 hover:bg-canvas">Profile & security</Link>
          <button type="button" onClick={() => { auth.logout(); router.push(`/login/${role}`); }} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-bad hover:bg-canvas">
            <LogOut aria-hidden className="size-4" /> Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}

function BottomNav({ role, items, path }: { role: Role; items: NavItem[]; path: string }) {
  const [more, setMore] = useState(false);
  const primary = items.filter((n) => n.primary).slice(0, 4);
  const rest = items.filter((n) => !primary.includes(n));
  const moreActive = rest.some((n) => isActive(path, role, n.slug));
  const cell = "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium";
  return (
    <>
      <nav aria-label="Primary" className="fixed inset-x-2 bottom-2 z-30 flex rounded-[22px] border border-line/70 bg-surface pb-[env(safe-area-inset-bottom)] shadow-pop lg:hidden">
        {primary.map((n) => {
          const active = isActive(path, role, n.slug);
          const Icon = n.icon;
          return (
            <Link key={n.slug} href={hrefOf(role, n.slug)} aria-current={active ? "page" : undefined} className={cx(cell, active ? "font-semibold text-link" : "text-muted")}>
              <Icon aria-hidden className="size-5" />
              <span className="max-w-full truncate px-1">{n.label.replace("QR check-in", "QR").replace("Leave & proxy", "Leave")}</span>
            </Link>
          );
        })}
        <button type="button" onClick={() => setMore(true)} aria-haspopup="dialog" className={cx(cell, moreActive ? "text-link" : "text-muted")}>
          <MoreHorizontal aria-hidden className="size-5" />
          More
        </button>
      </nav>
      <Modal open={more} onClose={() => setMore(false)} title="More">
        <ul className="grid grid-cols-2 gap-2">
          {rest.map((n) => {
            const Icon = n.icon;
            return (
              <li key={n.slug}>
                <Link href={hrefOf(role, n.slug)} onClick={() => setMore(false)} aria-current={isActive(path, role, n.slug) ? "page" : undefined} className="flex min-h-12 items-center gap-2.5 rounded-xl border border-line px-3 text-[14px] font-medium hover:bg-canvas aria-[current=page]:border-primary aria-[current=page]:bg-primary-soft">
                  <Icon aria-hidden className="size-[18px] shrink-0 text-link" />
                  <span className="min-w-0 truncate">{n.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Modal>
    </>
  );
}

function Frame({ role, children }: { role: Role; children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const hydrated = useHydrated();
  const d = useDemo();
  const me = byId(d.users, d.currentUserId) ?? null;

  useEffect(() => {
    if (!hydrated) return;
    const s = ensureLoaded();
    const cur = byId(s.users, s.currentUserId);
    if (!cur || cur.status !== "ACTIVE") router.replace(`/login/${role}`);
    else if (cur.role !== role) router.replace(`/${cur.role}`);
  }, [hydrated, role, router, d.currentUserId, d.users]);

  if (!hydrated || !me || me.role !== role) {
    return (
      <div role="status" aria-label="Loading your portal" className="mx-auto max-w-5xl space-y-4 p-6">
        <Skeleton className="h-12 w-full" />
        <div className="grid gap-4 sm:grid-cols-3"><Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
        <Skeleton className="h-64 w-full" />
        <span className="sr-only">Loading…</span>
      </div>
    );
  }
  const items = navFor(role, d, me);
  return (
    <div className="min-h-dvh lg:pl-[17.5rem]">
      <aside className="fixed inset-y-4 left-4 z-20 hidden w-[15.5rem] lg:block"><Sidebar role={role} items={items} path={path} d={d} /></aside>
      <header className="sticky top-0 z-20 flex items-center gap-2 bg-canvas px-3 py-3 sm:gap-3 sm:px-6 lg:px-8">
        <span className="grid size-10 place-items-center rounded-xl bg-sidebar text-white lg:hidden"><GraduationCap aria-hidden className="size-5" /></span>
        <span className="text-[15px] font-semibold lg:hidden">{site.product}</span>
        <SearchBox role={role} items={items} d={d} me={me} />
        <div className="ml-auto flex items-center gap-2">
          <DemoControls d={d} />
          <ThemeToggle className="bg-surface shadow-card hover:bg-raised" />
          <Bells role={role} d={d} me={me} />
          <UserMenu role={role} me={me} />
        </div>
      </header>
      <main id="main" className="mx-auto max-w-[1320px] space-y-6 px-4 pb-32 pt-2 sm:px-6 lg:px-8 lg:pb-10">{children}</main>
      <footer className="hidden px-6 pb-6 text-center text-xs text-muted lg:block">{site.college} · {site.demoNote}</footer>
      <BottomNav role={role} items={items} path={path} />
      <Tour role={role} userId={me.id} name={me.name} />
      <Toaster />
    </div>
  );
}

/** usePathname() is runtime data, so the whole frame sits behind Suspense with a skeleton fallback. */
export function PortalFrame({ role, children }: { role: Role; children: ReactNode }) {
  return (
    <Suspense fallback={<div role="status" aria-label="Loading" className="mx-auto max-w-5xl space-y-4 p-6"><Skeleton className="h-12 w-full" /><Skeleton className="h-64 w-full" /></div>}>
      <Frame role={role}>{children}</Frame>
    </Suspense>
  );
}
