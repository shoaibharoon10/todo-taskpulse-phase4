import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";
import "dotenv/config";

// pg.Pool is lazy — the constructor does NOT connect or validate the
// connection string. The actual TCP connection is made on the first
// query. This means the module can be safely imported during
// `npm run build` without DATABASE_URL being present. At runtime,
// Kubernetes injects the real value via a Secret-backed env var.
// If DATABASE_URL is truly missing at query time, pg will throw a
// clear connection error on the first database call.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false,
  },
});

export const db = drizzle(pool, { schema });