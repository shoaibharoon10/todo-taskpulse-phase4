import "dotenv/config";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../src/db/schema";

async function diagnose() {
  console.log("=== DIAGNOSTIC START ===");

  // 1. Check Env Vars
  console.log("\n[1] Checking Environment Variables:");
  console.log(`DATABASE_URL Defined: ${!!process.env.DATABASE_URL}`);
  console.log(`BETTER_AUTH_SECRET Defined: ${!!process.env.BETTER_AUTH_SECRET}`);
  console.log(`BETTER_AUTH_URL Defined: ${!!process.env.BETTER_AUTH_URL}`);

  if (!process.env.DATABASE_URL) {
    console.error("❌ CRITICAL: DATABASE_URL is missing. Aborting DB checks.");
    process.exit(1);
  }

  // 2. Test DB Connection
  console.log("\n[2] Testing Database Connection:");
  
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
      rejectUnauthorized: false, // Matching src/db/index.ts
    },
  });

  try {
    const client = await pool.connect();
    console.log("✅ Successfully connected to the database.");
    
    // 3. Run Simple Query
    console.log("\n[3] Running Test Query (SELECT NOW()):");
    const result = await client.query("SELECT NOW()");
    console.log(`✅ Result: ${result.rows[0].now}`);

    // 4. Check Tables
    console.log("\n[4] Checking for 'user' table:");
    const tableCheck = await client.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'user'"
    );
    
    if (tableCheck.rows.length > 0) {
      console.log("✅ Table 'user' found.");
    } else {
      console.warn("⚠️  Table 'user' NOT found. Schema might not be pushed.");
    }

    client.release();
  } catch (error: any) {
    console.error("❌ Database Connection Failed!");
    console.error("Error Message:", error.message);
    console.error("Code:", error.code);
    if (error.code === '28P01') console.error("Hint: Check username/password.");
    if (error.code === '3D000') console.error("Hint: Database does not exist.");
    if (error.code === 'ENOTFOUND') console.error("Hint: Hostname incorrect.");
    if (error.message.includes("SSL")) console.error("Hint: SSL configuration issue.");
  } finally {
    await pool.end();
    console.log("\n=== DIAGNOSTIC END ===");
  }
}

diagnose();
