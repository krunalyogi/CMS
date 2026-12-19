import type { NextRequest } from "next/server";
import { fail, guard, json } from "@/lib/live/auth";
import { openSessionFor, register, teacher } from "@/lib/live/teacher";
import { MANUAL_REASONS } from "@/lib/live/shared";

/** Mirrors a hand mark from the portal register, so the student's phone also shows it. */
export function POST(req: NextRequest) {
  return guard(async () => {
    const t = await teacher(req);
    if (!t) return fail("Sign in first.", 401);
    const { localId, studentId, reason, present } = (await req.json()) as { localId?: string; studentId?: string; reason?: string; present?: boolean };
    const ses = await openSessionFor(t, localId ?? "");
    if (!ses) return json(await register(t, localId ?? ""));
    if (!present) await t.q(`delete from live_records where session_id = $1 and user_id = $2`, [ses.id, studentId]);
    else {
      if (!reason || !(MANUAL_REASONS as readonly string[]).includes(reason)) return fail("Choose why this student is being marked by hand.");
      await t.q(`insert into live_records (session_id, user_id, method, reason, marked_by) select $1, id, 'MANUAL', $3, $4 from live_users where id = $2 and section_id = $5 on conflict do nothing`, [ses.id, studentId, reason, t.me.id, ses.section_id]);
    }
    return json(await register(t, localId ?? ""));
  });
}
