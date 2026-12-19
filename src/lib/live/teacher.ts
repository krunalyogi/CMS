import type { NextRequest } from "next/server";
import { db } from "./db";
import { currentUser } from "./auth";
import type { TeacherState } from "./shared";

export async function teacher(req: NextRequest) {
  const me = await currentUser(req, "teacher");
  return me ? { me, q: await db() } : null;
}

/** The teacher's latest class (open or just closed) and every student in the section with their mark. */
export async function teacherState(t: NonNullable<Awaited<ReturnType<typeof teacher>>>): Promise<TeacherState> {
  const { me, q } = t;
  const ses = (await q<{ id: string; subject: string; room: string; opened_at: Date; closes_at: Date; closed: boolean }>(
    `select id, subject, room, opened_at, closes_at, (closed or closes_at <= now()) as closed from live_sessions where teacher_id = $1 order by opened_at desc limit 1`,
    [me.id],
  )).rows[0];
  const roster = (await q<{ id: string; name: string; roll: string; has_device: boolean; method: "QR" | "MANUAL" | null; reason: string | null; at: Date | null }>(
    `select u.id, u.name, u.roll, exists(select 1 from live_devices d where d.user_id = u.id and d.active) as has_device, r.method, r.reason, r.at
       from live_users u left join live_records r on r.user_id = u.id and r.session_id = $1
      where u.role = 'student' order by u.roll`,
    [ses?.id ?? ""],
  )).rows;
  return {
    me: { id: me.id, name: me.name },
    session: ses ? { id: ses.id, subject: ses.subject, room: ses.room, openedAt: new Date(ses.opened_at).toISOString(), closesAt: new Date(ses.closes_at).toISOString(), closed: ses.closed } : null,
    roster: roster.map((r) => ({ id: r.id, name: r.name, roll: r.roll, hasDevice: r.has_device, status: r.method ? "PRESENT" : null, method: r.method, reason: r.reason, at: r.at ? new Date(r.at).toISOString() : null })),
  };
}
