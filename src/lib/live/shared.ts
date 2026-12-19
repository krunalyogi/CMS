/** Shared by the phones and the server: what a live QR code contains and how it is signed. */
export type LiveRole = "student" | "teacher";

export const QR_PREFIX = "GV1.";
export const CHALLENGE_SECONDS = 20;
export const QR_REFRESH_SECONDS = 15;
export const MANUAL_REASONS = ["Phone not available", "Network or app problem", "QR code not working", "Other"] as const;

export const SUBJECTS = [
  { id: "ds", name: "Data Structures", room: "B-204" },
  { id: "os", name: "Operating Systems", room: "B-204" },
  { id: "cn", name: "Computer Networks", room: "B-204" },
  { id: "dbms", name: "Database Management", room: "LAB-3" },
] as const;
export const SECTION = "CSE, Sem 5, A";

export type QrBody = { s: string; u: string; d: string; n: string; t: number };
export type QrPayload = QrBody & { sig: string };

/** The exact text the device key signs. Order is fixed so both sides build the same string. */
export const signedText = (b: QrBody) => `gunivan-live|${b.s}|${b.u}|${b.d}|${b.n}|${b.t}`;

const b64urlEncode = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlDecode = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));

export const encodeQr = (p: QrPayload) => QR_PREFIX + b64urlEncode(JSON.stringify(p));
export function decodeQr(text: string): QrPayload | null {
  if (!text.startsWith(QR_PREFIX)) return null;
  try {
    const p = JSON.parse(b64urlDecode(text.slice(QR_PREFIX.length))) as QrPayload;
    if ([p.s, p.u, p.d, p.n, p.sig].every((x) => typeof x === "string") && typeof p.t === "number") return p;
  } catch {
    /* not ours */
  }
  return null;
}

export type StudentState = {
  me: { id: string; name: string; roll: string };
  device: { id: string; name: string; createdAt: string } | null;
  session: { id: string; subject: string; room: string; teacher: string; closesAt: string } | null;
  record: { status: "PRESENT"; method: "QR" | "MANUAL"; reason: string | null; at: string } | null;
};
export type RosterRow = { id: string; name: string; roll: string; hasDevice: boolean; status: "PRESENT" | null; method: "QR" | "MANUAL" | null; reason: string | null; at: string | null };
export type TeacherState = {
  me: { id: string; name: string };
  session: { id: string; subject: string; room: string; openedAt: string; closesAt: string; closed: boolean } | null;
  roster: RosterRow[];
};
