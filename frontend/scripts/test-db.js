const { Pool } = require('pg');
require('dotenv').config({ path: '.env.local' }); // Load .env.local if present, or .env

if (!process.env.DATABASE_URL) {
  console.error('❌ DATABASE_URL is not set in environment variables.');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false
  }
});

async function testConnection() {
  try {
    console.log('Testing database connection...');
    const client = await pool.connect();
    console.log('✅ Successfully connected to the database.');
    
    const res = await client.query('SELECT NOW()');
    console.log('📅 Database time:', res.rows[0].now);
    
    client.release();
    await pool.end();
  } catch (err) {
    console.error('❌ Connection failed:', err);
    process.exit(1);
  }
}

testConnection();
