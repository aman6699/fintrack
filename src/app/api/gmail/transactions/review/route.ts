import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
 if (request.headers.get("origin") && request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
 const db = await createClient();
 if (!db) return NextResponse.json({ error: "not_configured" }, { status: 503 });
 const { data: { user } } = await db.auth.getUser();
 if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

 let suggestionId = "", destinationAccountId = "";
 try {
  const body = await request.json() as { suggestionId?: unknown; destinationAccountId?: unknown };
  if (typeof body.suggestionId === "string") suggestionId = body.suggestionId;
  if (typeof body.destinationAccountId === "string") destinationAccountId = body.destinationAccountId;
 } catch { return NextResponse.json({ error: "invalid_request" }, { status: 400 }); }
 const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 if (!uuid.test(suggestionId) || !uuid.test(destinationAccountId)) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

 const { data, error } = await db.rpc("confirm_gmail_card_settlement", { p_suggestion_id: suggestionId, p_destination_account_id: destinationAccountId });
 if (error) {
  console.error("[gmail-review]", JSON.stringify({ event: "database_failure", stage: "confirm_card_settlement_suggestion", code: error.code, message: error.message.slice(0, 180) }));
  return NextResponse.json({ error: "confirmation_failed" }, { status: 500 });
 }
 if (!data) return NextResponse.json({ error: "invalid_destination_or_suggestion" }, { status: 400 });
 return NextResponse.json({ confirmed: true, ledgerPosted: false, message: "Credit-card settlement suggestion confirmed for review. No ledger transaction was created." });
}
