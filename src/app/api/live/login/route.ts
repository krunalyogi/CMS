import type { NextRequest } from "next/server";
import { db } from "@/lib/live/db";
import { checkPassword, cookieName, cookieOptions, fail, guard, json, makeToken } from "@/lib/live/auth";

export function POST(req: NextRequest) {
  return guard(async () => {
    const { email, password, role } = (await req.json()) as { email?: string; password?: string; role?: string };
    if (role !== "student" && role !== "teacher") return fail("Choose student or teacher.");
    const q = await db();
    const { rows } = await q<{ id: string; pass: string; role: string }>(`select id, pass, role from live_users where lower(email) = lower($1)`, [String(email ?? "").trim()]);
    const u = rows[0];
    if (!u || u.role !== role || !checkPassword(String(password ?? ""), u.pass)) return fail("Invalid email or password.", 401);
    const res = json({ ok: true });
    res.headers.append("Set-Cookie", `${cookieName(role)}=${makeToken(u.id)}; Path=/; Max-Age=${cookieOptions.maxAge}; HttpOnly; SameSite=Lax${cookieOptions.secure ? "; Secure" : ""}`);
    return res;
  });
}
