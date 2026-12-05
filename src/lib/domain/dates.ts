/** Dates are ISO calendar strings (YYYY-MM-DD); the demo "now" is a fixed instant so every screen agrees. */
export const DEMO_NOW = "2026-12-03T09:10:00+05:30";
export const DEMO_TODAY = "2026-12-03";

export const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** 0 = Monday … 6 = Sunday */
export const weekday = (iso: string) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
export const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const overlaps = (aS: string, aE: string, bS: string, bE: string) => toMin(aS) < toMin(bE) && toMin(bS) < toMin(aE);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const fmtDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
export const fmtShort = (iso: string) => `${DAYS[weekday(iso)]}, ${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
export const fmtDateTime = (iso: string) => `${fmtDate(iso.slice(0, 10))}, ${iso.slice(11, 16)}`;
export const dayName = (i: number) => DAYS[i]!;
