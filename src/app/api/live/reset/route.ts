import type { NextRequest } from "next/server";
import { db, hashPassword } from "@/lib/live/db";
import { currentUser, guard, json } from "@/lib/live/auth";
import { DEMO_PASSWORD } from "@/lib/domain/seed";

/**
 * "Reset demo data" on a phone also resets that person on the attendance server:
 * a teacher's classes and their check-ins are removed, and the password goes back to the demo one.
 * Registered phones are kept, so students do not have to register again.
 */
export function POST(req: NextRequest) {
  return guard(async () => {
    const q = await db();
    for (const role of ["teacher", "student"] as const) {
      const me = await currentUser(req, role);
      if (!me) continue;
      if (role === "teacher") {
        await q(`delete from live_records where session_id in (select id from live_sessions where teacher_id = $1)`, [me.id]);
        await q(`delete from live_challenges where session_id in (select id from live_sessions where teacher_id = $1)`, [me.id]);
        await q(`delete from live_sessions where teacher_id = $1`, [me.id]);
      }
      await q(`update live_users set pass = $2 where id = $1`, [me.id, hashPassword(DEMO_PASSWORD)]);
    }
    return json({ ok: true });
  });
}
