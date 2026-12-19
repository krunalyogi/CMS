import { randomUUID, scryptSync, randomBytes } from "node:crypto";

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

/** Demo accounts for the live prototype; same demo password as the rest of the app. */
const SEED_PASSWORD = "Demo@2026pass";
const SEED = [
  { id: "t-meera", role: "teacher", name: "Dr. Meera Iyer", roll: "", email: "meera.iyer@gunivan.example" },
  { id: "s-aarav", role: "student", name: "Aarav Mehta", roll: "CSE22014", email: "aarav.mehta@gunivan.example" },
  { id: "s-tanvi", role: "student", name: "Tanvi Joshi", roll: "CSE22008", email: "tanvi.joshi@gunivan.example" },
  { id: "s-pooja", role: "student", name: "Pooja Bhatt", roll: "CSE22012", email: "pooja.bhatt@gunivan.example" },
  { id: "s-yash", role: "student", name: "Yash Chauhan", roll: "CSE22009", email: "yash.chauhan@gunivan.example" },
  { id: "s-vihaan", role: "student", name: "Vihaan Kapoor", roll: "CSE22011", email: "vihaan.kapoor@gunivan.example" },
  { id: "s-ishaan", role: "student", name: "Ishaan Verma", roll: "CSE22001", email: "ishaan.verma@gunivan.example" },
] as const;

async function init(q: Query) {
  await q(`create table if not exists live_users (id text primary key, role text not null, name text not null, roll text not null default '', email text unique not null, pass text not null)`);
  await q(`create table if not exists live_devices (id text primary key, user_id text not null references live_users(id), name text not null, jwk jsonb not null, created_at timestamptz not null default now(), active boolean not null default true)`);
  await q(`create table if not exists live_sessions (id text primary key, teacher_id text not null references live_users(id), subject text not null, room text not null, opened_at timestamptz not null default now(), closes_at timestamptz not null, closed boolean not null default false)`);
  await q(`create table if not exists live_challenges (nonce text primary key, user_id text not null, session_id text not null, expires_at timestamptz not null, used boolean not null default false)`);
  await q(`create table if not exists live_records (session_id text not null references live_sessions(id), user_id text not null references live_users(id), method text not null, reason text, marked_by text not null, at timestamptz not null default now(), primary key (session_id, user_id))`);
  const { rows } = await q<{ n: number }>(`select count(*)::int as n from live_users`);
  if (rows[0].n === 0) {
    for (const u of SEED) await q(`insert into live_users (id, role, name, roll, email, pass) values ($1,$2,$3,$4,$5,$6) on conflict do nothing`, [u.id, u.role, u.name, u.roll, u.email, hashPassword(SEED_PASSWORD)]);
  }
}

const g = globalThis as unknown as { __gvLive?: Promise<Query> };
/** Connects and creates the tables once per server process. */
export function db(): Promise<Query> {
  g.__gvLive ??= connect().then(async (q) => { await init(q); return q; }).catch((e) => { g.__gvLive = undefined; throw e; });
  return g.__gvLive;
}

export const newId = () => randomUUID();
export const LIVE_DEMO = { password: SEED_PASSWORD, teacher: SEED[0], students: SEED.slice(1) };
