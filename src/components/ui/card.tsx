import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import type { LucideProps } from "lucide-react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Card({ children, className, as: Tag = "section", label }: { children: ReactNode; className?: string; as?: "section" | "div"; label?: string }) {
  return (
    <Tag aria-label={label} className={cx("min-w-0 rounded-xl border border-line bg-surface p-5", className)}>
      {children}
    </Tag>
  );
}

export function CardHeader({ title, href, action }: { title: string; href?: string; action?: string }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="text-[14px] font-semibold">{title}</h2>
      {href ? (
        <Link href={href} className="text-[13px] font-medium text-link hover:underline">
          {action ?? "View all"}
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

/** Use inside <StatGrid>: cells share one frame separated by hairlines, so a row of numbers reads as one summary. */
export function StatCard({ icon: Icon, label, value, note, tone = "blue" }: { icon: ComponentType<LucideProps>; label: string; value: ReactNode; note?: string; tone?: Tone }) {
  return (
    <div className="min-w-0 bg-surface px-5 py-4">
      <p className="flex items-center gap-1.5 text-[13px] text-muted"><Icon aria-hidden className="size-3.5" />{label}</p>
      <p className="mt-1.5 text-[28px] font-semibold leading-9 tracking-tight tabular-nums">{value}</p>
      {note ? <p className={cx("truncate text-[12.5px]", tone === "red" ? "font-medium text-bad" : tone === "amber" ? "font-medium text-warn" : "text-muted")}>{note}</p> : null}
    </div>
  );
}

export function StatGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line", className)}>{children}</div>;
}

/** Status as coloured text with a dot; no pastel pill. */
export function Badge({ children, tone = "blue" }: { children: ReactNode; tone?: Tone | "gray" }) {
  const c = { blue: "text-link", green: "text-good", violet: "text-violet", amber: "text-warn", red: "text-bad", gray: "text-muted" }[tone];
  return <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium", c)}><span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />{children}</span>;
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[24px] font-semibold leading-8 tracking-tight">{title}</h1>
        {subtitle ? <p className="mt-0.5 text-muted">{subtitle}</p> : null}
      </div>
      {children}
    </header>
  );
}

export function gradeTone(g: string): Tone {
  return g.startsWith("A") ? "green" : g.startsWith("B") ? "blue" : "amber";
}
