// frontend/check-db.js
const { Client } = require('pg');

// Ye wo URL hai jo Gemini ne diya tha, lekin mene FIX kar diya hai (No spaces, correct spelling)
const connectionString = "postgresql://neondb_owner:npg_Jp6cChuN2zOX@ep-broad-silence-adxknzek-pooler.c-2.us-east-1.aws.neon.tech/neondb?sslmode=require";

const client = new Client({
  connectionString: connectionString,
  ssl: {
    rejectUnauthorized: false,
  },
});

async function testConnection() {
  console.log("🔌 Connecting to Neon DB...");
  try {
    await client.connect();
    console.log("✅ SUCCESS! Database connected successfully.");
    const res = await client.query('SELECT NOW()');
    console.log("🕒 Database Time:", res.rows[0].now);
    await client.end();
  } catch (err) {
    console.error("❌ CONNECTION FAILED:", err.message);
    process.exit(1);
  }
}

testConnection();