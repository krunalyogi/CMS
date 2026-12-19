import type { NextRequest } from "next/server";
import { fail, guard, json } from "@/lib/live/auth";
import { teacher, teacherState } from "@/lib/live/teacher";
import { MANUAL_REASONS } from "@/lib/live/shared";

/** Marks a student present by hand. A reason is required and is kept with the mark. */
export function POST(req: NextRequest) {
  return guard(async () => {
    const t = await teacher(req);
    if (!t) return fail("Sign in first.", 401);
    const { studentId, reason, undo } = (await req.json()) as { studentId?: string; reason?: string; undo?: boolean };
    const ses = (await t.q<{ id: string }>(`select id from live_sessions where teacher_id = $1 and not closed and closes_at > now() order by opened_at desc limit 1`, [t.me.id])).rows[0];
    if (!ses) return fail("Attendance is closed. Start a class first.", 409);
    if (undo) {
      await t.q(`delete from live_records where session_id = $1 and user_id = $2`, [ses.id, studentId]);
      return json(await teacherState(t));
    }
    if (!reason || !(MANUAL_REASONS as readonly string[]).includes(reason)) return fail("Choose why this student is being marked by hand.");
    const ok = (await t.q(`select 1 from live_users where id = $1 and role = 'student'`, [studentId])).rows.length;
    if (!ok) return fail("That student is not in this class.");
    await t.q(`insert into live_records (session_id, user_id, method, reason, marked_by) values ($1, $2, 'MANUAL', $3, $4) on conflict do nothing`, [ses.id, studentId, reason, t.me.id]);
    return json(await teacherState(t));
  });
}
