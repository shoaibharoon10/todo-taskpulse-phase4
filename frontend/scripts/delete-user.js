/**
 * Delete a user and all associated data by email.
 *
 * Usage:
 *   TARGET_EMAIL=user@example.com node scripts/delete-user.js
 *
 * Requires DATABASE_URL in .env.local or the environment.
 */
const { Pool } = require('pg');
require('dotenv').config({ path: '.env.local' });

if (!process.env.DATABASE_URL) {
  console.error('❌ DATABASE_URL is not set.');
  process.exit(1);
}

const TARGET_EMAIL = process.env.TARGET_EMAIL;
if (!TARGET_EMAIL) {
  console.error('❌ TARGET_EMAIL is not set. Usage: TARGET_EMAIL=user@example.com node scripts/delete-user.js');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function deleteUser() {
  try {
    console.log(`🗑️  Attempting to delete user: ${TARGET_EMAIL}`);
    const client = await pool.connect();

    // 1. Find User ID
    const userRes = await client.query('SELECT id FROM "user" WHERE email = $1', [TARGET_EMAIL]);

    if (userRes.rows.length === 0) {
      console.log('⚠️  User not found. Nothing to delete.');
      client.release();
      await pool.end();
      return;
    }

    const userId = userRes.rows[0].id;
    console.log(`Found User ID: ${userId}`);

    // 2. Delete Accounts
    const delAccounts = await client.query('DELETE FROM "account" WHERE user_id = $1', [userId]);
    console.log(`- Deleted ${delAccounts.rowCount} row(s) from "account" table.`);

    // 3. Delete Sessions
    const delSessions = await client.query('DELETE FROM "session" WHERE user_id = $1', [userId]);
    console.log(`- Deleted ${delSessions.rowCount} row(s) from "session" table.`);

    // 4. Delete User
    const delUser = await client.query('DELETE FROM "user" WHERE id = $1', [userId]);
    console.log(`- Deleted ${delUser.rowCount} row(s) from "user" table.`);

    console.log('✅ Cleanup complete.');

    client.release();
    await pool.end();
  } catch (err) {
    console.error('❌ Error during cleanup:', err);
    process.exit(1);
  }
}

deleteUser();
