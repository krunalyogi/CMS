"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { cx } from "./card";

/** 0 → 1 over `ms` with ease-out, driven by requestAnimationFrame so the arc and the number move together. */
function useProgress(ms = 1000, delay = 120) {
  const [p, setP] = useState(0);
  useEffect(() => {
    const instant = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const t0 = performance.now() + (instant ? -ms : delay);
    const tick = (now: number) => {
      const x = Math.min(1, Math.max(0, (now - t0) / ms));
      setP(1 - Math.pow(1 - x, 3));
      if (x < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ms, delay]);
  return p;
}

/** Counts the leading number of a label ("91%") up with the arc; other labels show as they are. */
function countUp(label: string, p: number) {
  const m = /^(\d+(?:\.\d+)?)(.*)$/.exec(label);
  if (!m) return label;
  const n = Number(m[1]);
  return `${m[1].includes(".") ? (n * p).toFixed(1) : Math.round(n * p)}${m[2]}`;
}

/** Ring chart. One continuous sweep fills the segments in order; the centre label carries the number. */
export function Donut({ segments, centre, sub, size = 168 }: { segments: { label: string; value: number; color: string }[]; centre: string; sub: string; size?: number }) {
  const p = useProgress();
  const total = segments.reduce((s, x) => s + x.value, 0);
  const r = 52;
  const c = 2 * Math.PI * r;
  const gap = segments.length > 1 ? 14 : 0;
  const arcs = segments.map((s, i) => ({ ...s, len: (s.value / total) * c, start: segments.slice(0, i).reduce((n, x) => n + (x.value / total) * c, 0) }));
  const swept = p * c;
  return (
    <svg viewBox="0 0 140 140" width={size} height={size} role="img" aria-label={`${centre} ${sub}. ${segments.map((s) => `${s.label} ${s.value}%`).join(", ")}`}>
      <circle cx="70" cy="70" r={r} fill="none" stroke="var(--c-line)" strokeWidth="14" />
      <g transform="rotate(-90 70 70)">
        {arcs.map((s) => {
          const shown = Math.min(Math.max(swept - s.start, 0), Math.max(s.len - gap, 0));
          if (shown <= 0.5) return null;
          return <circle key={s.label} cx="70" cy="70" r={r} fill="none" stroke={s.color} strokeWidth="14" strokeLinecap="round" strokeDasharray={`${shown} ${c}`} strokeDashoffset={-(s.start + gap / 2)} />;
        })}
      </g>
      <text x="70" y="68" textAnchor="middle" className="fill-ink text-[22px] font-semibold tabular-nums">{countUp(centre, p)}</text>
      <text x="70" y="86" textAnchor="middle" className="fill-muted text-[9px]">{sub}</text>
    </svg>
  );
}

export function Bar({ value, tone = "blue", label, i = 0 }: { value: number; tone?: "blue" | "green" | "amber" | "red"; label: string; i?: number }) {
  const color = { blue: "bg-primary", green: "bg-primary", amber: "bg-warn", red: "bg-bad" }[tone];
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} className="h-1.5 w-full overflow-hidden rounded-full bg-raised">
      <div className={cx("h-full rounded-full", color)} style={{ width: `${Math.min(100, value)}%`, "--i": i } as CSSProperties} />
    </div>
  );
}

export const attendanceTone = (pct: number) => (pct >= 85 ? "green" : pct >= 75 ? "amber" : "red") as "green" | "amber" | "red";

export function Trend({ points, labels }: { points: number[]; labels: string[] }) {
  const w = 560, h = 160, pad = 24;
  const min = 70, max = 100;
  const x = (i: number) => pad + (i * (w - pad * 2)) / (points.length - 1);
  const y = (v: number) => h - pad - ((v - min) / (max - min)) * (h - pad * 2);
  const d = points.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h + 8}`} className="w-full" role="img" aria-label={`Average attendance by month, ${labels[0]} to ${labels.at(-1)}, between ${Math.min(...points)}% and ${Math.max(...points)}%`}>
      {[75, 85, 95].map((g) => (
        <g key={g}>
          <line x1={pad} x2={w - pad} y1={y(g)} y2={y(g)} stroke="var(--c-line)" />
          <text x={0} y={y(g) + 3} className="fill-muted text-[9px]">{g}%</text>
        </g>
      ))}
      <path d={`${d} L${x(points.length - 1)},${h - pad} L${x(0)},${h - pad} Z`} fill="var(--c-primary)" opacity="0.1" />
      <path d={d} fill="none" stroke="var(--c-primary)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {points.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="3" fill="var(--c-surface)" stroke="var(--c-primary)" strokeWidth="2" />)}
      {labels.map((l, i) => (i % 2 === 0 ? <text key={l} x={x(i)} y={h + 4} textAnchor="middle" className="fill-muted text-[9px]">{l}</text> : null))}
    </svg>
  );
}

/** Single-value progress ring; the number in the centre carries the meaning, colour only reinforces it. */
export function Ring({ value, label, size = 120, sub }: { value: number | null; label: string; size?: number; sub?: string }) {
  const p = useProgress();
  const r = 52;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value ?? 0));
  const shown = (v / 100) * c * p;
  return (
    <svg viewBox="0 0 140 140" width={size} height={size} role="img" aria-label={`${label}: ${value === null ? "no data" : `${Math.round(v)}%`}`}>
      <circle cx="70" cy="70" r={r} fill="none" stroke="var(--c-line)" strokeWidth="14" />
      {value === null || shown <= 0.5 ? null : (
        <g transform="rotate(-90 70 70)">
          <circle cx="70" cy="70" r={r} fill="none" stroke="var(--c-chart-a)" strokeWidth="14" strokeLinecap="round" strokeDasharray={`${shown} ${c}`} />
        </g>
      )}
      <text x="70" y={sub ? 68 : 77} textAnchor="middle" className="fill-ink text-[28px] font-semibold tabular-nums">{value === null ? "—" : `${Math.round(v * p)}%`}</text>
      {sub ? <text x="70" y="88" textAnchor="middle" className="fill-muted text-[10px]">{sub}</text> : null}
    </svg>
  );
}
