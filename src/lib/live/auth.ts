import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";
import { connection, type NextRequest } from "next/server";
import { db } from "./db";
import type { LiveRole } from "./shared";

const secret = () => {
  const s = process.env.LIVE_SECRET;
  if (s) return s;
  if (process.env.VERCEL) throw new Error("LIVE_SECRET is not set.");
  return "gunivan-local-development-secret";
};
const DAYS = 7;
export const cookieName = (role: LiveRole) => `gv_live_${role}`;

export function checkPassword(pw: string, stored: string) {
  const [salt, hash] = stored.split(":");
  const a = Buffer.from(hash, "hex");
  const b = scryptSync(pw, salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
}

const sign = (v: string) => createHmac("sha256", secret()).update(v).digest("base64url");
/** Cookie value: userId.expiry.signature. Nothing secret is stored in it. */
export function makeToken(userId: string) {
  const v = `${userId}.${Date.now() + DAYS * 864e5}`;
  return `${v}.${sign(v)}`;
}
function readToken(token: string | undefined) {
  if (!token) return null;
  const i = token.lastIndexOf(".");
  const v = token.slice(0, i);
  const sig = token.slice(i + 1);
  const good = Buffer.from(sign(v));
  const got = Buffer.from(sig);
  if (good.length !== got.length || !timingSafeEqual(good, got)) return null;
  const [userId, exp] = v.split(".");
  return Number(exp) > Date.now() ? userId : null;
}
export const cookieOptions = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: DAYS * 86400 };

export type LiveUser = { id: string; role: LiveRole; name: string; roll: string; email: string };
export async function currentUser(req: NextRequest, role: LiveRole): Promise<LiveUser | null> {
  const id = readToken(req.cookies.get(cookieName(role))?.value);
  if (!id) return null;
  const q = await db();
  const { rows } = await q<LiveUser>(`select id, role, name, roll, email from live_users where id = $1 and role = $2`, [id, role]);
  return rows[0] ?? null;
}

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
export const fail = (message: string, status = 400) => json({ error: message }, status);

/** Runs a handler and turns unexpected errors (no database, bad JSON) into a readable message. */
export async function guard(fn: () => Promise<Response>) {
  await connection(); // always run at request time, never prerendered at build
  try {
    return await fn();
  } catch (e) {
    console.error("[live]", e);
    return fail(e instanceof Error && /DATABASE_URL|LIVE_SECRET/.test(e.message) ? e.message : "Something went wrong on the server. Try again.", 500);
  }
}
