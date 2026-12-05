import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import type { LucideProps } from "lucide-react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Card({ children, className, as: Tag = "section", label }: { children: ReactNode; className?: string; as?: "section" | "div"; label?: string }) {
  return (
    <Tag aria-label={label} className={cx("min-w-0 rounded-2xl border border-line bg-surface p-5 shadow-card", className)}>
      {children}
    </Tag>
  );
}

export function CardHeader({ title, href, action }: { title: string; href?: string; action?: string }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {href ? (
        <Link href={href} className="text-[13px] font-medium text-primary hover:underline">
          {action ?? "View all"}
        </Link>
      ) : null}
    </div>
  );
}

const TONE = {
  blue: "bg-primary-soft text-primary",
  green: "bg-good-soft text-good",
  violet: "bg-violet-soft text-violet",
  amber: "bg-warn-soft text-warn",
  red: "bg-bad-soft text-bad",
} as const;
export type Tone = keyof typeof TONE;

export function StatCard({ icon: Icon, label, value, note, tone = "blue" }: { icon: ComponentType<LucideProps>; label: string; value: ReactNode; note?: string; tone?: Tone }) {
  return (
    <Card as="div" className="flex items-center gap-4 p-4">
      <span className={cx("grid size-12 shrink-0 place-items-center rounded-xl", TONE[tone])}>
        <Icon aria-hidden className="size-6" />
      </span>
      <div className="min-w-0">
        <p className="text-[13px] text-muted">{label}</p>
        <p className="text-2xl font-semibold leading-8 tabular-nums">{value}</p>
        {note ? <p className={cx("truncate text-xs font-medium", tone === "red" ? "text-bad" : tone === "amber" ? "text-warn" : "text-good")}>{note}</p> : null}
      </div>
    </Card>
  );
}

export function Badge({ children, tone = "blue" }: { children: ReactNode; tone?: Tone | "gray" }) {
  return <span className={cx("inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold", tone === "gray" ? "bg-canvas text-muted" : TONE[tone])}>{children}</span>;
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[22px] font-semibold leading-8">{title}</h1>
        {subtitle ? <p className="text-muted">{subtitle}</p> : null}
      </div>
      {children}
    </header>
  );
}

export function gradeTone(g: string): Tone {
  return g.startsWith("A") ? "green" : g.startsWith("B") ? "blue" : "amber";
}
