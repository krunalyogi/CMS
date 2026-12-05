import { cx } from "./card";

/** Ring chart. The centre label carries the number, so colour is never the only signal. */
export function Donut({ segments, centre, sub, size = 168 }: { segments: { label: string; value: number; color: string }[]; centre: string; sub: string; size?: number }) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  const r = 52;
  const c = 2 * Math.PI * r;
  const arcs = segments.map((s, i) => ({ ...s, len: (s.value / total) * c, start: segments.slice(0, i).reduce((n, x) => n + (x.value / total) * c, 0) }));
  return (
    <svg viewBox="0 0 140 140" width={size} height={size} role="img" aria-label={`${centre} ${sub}. ${segments.map((s) => `${s.label} ${s.value}%`).join(", ")}`}>
      <g transform="rotate(-90 70 70)">
        {arcs.map((s) => (
          <circle key={s.label} cx="70" cy="70" r={r} fill="none" stroke={s.color} strokeWidth="16" strokeDasharray={`${Math.max(s.len - 2, 0)} ${c}`} strokeDashoffset={-s.start} />
        ))}
      </g>
      <text x="70" y="68" textAnchor="middle" className="fill-ink text-[22px] font-semibold">{centre}</text>
      <text x="70" y="86" textAnchor="middle" className="fill-muted text-[9px]">{sub}</text>
    </svg>
  );
}

export function Bar({ value, tone = "blue", label }: { value: number; tone?: "blue" | "green" | "amber" | "red"; label: string }) {
  const color = { blue: "bg-primary", green: "bg-good", amber: "bg-warn", red: "bg-bad" }[tone];
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} className="h-2 w-full overflow-hidden rounded-full bg-canvas">
      <div className={cx("h-full rounded-full", color)} style={{ width: `${Math.min(100, value)}%` }} />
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
          <line x1={pad} x2={w - pad} y1={y(g)} y2={y(g)} stroke="#e3e8f2" />
          <text x={0} y={y(g) + 3} className="fill-muted text-[9px]">{g}%</text>
        </g>
      ))}
      <path d={`${d} L${x(points.length - 1)},${h - pad} L${x(0)},${h - pad} Z`} fill="#1f55e0" opacity="0.08" />
      <path d={d} fill="none" stroke="#1f55e0" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {points.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="3" fill="#fff" stroke="#1f55e0" strokeWidth="2" />)}
      {labels.map((l, i) => (i % 2 === 0 ? <text key={l} x={x(i)} y={h + 4} textAnchor="middle" className="fill-muted text-[9px]">{l}</text> : null))}
    </svg>
  );
}
