import type { NextRequest } from "next/server";
import { newId } from "@/lib/live/db";
import { fail, guard, json } from "@/lib/live/auth";
import { openSessionFor, register, teacher } from "@/lib/live/teacher";

/** Opens QR check-in on the server for a class the teacher started in the portal. Safe to call twice. */
export function POST(req: NextRequest) {
  return guard(async () => {
    const t = await teacher(req);
    if (!t) return fail("Sign in first.", 401);
    const b = (await req.json()) as { localId?: string; sectionId?: string; subject?: string; room?: string; minutes?: number };
    if (!b.localId || !b.sectionId || !b.subject) return fail("Class details are missing.");
    if (!(await openSessionFor(t, b.localId))) {
      const mins = Math.min(240, Math.max(10, Math.round(Number(b.minutes) || 60)));
      await t.q(`insert into live_sessions (id, teacher_id, local_id, section_id, subject, room, closes_at) values ($1,$2,$3,$4,$5,$6, now() + make_interval(mins => $7))`, [newId(), t.me.id, b.localId, b.sectionId, b.subject.slice(0, 80), String(b.room ?? "").slice(0, 30), mins]);
    }
    return json(await register(t, b.localId));
  });
}
