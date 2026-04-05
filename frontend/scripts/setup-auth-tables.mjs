/**
 * Creates the Better Auth tables (user, session, account, verification)
 * in the target Neon Postgres database using the schema defined in
 * src/db/schema.ts.
 *
 * Usage:
 *   DATABASE_URL="postgresql://..." node scripts/setup-auth-tables.mjs
 */

import pkg from 'pg';
const { Client } = pkg;

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('ERROR: DATABASE_URL env var is not set.');
  process.exit(1);
}

const client = new Client({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
console.log('Connected to Neon Postgres.\n');

const queries = [
  {
    name: 'user',
    sql: `
      CREATE TABLE IF NOT EXISTS "user" (
        "id"             text PRIMARY KEY NOT NULL,
        "name"           text NOT NULL,
        "email"          text NOT NULL UNIQUE,
        "email_verified" boolean NOT NULL,
        "image"          text,
        "created_at"     timestamp NOT NULL,
        "updated_at"     timestamp NOT NULL
      );`,
  },
  {
    name: 'session',
    sql: `
      CREATE TABLE IF NOT EXISTS "session" (
        "id"         text PRIMARY KEY NOT NULL,
        "expires_at" timestamp NOT NULL,
        "token"      text NOT NULL UNIQUE,
        "created_at" timestamp NOT NULL,
        "updated_at" timestamp NOT NULL,
        "ip_address" text,
        "user_agent" text,
        "user_id"    text NOT NULL REFERENCES "user"("id")
      );`,
  },
  {
    name: 'account',
    sql: `
      CREATE TABLE IF NOT EXISTS "account" (
        "id"                       text PRIMARY KEY NOT NULL,
        "account_id"               text NOT NULL,
        "provider_id"              text NOT NULL,
        "user_id"                  text NOT NULL REFERENCES "user"("id"),
        "access_token"             text,
        "refresh_token"            text,
        "id_token"                 text,
        "access_token_expires_at"  timestamp,
        "refresh_token_expires_at" timestamp,
        "scope"                    text,
        "password"                 text,
        "created_at"               timestamp NOT NULL,
        "updated_at"               timestamp NOT NULL
      );`,
  },
  {
    name: 'verification',
    sql: `
      CREATE TABLE IF NOT EXISTS "verification" (
        "id"         text PRIMARY KEY NOT NULL,
        "identifier" text NOT NULL,
        "value"      text NOT NULL,
        "expires_at" timestamp NOT NULL,
        "created_at" timestamp,
        "updated_at" timestamp
      );`,
  },
];

let allOk = true;
for (const { name, sql } of queries) {
  try {
    await client.query(sql);
    console.log(`✓  ${name}`);
  } catch (err) {
    console.error(`✗  ${name}: ${err.message}`);
    allOk = false;
  }
}

await client.end();

if (allOk) {
  console.log('\nAll Better Auth tables are ready.');
} else {
  console.error('\nSome tables failed — check the errors above.');
  process.exit(1);
}
