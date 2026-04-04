import { NextResponse } from "next/server";
import { db } from "@/db";

export async function GET() {
  try {
    // Try a simple query
    const result = await db.query.user.findFirst();
    return NextResponse.json({ status: "Connected!", result });
  } catch (error) {
    console.error("DB Connection Error:", error);
    return NextResponse.json({ status: "Error", error: String(error) }, { status: 500 });
  }
}