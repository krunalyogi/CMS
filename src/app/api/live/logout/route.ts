import type { NextRequest } from "next/server";
import { cookieName, json } from "@/lib/live/auth";

export async function POST(req: NextRequest) {
  const { role } = (await req.json().catch(() => ({}))) as { role?: string };
  const res = json({ ok: true });
  if (role === "student" || role === "teacher") res.headers.append("Set-Cookie", `${cookieName(role)}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`);
  return res;
}
