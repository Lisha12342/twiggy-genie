/**
 * Authentication.
 *
 * - Passwords are hashed with scrypt (built into Node), with a random salt.
 * - On login we create a random token. The browser keeps it in an httpOnly cookie;
 *   MCP clients send it as "Authorization: Bearer <token>". Same token, two transports.
 * - The database stores only SHA-256(token), so a database leak does not leak tokens.
 */
import crypto from "node:crypto";
import { getDb } from "./db";
import { normalizeAllergens, normalizeDiet, type Diet } from "./guardrails";
import { normalizeCity } from "./geo";

export const COOKIE_NAME = "twiggy_token";

export interface User {
  id: string;
  email: string;
  name: string;
  diet: Diet;
  allergens: string[];
  city: string;
  address: string;
  budget: number;
}

const USER_COLS = "id, email, name, diet, allergens, city, address, budget";

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  const test = crypto.scryptSync(password, salt, 64);
  const real = Buffer.from(hash, "hex");
  return real.length === test.length && crypto.timingSafeEqual(real, test);
}

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

export async function createToken(userId: string): Promise<string> {
  const token = "tw_" + crypto.randomBytes(24).toString("base64url");
  const db = await getDb();
  await db.query("INSERT INTO api_tokens (token_hash, user_id) VALUES ($1, $2)", [sha256(token), userId]);
  return token;
}

export async function userFromToken(token: string | null | undefined): Promise<User | null> {
  if (!token) return null;
  const db = await getDb();
  const rows = await db.query<User>(
    `SELECT u.${USER_COLS.split(", ").join(", u.")} FROM api_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = $1`,
    [sha256(token)],
  );
  return rows[0] ?? null;
}

export async function revokeToken(token: string) {
  const db = await getDb();
  await db.query("DELETE FROM api_tokens WHERE token_hash = $1", [sha256(token)]);
}

/** Reads the token from "Authorization: Bearer ..." or from the login cookie. */
export function tokenFromRequest(req: Request): string | null {
  const auth = req.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  const cookie = req.headers.get("cookie") ?? "";
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}

export async function userFromRequest(req: Request): Promise<User | null> {
  return userFromToken(tokenFromRequest(req));
}

export interface ProfileInput {
  name?: string;
  diet?: unknown;
  allergens?: unknown;
  city?: unknown;
  address?: string;
  budget?: unknown;
}

function cleanProfile(p: ProfileInput) {
  const budget = Number(p.budget);
  return {
    name: String(p.name ?? "").slice(0, 80),
    diet: normalizeDiet(p.diet),
    allergens: normalizeAllergens(p.allergens),
    city: normalizeCity(p.city),
    address: String(p.address ?? "").slice(0, 200),
    budget: Number.isFinite(budget) && budget > 0 ? Math.round(budget) : 500,
  };
}

export async function createUser(email: string, password: string | null, profile: ProfileInput): Promise<User> {
  const db = await getDb();
  const p = cleanProfile(profile);
  const id = "u_" + crypto.randomUUID();
  const rows = await db.query<User>(
    `INSERT INTO users (id, email, password_hash, name, diet, allergens, city, address, budget)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING ${USER_COLS}`,
    [id, email.toLowerCase().trim(), password ? hashPassword(password) : null, p.name, p.diet, p.allergens, p.city, p.address, p.budget],
  );
  return rows[0];
}

export async function updateProfile(userId: string, profile: ProfileInput): Promise<User> {
  const db = await getDb();
  const p = cleanProfile(profile);
  const rows = await db.query<User>(
    `UPDATE users SET name=$2, diet=$3, allergens=$4, city=$5, address=$6, budget=$7 WHERE id=$1 RETURNING ${USER_COLS}`,
    [userId, p.name, p.diet, p.allergens, p.city, p.address, p.budget],
  );
  return rows[0];
}

export async function findUserForLogin(email: string, password: string): Promise<User | null> {
  const db = await getDb();
  const rows = await db.query<User & { password_hash: string | null }>(
    `SELECT ${USER_COLS}, password_hash FROM users WHERE email = $1`,
    [email.toLowerCase().trim()],
  );
  const row = rows[0];
  if (!row || !verifyPassword(password, row.password_hash)) return null;
  const { password_hash: _ignored, ...user } = row;
  return user;
}
