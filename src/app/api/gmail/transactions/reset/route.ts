import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
 if (request.headers.get("origin") && request.headers.get("origin") !== new URL(request.url).origin) {
  return NextResponse.json({ error: "forbidden" }, { status: 403 });
 }

 const db = await createClient();
 if (!db) return NextResponse.json({ error: "not_configured" }, { status: 503 });
 const { data: { user } } = await db.auth.getUser();
 if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

 const { data: reset, error } = await db.rpc("reset_gmail_scan");
 if (error) {
  console.error("[gmail-scan]", JSON.stringify({ event: "database_failure", stage: "reset_scan", code: error.code, message: error.message.slice(0, 180) }));
  return NextResponse.json({ error: "scan_reset_failed" }, { status: 500 });
 }
 if (!reset) return NextResponse.json({ error: "scan_active", message: "A Gmail scan is still active. Wait for it to finish before resetting scan progress." }, { status: 409 });

 return NextResponse.json({ reset: true, message: "Gmail scan progress was reset. Gmail remains connected and saved review suggestions were kept." });
}
