import { randomUUID, scryptSync, randomBytes } from "node:crypto";
import { DEMO_PASSWORD, buildSeed } from "@/lib/domain/seed";

type Query = <R = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: R[] }>;

/**
 * One Postgres for every phone. In production DATABASE_URL points at the hosted database;
 * on a laptop without it, an in-process Postgres (PGlite) is used so the prototype still runs.
 */
async function connect(): Promise<Query> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: url, max: 3 });
    return (sql, params) => pool.query(sql, params as unknown[]) as never;
  }
  if (process.env.VERCEL) throw new Error("DATABASE_URL is not set, so the live classroom has no database.");
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  return (sql, params) => db.query(sql, params) as never;
}

export const hashPassword = (pw: string) => {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`;
};

/**
 * The server knows the same students and teachers as the portal (same ids, emails and section),
 * so a class started in the teacher portal and the student portal's QR page meet on the server.
 */
const SEED_VERSION = "portal-v1";
function seedUsers() {
  const s = buildSeed();
  const sectionOf = (id: string) => s.enrollments.find((e) => e.studentId === id && e.to === null)?.sectionId ?? "";
  return s.users
    .filter((u) => (u.role === "student" || u.role === "teacher") && u.status === "ACTIVE")
    .map((u) => ({ id: u.id, role: u.role as "student" | "teacher", name: u.name, roll: u.roll ?? "", email: u.email, section: u.role === "student" ? sectionOf(u.id) : "" }));
}

async function init(q: Query) {
  await q(`create table if not exists live_meta (key text primary key, value text not null)`);
  const ver = (await q<{ value: string }>(`select value from live_meta where key = 'seed'`)).rows[0]?.value;
  if (ver !== SEED_VERSION) {
    for (const tbl of ["live_records", "live_challenges", "live_sessions", "live_devices", "live_users"]) await q(`drop table if exists ${tbl}`);
  }
  await q(`create table if not exists live_users (id text primary key, role text not null, name text not null, roll text not null default '', email text unique not null, pass text not null, section_id text not null default '')`);
  await q(`create table if not exists live_devices (id text primary key, user_id text not null references live_users(id), name text not null, jwk jsonb not null, created_at timestamptz not null default now(), active boolean not null default true)`);
  await q(`create table if not exists live_sessions (id text primary key, teacher_id text not null references live_users(id), local_id text not null, section_id text not null, subject text not null, room text not null, opened_at timestamptz not null default now(), closes_at timestamptz not null, closed boolean not null default false)`);
  await q(`create table if not exists live_challenges (nonce text primary key, user_id text not null, session_id text not null, expires_at timestamptz not null, used boolean not null default false)`);
  await q(`create table if not exists live_records (session_id text not null references live_sessions(id), user_id text not null references live_users(id), method text not null, reason text, marked_by text not null, at timestamptz not null default now(), primary key (session_id, user_id))`);
  if (ver !== SEED_VERSION) {
    const pass = hashPassword(DEMO_PASSWORD);
    for (const u of seedUsers()) await q(`insert into live_users (id, role, name, roll, email, pass, section_id) values ($1,$2,$3,$4,$5,$6,$7) on conflict do nothing`, [u.id, u.role, u.name, u.roll, u.email, pass, u.section]);
    await q(`insert into live_meta (key, value) values ('seed', $1) on conflict (key) do update set value = excluded.value`, [SEED_VERSION]);
  }
}

const g = globalThis as unknown as { __gvLive?: Promise<Query> };
/** Connects and creates the tables once per server process. */
export function db(): Promise<Query> {
  g.__gvLive ??= connect().then(async (q) => { await init(q); return q; }).catch((e) => { g.__gvLive = undefined; throw e; });
  return g.__gvLive;
}

export const newId = () => randomUUID();
