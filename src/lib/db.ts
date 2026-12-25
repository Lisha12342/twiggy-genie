/**
 * Database layer.
 *
 * - In production (Vercel) we use a real Postgres database (Neon), set with DATABASE_URL.
 * - On your laptop, if DATABASE_URL is empty, we use PGlite: real Postgres compiled to
 *   WebAssembly that runs inside Node and saves to the ./.pglite folder. No install needed.
 *
 * Both speak the same SQL, so the rest of the app does not care which one is used.
 * The schema is created and the dataset is loaded automatically the first time.
 */
import { Pool } from "pg";
import { seedIfEmpty } from "./seed";

type Row = Record<string, any>;
export interface Db {
  query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS restaurants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  cuisine TEXT NOT NULL,
  description TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  rating REAL NOT NULL,
  open_hours TEXT NOT NULL,
  is_open BOOLEAN NOT NULL,
  price_band INT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants(city);

CREATE TABLE IF NOT EXISTS dishes (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  name TEXT NOT NULL,
  veg_type TEXT NOT NULL,          -- veg | egg | nonveg
  jain_friendly BOOLEAN NOT NULL,
  spice_level INT NOT NULL,        -- 1..5
  allergens TEXT[] NOT NULL,
  price INT NOT NULL,              -- rupees
  prep_minutes INT NOT NULL,
  rating REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_dishes_restaurant ON dishes(restaurant_id);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT,              -- NULL for eval-token users
  name TEXT NOT NULL DEFAULT '',
  diet TEXT NOT NULL DEFAULT 'nonveg',   -- veg | jain | eggetarian | nonveg
  allergens TEXT[] NOT NULL DEFAULT '{}',
  city TEXT NOT NULL DEFAULT 'Bengaluru',
  address TEXT NOT NULL DEFAULT '',
  budget INT NOT NULL DEFAULT 500,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- We store only a SHA-256 hash of each token, never the token itself.
CREATE TABLE IF NOT EXISTS api_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One cart per user. All items must come from the same restaurant (checked in code).
CREATE TABLE IF NOT EXISTS cart_items (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dish_id TEXT NOT NULL REFERENCES dishes(id),
  quantity INT NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (user_id, dish_id)
);

-- Created by preview_order, consumed (once) by place_order.
CREATE TABLE IF NOT EXISTS confirmations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cart_hash TEXT NOT NULL,
  total INT NOT NULL,
  high_value BOOLEAN NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  items JSONB NOT NULL,
  total INT NOT NULL,
  address TEXT NOT NULL,
  eta_minutes INT NOT NULL,
  status TEXT NOT NULL,            -- PLACED .. DELIVERED, or CANCELLED
  placed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
`;

function createPgDb(url: string): Db {
  const pool = new Pool({ connectionString: url, max: 5 });
  return {
    async query(sql, params = []) {
      const res = await pool.query(sql, params as any[]);
      return res.rows;
    },
  };
}

async function createPgliteDb(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR || "./.pglite";
  const pg = dir === "memory" ? new PGlite() : new PGlite(dir);
  return {
    async query(sql, params = []) {
      const res = await pg.query(sql, params as any[]);
      return res.rows as any[];
    },
  };
}

// Keep one connection for the whole process (also survives Next.js hot reload).
const g = globalThis as unknown as { __twiggyDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!g.__twiggyDb) {
    g.__twiggyDb = (async () => {
      const db = process.env.DATABASE_URL
        ? createPgDb(process.env.DATABASE_URL)
        : await createPgliteDb();
      for (const stmt of SCHEMA_SQL.split(";").map((s) => s.trim()).filter(Boolean)) {
        await db.query(stmt);
      }
      await seedIfEmpty(db);
      return db;
    })().catch((err) => {
      g.__twiggyDb = undefined; // allow a retry on the next request
      throw err;
    });
  }
  return g.__twiggyDb;
}
