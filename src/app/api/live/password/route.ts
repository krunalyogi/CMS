import type { NextRequest } from "next/server";
import { db, hashPassword } from "@/lib/live/db";
import { checkPassword, currentUser, fail, guard, json } from "@/lib/live/auth";

/** Keeps the attendance server's password in step when someone changes it on the Profile page. */
export function POST(req: NextRequest) {
  return guard(async () => {
    const { role, current, next } = (await req.json()) as { role?: string; current?: string; next?: string };
    if (role !== "student" && role !== "teacher") return json({ ok: true });
    const me = await currentUser(req, role);
    if (!me) return fail("Sign in again to update your QR check-in password.", 401);
    if (String(next ?? "").length < 10) return fail("Use at least 10 characters.");
    const q = await db();
    const stored = (await q<{ pass: string }>(`select pass from live_users where id = $1`, [me.id])).rows[0]?.pass ?? "";
    if (!checkPassword(String(current ?? ""), stored)) return fail("Your current password does not match the one on the attendance server.");
    await q(`update live_users set pass = $2 where id = $1`, [me.id, hashPassword(String(next))]);
    return json({ ok: true });
  });
}
