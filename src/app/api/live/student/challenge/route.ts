import type { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/live/db";
import { currentUser, fail, guard, json } from "@/lib/live/auth";
import { CHALLENGE_SECONDS } from "@/lib/live/shared";

/** A one-time number the phone must sign. It expires in seconds, so a screenshot of the QR is useless. */
export function POST(req: NextRequest) {
  return guard(async () => {
    const me = await currentUser(req, "student");
    if (!me) return fail("Sign in first.", 401);
    const { sessionId } = (await req.json()) as { sessionId?: string };
    const q = await db();
    const open = (await q(`select 1 from live_sessions s join live_users u on u.id = $2 and u.section_id = s.section_id where s.id = $1 and not s.closed and s.closes_at > now()`, [sessionId, me.id])).rows.length;
    if (!open) return fail("Attendance for this class is closed.", 409);
    const nonce = randomBytes(12).toString("base64url");
    await q(`delete from live_challenges where expires_at < now() - interval '5 minutes'`);
    await q(`insert into live_challenges (nonce, user_id, session_id, expires_at) values ($1, $2, $3, now() + make_interval(secs => $4))`, [nonce, me.id, sessionId, CHALLENGE_SECONDS]);
    return json({ nonce, seconds: CHALLENGE_SECONDS });
  });
}
