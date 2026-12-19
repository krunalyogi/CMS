import type { NextRequest } from "next/server";
import { fail, guard, json } from "@/lib/live/auth";
import { teacher, teacherState } from "@/lib/live/teacher";

export function POST(req: NextRequest) {
  return guard(async () => {
    const t = await teacher(req);
    if (!t) return fail("Sign in first.", 401);
    await t.q(`update live_sessions set closed = true where teacher_id = $1 and not closed`, [t.me.id]);
    return json(await teacherState(t));
  });
}
