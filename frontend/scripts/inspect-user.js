const { Pool } = require('pg');
require('dotenv').config({ path: '.env.local' }); // Load .env.local

if (!process.env.DATABASE_URL) {
  console.error('❌ DATABASE_URL is not set.');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

const TARGET_EMAIL = 'shahssyed10@gmail.com';

async function inspectUser() {
  try {
    console.log(`🔍 Inspecting user: ${TARGET_EMAIL}`);
    const client = await pool.connect();
    
    // 1. Check User Table
    const userRes = await client.query('SELECT * FROM "user" WHERE email = $1', [TARGET_EMAIL]);
    
    if (userRes.rows.length === 0) {
      console.log('❌ User NOT found in "user" table.');
    } else {
      const user = userRes.rows[0];
      console.log('✅ User FOUND in "user" table:');
      console.log(`   ID: ${user.id}`);
      console.log(`   Name: ${user.name}`);
      console.log(`   Email Verified: ${user.email_verified}`);
      console.log(`   Created At: ${user.created_at}`);

      // 2. Check Account Table
      const accountRes = await client.query('SELECT * FROM "account" WHERE user_id = $1', [user.id]);
      
      if (accountRes.rows.length === 0) {
        console.log('❌ No account record found for this user in "account" table.');
        console.log('   (This explains why login might fail if no password/provider is linked)');
      } else {
        console.log(`✅ Account record(s) FOUND (${accountRes.rows.length}):`);
        accountRes.rows.forEach((acc, idx) => {
          console.log(`   [${idx+1}] Provider: ${acc.provider_id}`);
          console.log(`       Has Password: ${acc.password ? 'YES' : 'NO'}`);
        });
      }
    }

    client.release();
    await pool.end();

  } catch (err) {
    console.error('❌ Error during inspection:', err);
    process.exit(1);
  }
}

inspectUser();
