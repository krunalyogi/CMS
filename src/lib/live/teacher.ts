import type { NextRequest } from "next/server";
import { db } from "./db";
import { currentUser } from "./auth";
import type { LiveRegister } from "./shared";

export async function teacher(req: NextRequest) {
  const me = await currentUser(req, "teacher");
  return me ? { me, q: await db() } : null;
}
type T = NonNullable<Awaited<ReturnType<typeof teacher>>>;

/** The server copy of one portal class (by the portal's session id) and who has checked in. */
export async function register(t: T, localId: string): Promise<LiveRegister> {
  const s = (await t.q<{ id: string; local_id: string; closes_at: Date; closed: boolean }>(
    `select id, local_id, closes_at, (closed or closes_at <= now()) as closed from live_sessions where teacher_id = $1 and local_id = $2 order by opened_at desc limit 1`,
    [t.me.id, localId],
  )).rows[0];
  if (!s) return { session: null, records: [] };
  const recs = (await t.q<{ user_id: string; method: "QR" | "MANUAL"; at: Date }>(`select user_id, method, at from live_records where session_id = $1`, [s.id])).rows;
  return {
    session: { id: s.id, localId: s.local_id, closesAt: new Date(s.closes_at).toISOString(), closed: s.closed },
    records: recs.map((r) => ({ studentId: r.user_id, method: r.method, at: new Date(r.at).toISOString() })),
  };
}

export async function openSessionFor(t: T, localId: string) {
  return (await t.q<{ id: string; section_id: string }>(
    `select id, section_id from live_sessions where teacher_id = $1 and local_id = $2 and not closed and closes_at > now() order by opened_at desc limit 1`,
    [t.me.id, localId],
  )).rows[0];
}
