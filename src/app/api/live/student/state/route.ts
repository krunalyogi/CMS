import type { NextRequest } from "next/server";
import { db } from "@/lib/live/db";
import { currentUser, fail, guard, json } from "@/lib/live/auth";
import type { StudentState } from "@/lib/live/shared";

export function GET(req: NextRequest) {
  return guard(async () => {
    const me = await currentUser(req, "student");
    if (!me) return fail("Sign in first.", 401);
    const q = await db();
    const dev = (await q<{ id: string; name: string; created_at: Date }>(`select id, name, created_at from live_devices where user_id = $1 and active order by created_at desc limit 1`, [me.id])).rows[0];
    const section = (await q<{ section_id: string }>(`select section_id from live_users where id = $1`, [me.id])).rows[0]?.section_id ?? "";
    const ses = (await q<{ id: string; local_id: string; subject: string; room: string; teacher: string; closes_at: Date }>(
      `select s.id, s.local_id, s.subject, s.room, u.name as teacher, s.closes_at from live_sessions s join live_users u on u.id = s.teacher_id
        where s.section_id = $1 and not s.closed and s.closes_at > now() order by s.opened_at desc limit 1`,
      [section],
    )).rows[0];
    const rec = ses ? (await q<{ method: "QR" | "MANUAL"; reason: string | null; at: Date }>(`select method, reason, at from live_records where session_id = $1 and user_id = $2`, [ses.id, me.id])).rows[0] : undefined;
    const body: StudentState = {
      me: { id: me.id, name: me.name, roll: me.roll },
      device: dev ? { id: dev.id, name: dev.name, createdAt: new Date(dev.created_at).toISOString() } : null,
      session: ses ? { id: ses.id, localId: ses.local_id, subject: ses.subject, room: ses.room, teacher: ses.teacher, closesAt: new Date(ses.closes_at).toISOString() } : null,
      record: rec ? { status: "PRESENT", method: rec.method, reason: rec.reason, at: new Date(rec.at).toISOString() } : null,
    };
    return json(body);
  });
}
