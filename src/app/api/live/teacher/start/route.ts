import type { NextRequest } from "next/server";
import { newId } from "@/lib/live/db";
import { fail, guard, json } from "@/lib/live/auth";
import { teacher, teacherState } from "@/lib/live/teacher";
import { SUBJECTS } from "@/lib/live/shared";

/** Opens attendance for one class. Any class the teacher left open is closed first. */
export function POST(req: NextRequest) {
  return guard(async () => {
    const t = await teacher(req);
    if (!t) return fail("Sign in first.", 401);
    const { subjectId, minutes } = (await req.json()) as { subjectId?: string; minutes?: number };
    const sub = SUBJECTS.find((s) => s.id === subjectId);
    if (!sub) return fail("Choose a subject.");
    const mins = Math.min(60, Math.max(2, Math.round(Number(minutes) || 10)));
    await t.q(`update live_sessions set closed = true where not closed`);
    await t.q(`insert into live_sessions (id, teacher_id, subject, room, closes_at) values ($1, $2, $3, $4, now() + make_interval(mins => $5))`, [newId(), t.me.id, sub.name, sub.room, mins]);
    return json(await teacherState(t));
  });
}
