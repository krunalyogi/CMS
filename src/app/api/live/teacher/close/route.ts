import type { NextRequest } from "next/server";
import { fail, guard, json } from "@/lib/live/auth";
import { register, teacher } from "@/lib/live/teacher";

export function POST(req: NextRequest) {
  return guard(async () => {
    const t = await teacher(req);
    if (!t) return fail("Sign in first.", 401);
    const { localId } = (await req.json()) as { localId?: string };
    await t.q(`update live_sessions set closed = true where teacher_id = $1 and local_id = $2 and not closed`, [t.me.id, localId ?? ""]);
    return json(await register(t, localId ?? ""));
  });
}
