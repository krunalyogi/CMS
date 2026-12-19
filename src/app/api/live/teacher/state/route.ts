import type { NextRequest } from "next/server";
import { fail, guard, json } from "@/lib/live/auth";
import { register, teacher } from "@/lib/live/teacher";

export function GET(req: NextRequest) {
  return guard(async () => {
    const t = await teacher(req);
    if (!t) return fail("Sign in first.", 401);
    return json(await register(t, req.nextUrl.searchParams.get("class") ?? ""));
  });
}
