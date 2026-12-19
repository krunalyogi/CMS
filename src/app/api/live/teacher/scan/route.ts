import type { NextRequest } from "next/server";
import { fail, guard, json } from "@/lib/live/auth";
import { teacher } from "@/lib/live/teacher";
import { decodeQr, signedText } from "@/lib/live/shared";
import { verifySignature } from "@/lib/live/verify";

/**
 * Checks a scanned code: it must be for this open class, carry an unused one-time number issued to that
 * student in the last few seconds, and be signed by the phone that student registered.
 */
export function POST(req: NextRequest) {
  return guard(async () => {
    const t = await teacher(req);
    if (!t) return fail("Sign in first.", 401);
    const { code } = (await req.json()) as { code?: string };
    const p = decodeQr(String(code ?? ""));
    if (!p) return fail("This is not a Gunivan attendance code.", 422);
    const ses = (await t.q<{ id: string; local_id: string; section_id: string }>(`select id, local_id, section_id from live_sessions where id = $1 and teacher_id = $2 and not closed and closes_at > now()`, [p.s, t.me.id])).rows[0];
    if (!ses) return fail("This code is for a different or closed class.", 422);
    const student = (await t.q<{ name: string; section_id: string }>(`select name, section_id from live_users where id = $1 and role = 'student'`, [p.u])).rows[0];
    if (!student) return fail("Unknown student.", 422);
    if (student.section_id !== ses.section_id) return fail(`${student.name} is not in this class's section.`, 422);
    const who = { studentId: p.u, name: student.name, localId: ses.local_id };
    const dev = (await t.q<{ jwk: JsonWebKey | string }>(`select jwk from live_devices where id = $1 and user_id = $2 and active`, [p.d, p.u])).rows[0];
    if (!dev) return fail(`${student.name}: this phone is not the one registered for this student.`, 422);
    const jwk = typeof dev.jwk === "string" ? (JSON.parse(dev.jwk) as JsonWebKey) : dev.jwk;
    if (!(await verifySignature(jwk, signedText(p), p.sig))) return fail(`${student.name}: the code's signature does not match the registered phone.`, 422);
    const used = await t.q<{ nonce: string }>(
      `update live_challenges set used = true where nonce = $1 and user_id = $2 and session_id = $3 and not used and expires_at > now() returning nonce`,
      [p.n, p.u, p.s],
    );
    if (!used.rows.length) {
      const already = (await t.q(`select 1 from live_records where session_id = $1 and user_id = $2`, [p.s, p.u])).rows.length;
      return already ? json({ ok: true, already: true, ...who }) : fail(`${student.name}: this code has expired or was already used. Ask them to show the new one.`, 422);
    }
    const ins = await t.q(`insert into live_records (session_id, user_id, method, marked_by) values ($1, $2, 'QR', $3) on conflict do nothing returning user_id`, [p.s, p.u, t.me.id]);
    return json({ ok: true, already: ins.rows.length === 0, ...who });
  });
}
