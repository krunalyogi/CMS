"use client";

import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { useEffect, useId, useRef, useSyncExternalStore, type ButtonHTMLAttributes, type ComponentType, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import type { LucideProps } from "lucide-react";
import type { Result } from "@/lib/domain/core";
import { cx } from "./card";

/* ───────────── toasts ───────────── */
type T = { id: number; kind: "ok" | "err"; text: string };
let toasts: T[] = [];
let n = 0;
const subs = new Set<() => void>();
const push = () => subs.forEach((s) => s());
export function toast(text: string, kind: T["kind"] = "ok") {
  const id = ++n;
  toasts = [...toasts.slice(-3), { id, kind, text }];
  push();
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    push();
  }, kind === "err" ? 7000 : 4500);
}
/** Shows the outcome of an action and returns whether it succeeded. */
export function done<T2>(r: Result<T2>, okText?: string): r is Extract<Result<T2>, { ok: true }> {
  if (r.ok) {
    const t = r.message ?? okText;
    if (t) toast(t);
  } else toast(r.message, "err");
  return r.ok;
}
const EMPTY: T[] = [];
export function Toaster() {
  const list = useSyncExternalStore((cb) => (subs.add(cb), () => void subs.delete(cb)), () => toasts, () => EMPTY);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6">
      {list.map((t) => (
        <div key={t.id} role={t.kind === "err" ? "alert" : "status"} className={cx("rise pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-xl px-4 py-3 text-[14px] shadow-pop", t.kind === "err" ? "bg-bad text-white" : "bg-ink text-surface")}>
          {t.kind === "err" ? <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" /> : <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" />}
          <span className="font-medium">{t.text}</span>
        </div>
      ))}
    </div>
  );
}

/* ───────────── buttons & fields ───────────── */
const BTN = {
  primary: "bg-primary text-on-primary shadow-[inset_0_1px_0_rgb(255_255_255/0.12)] hover:bg-primary-strong disabled:bg-primary/40",
  secondary: "border border-line bg-surface text-ink shadow-card hover:bg-raised disabled:text-muted",
  danger: "border border-line bg-surface text-bad shadow-card hover:bg-bad-soft disabled:opacity-50",
  ghost: "text-link hover:bg-primary-soft disabled:text-muted",
} as const;
export function Btn({ variant = "primary", size = "md", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BTN; size?: "sm" | "md" }) {
  return (
    <button
      type="button"
      {...p}
      className={cx("inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-[background-color,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100", size === "sm" ? "min-h-9 px-3 text-[13px]" : "min-h-10 px-4 text-[14px]", BTN[variant], className)}
    />
  );
}
const CONTROL = "min-h-10 w-full rounded-lg border border-line bg-surface px-3 text-[14px] shadow-card placeholder:text-muted hover:border-muted/40 disabled:bg-canvas";
export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block space-y-1.5", className)}>
      <span className="block text-[13px] font-medium">{label}</span>
      {children}
      {hint && !error ? <span className="block text-xs text-muted">{hint}</span> : null}
      {error ? <span role="alert" className="block text-xs font-medium text-bad">{error}</span> : null}
    </label>
  );
}
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(CONTROL, p.className)} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(CONTROL, p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={cx(CONTROL, "min-h-24 py-2.5", p.className)} />;

/* ───────────── modal (native <dialog>: focus trap, Esc, backdrop) ───────────── */
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cx("m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-[24px] bg-surface p-0 text-ink shadow-pop backdrop:bg-ink/50 sm:m-auto sm:rounded-2xl", wide ? "sm:max-w-2xl" : "sm:max-w-lg")}
    >
      {open ? (
        <div className="p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <h2 id={id} className="text-[17px] font-semibold">{title}</h2>
            <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-canvas"><X aria-hidden className="size-5" /></button>
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}

/* ───────────── small pieces ───────────── */
export function Empty({ icon: Icon, title, children }: { icon: ComponentType<LucideProps>; title: string; children?: ReactNode }) {
  return (
    <div className="grid place-items-center rounded-xl border border-dashed border-line px-6 py-10 text-center">
      <span className="mb-3 grid size-12 place-items-center rounded-full bg-canvas text-muted"><Icon aria-hidden className="size-6" /></span>
      <p className="font-semibold">{title}</p>
      {children ? <p className="mt-1 max-w-sm text-muted">{children}</p> : null}
    </div>
  );
}
export function Callout({ tone = "info", title, children }: { tone?: "info" | "warn" | "bad" | "good"; title?: string; children: ReactNode }) {
  const c = { info: "border-primary/25 bg-primary-soft text-link", warn: "border-warn/30 bg-warn-soft text-warn", bad: "border-bad/30 bg-bad-soft text-bad", good: "border-good/30 bg-good-soft text-good" }[tone];
  const Icon = tone === "good" ? CheckCircle2 : tone === "info" ? Info : AlertTriangle;
  return (
    <div className={cx("flex items-start gap-3 rounded-xl border px-4 py-3", c)}>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className={title ? "text-[13px]" : ""}>{children}</div>
      </div>
    </div>
  );
}
export function Segmented<V extends string>({ label, value, onChange, options }: { label: string; value: V; onChange: (v: V) => void; options: { value: V; label: string; count?: number }[] }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl bg-canvas p-1">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className={cx("min-h-9 shrink-0 rounded-lg px-3 text-[13px] font-semibold transition-colors", value === o.value ? "bg-surface text-link shadow-sm" : "text-muted hover:text-ink")}>
          {o.label}
          {o.count !== undefined ? <span className="ml-1.5 text-xs opacity-80">{o.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
export function DataTable({ label, head, children }: { label: string; head: string[]; children: ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="relative overflow-x-auto">
      <table className="w-full min-w-[34rem] text-left text-[13.5px]">
        <thead>
          <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
            {head.map((h) => <th key={h} scope="col" className="px-3 py-2.5 font-semibold">{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}
export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => <td className={cx("px-3 py-3 align-middle", className)}>{children}</td>;

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded-xl bg-line/70", className)} />;
}
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const t = name.replace(/^(Dr|Prof)\.?\s+/, "").split(" ").map((p) => p[0]).slice(0, 2).join("");
  return <span aria-hidden style={{ width: size, height: size }} className="grid shrink-0 place-items-center rounded-full bg-primary-soft text-[13px] font-semibold text-ink">{t}</span>;
}
