import type { NextRequest } from "next/server";
import { db, newId } from "@/lib/live/db";
import { currentUser, fail, guard, json } from "@/lib/live/auth";

/** Registers this phone's public key. A new phone replaces the old one, so only one phone can mark a student at a time. */
export function POST(req: NextRequest) {
  return guard(async () => {
    const me = await currentUser(req, "student");
    if (!me) return fail("Sign in first.", 401);
    const { name, jwk } = (await req.json()) as { name?: string; jwk?: JsonWebKey };
    if (!jwk || jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y || "d" in jwk) return fail("That is not a valid device key.");
    const q = await db();
    const id = newId();
    await q(`update live_devices set active = false where user_id = $1`, [me.id]);
    await q(`insert into live_devices (id, user_id, name, jwk) values ($1, $2, $3, $4)`, [id, me.id, String(name || "Phone").slice(0, 60), JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y })]);
    return json({ id });
  });
}
