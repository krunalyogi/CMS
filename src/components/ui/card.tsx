import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ComponentType, CSSProperties, ReactNode } from "react";
import type { LucideProps } from "lucide-react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
/** Stagger index for the entrance animation (`.rise` reads --i). */
export const stagger = (i: number): CSSProperties => ({ "--i": i }) as CSSProperties;

export function Card({ children, className, as: Tag = "section", label, i }: { children: ReactNode; className?: string; as?: "section" | "div"; label?: string; i?: number }) {
  return (
    <Tag aria-label={label} style={i === undefined ? undefined : stagger(i)} className={cx("min-w-0 rounded-[20px] border border-line/70 bg-surface p-5 shadow-card", i !== undefined && "rise", className)}>
      {children}
    </Tag>
  );
}

export function CardHeader({ title, href, action }: { title: string; href?: string; action?: string }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="text-[16px] font-semibold">{title}</h2>
      {href ? (
        <Link href={href} className="inline-flex items-center gap-1 text-[13px] font-semibold text-link hover:underline">
          {action ?? "View all"}
          <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      ) : null}
    </div>
  );
}

const TONE = {
  blue: "bg-primary-soft text-link",
  green: "bg-good-soft text-good",
  violet: "bg-violet-soft text-violet",
  amber: "bg-warn-soft text-warn",
  red: "bg-bad-soft text-bad",
} as const;
export type Tone = keyof typeof TONE;
export const TONES = TONE;

export function IconTile({ icon: Icon, tone = "blue", size = "md" }: { icon: ComponentType<LucideProps>; tone?: Tone; size?: "sm" | "md" | "lg" }) {
  return (
    <span className={cx("grid shrink-0 place-items-center", TONE[tone], size === "lg" ? "size-14 rounded-2xl" : size === "sm" ? "size-9 rounded-xl" : "size-11 rounded-xl")}>
      <Icon aria-hidden className={size === "lg" ? "size-7" : size === "sm" ? "size-[18px]" : "size-[22px]" } />
    </span>
  );
}

export function StatCard({ icon, label, value, note, tone = "blue", href, i }: { icon: ComponentType<LucideProps>; label: string; value: ReactNode; note?: string; tone?: Tone; href?: string; i?: number }) {
  const body = (
    <>
      <IconTile icon={icon} tone={tone} />
      <div className="mt-3 min-w-0">
        <p className="text-[13px] text-muted">{label}</p>
        <p className="text-[28px] font-semibold leading-9 tabular-nums">{value}</p>
        {note ? <p className={cx("truncate text-xs font-medium", tone === "red" ? "text-bad" : tone === "amber" ? "text-warn" : "text-muted")}>{note}</p> : null}
      </div>
    </>
  );
  const cls = "flex min-w-0 flex-col rounded-[20px] border border-line/70 bg-surface p-4 shadow-card";
  if (href) {
    return <Link href={href} style={i === undefined ? undefined : stagger(i)} className={cx(cls, "lift", i !== undefined && "rise")}>{body}</Link>;
  }
  return <div style={i === undefined ? undefined : stagger(i)} className={cx(cls, i !== undefined && "rise")}>{body}</div>;
}

/** Greeting banner at the top of every dashboard: what is going on today and the one thing to do next. */
export function Hero({ eyebrow, title, children, visual }: { eyebrow: string; title: string; children?: ReactNode; visual?: ReactNode }) {
  return (
    <section aria-label="Welcome" className="rise relative overflow-hidden rounded-[24px] border border-line/70 bg-primary-soft p-6 sm:p-8">
      <svg aria-hidden className="pointer-events-none absolute -right-10 -top-10 size-64 text-primary/10" viewBox="0 0 200 200" fill="none" stroke="currentColor" strokeWidth="14">
        <circle cx="100" cy="100" r="40" /><circle cx="100" cy="100" r="70" /><circle cx="100" cy="100" r="98" />
      </svg>
      <div className="relative flex flex-wrap items-center justify-between gap-6">
        <div className="min-w-0 max-w-md">
          <p className="text-[13px] font-semibold uppercase tracking-wide text-link">{eyebrow}</p>
          <h1 className="mt-1 text-[26px] font-semibold leading-8 sm:text-[30px] sm:leading-9">{title}</h1>
          <div className="mt-2 space-y-4 text-[15px] text-muted">{children}</div>
        </div>
        {visual ? <div className="shrink-0">{visual}</div> : null}
      </div>
    </section>
  );
}

export function Badge({ children, tone = "blue" }: { children: ReactNode; tone?: Tone | "gray" }) {
  return <span className={cx("inline-flex items-center rounded-lg px-2 py-0.5 text-xs font-semibold", tone === "gray" ? "bg-canvas text-muted" : TONE[tone])}>{children}</span>;
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <header className="rise flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[24px] font-semibold leading-8">{title}</h1>
        {subtitle ? <p className="text-muted">{subtitle}</p> : null}
      </div>
      {children}
    </header>
  );
}

export function gradeTone(g: string): Tone {
  return g.startsWith("A") ? "green" : g.startsWith("B") ? "blue" : "amber";
}
