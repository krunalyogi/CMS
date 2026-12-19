import type { NextRequest } from "next/server";
import { fail, guard, json } from "@/lib/live/auth";
import { teacher, teacherState } from "@/lib/live/teacher";

/** Clears classes and marks so the demo can be shown again. Registered phones are kept. */
export function POST(req: NextRequest) {
  return guard(async () => {
    const t = await teacher(req);
    if (!t) return fail("Sign in first.", 401);
    await t.q(`delete from live_records`);
    await t.q(`delete from live_challenges`);
    await t.q(`delete from live_sessions`);
    return json(await teacherState(t));
  });
}
