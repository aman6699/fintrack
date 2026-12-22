import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getGmailAccessToken } from "@/lib/gmail/tokens";
import { extractTransaction, type BodyFormat, type Detected, type GmailMessage, type RejectionReason } from "@/lib/gmail/extract";
import { matchCreditCardDestination, type CreditCardAccount } from "@/lib/gmail/card-matching";

type Listed = { id: string };
type ListResult = { messages?: Listed[]; nextPageToken?: string };
type ScanStatus = "idle" | "running" | "rate_limited" | "complete";
type Diagnostics = { messageIdsRetrieved: number; detailsDownloaded: number; extractionRejections: Partial<Record<RejectionReason, number>>; duplicateMessagesSkipped: number; suggestionsInserted: number; databaseInsertFailures: number };
type ScanState = { message_ids: string[]; rejected_message_ids: string[]; rejected_tracking_version: number; cursor: number; added_count: number; scan_status: ScanStatus; message_ids_retrieved: number; details_downloaded: number; extraction_rejections: Partial<Record<RejectionReason, number>>; duplicate_messages_skipped: number; suggestions_inserted: number; database_insert_failures: number; diagnostics_version: number };
class ScanFailure extends Error { constructor(message: string, readonly stage: string, readonly httpStatus?: number, readonly reason?: string) { super(message); } }
const query = "newer_than:180d {transaction OR debited OR credited OR UPI OR purchase OR refund OR IMPS OR NEFT OR RTGS}";
const log = (event: string, data: Record<string, unknown>) => console.info("[gmail-scan]", JSON.stringify({ event, ...data }));
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const safeReason = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9_.-]{1,80}$/.test(value) ? value : "unavailable";
function diagnostics(state: ScanState): Diagnostics { return { messageIdsRetrieved: state.message_ids_retrieved || state.message_ids.length, detailsDownloaded: state.details_downloaded || state.cursor, extractionRejections: state.extraction_rejections ?? {}, duplicateMessagesSkipped: state.duplicate_messages_skipped ?? 0, suggestionsInserted: Math.max(state.suggestions_inserted ?? 0, state.added_count ?? 0), databaseInsertFailures: state.database_insert_failures ?? 0 }; }
async function readApiError(response: Response) { let reason = "unavailable"; try { const data = await response.json() as { error?: { status?: string; errors?: { reason?: string }[] } }; reason = data.error?.errors?.[0]?.reason ?? data.error?.status ?? "unavailable"; } catch { /* Never log the response body. */ } return reason; }
function retryAfterMs(value: string | null) { if (!value) return null; const seconds = Number(value); if (Number.isFinite(seconds) && seconds >= 0) return Math.min(30_000, seconds * 1000); const date = Date.parse(value); return Number.isFinite(date) ? Math.min(30_000, Math.max(0, date - Date.now())) : null; }
function progress(state: ScanState | null) { if (!state) return null; const d = diagnostics(state); return { processed: d.detailsDownloaded, total: d.messageIdsRetrieved, added: d.suggestionsInserted, status: state.scan_status, rejectedMessageCount: state.rejected_message_ids?.length ?? 0, rejectedTrackingAvailable: state.rejected_tracking_version > 0, diagnosticsAvailable: state.diagnostics_version > 0, diagnostics: d }; }

export async function GET(request: NextRequest) {
 const db = await createClient(); if (!db) return NextResponse.json({ error: "not_configured" }, { status: 503 });
 const { data: { user } } = await db.auth.getUser(); if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
 const scanQuery = "message_ids,rejected_message_ids,rejected_tracking_version,cursor,added_count,scan_status,message_ids_retrieved,details_downloaded,extraction_rejections,duplicate_messages_skipped,suggestions_inserted,database_insert_failures,diagnostics_version";
 if (request.nextUrl.searchParams.get("progress") === "1") { const { data, error } = await db.from("gmail_scan_state").select(scanQuery).eq("user_id", user.id).maybeSingle(); if (error) return NextResponse.json({ error: "progress_unavailable" }, { status: 500 }); return NextResponse.json({ progress: progress(data as ScanState | null) }); }
 const [review, state, cards] = await Promise.all([
  db.from("gmail_detected_transactions").select("id,gmail_message_id,transaction_type,amount_paise,currency_code,transaction_date,description,payment_source,payment_method,transaction_reference,destination_card_last_four,destination_account_id,review_status,sender,created_at").eq("user_id", user.id).order("transaction_date", { ascending: false }).limit(200),
  db.from("gmail_scan_state").select(scanQuery).eq("user_id", user.id).maybeSingle(),
  db.from("financial_accounts").select("id,name,last_four").eq("user_id", user.id).eq("account_type", "credit_card").eq("is_active", true).order("name"),
 ]);
 if (review.error || state.error || cards.error) return NextResponse.json({ error: "review_unavailable" }, { status: 500 });
 const creditCards = (cards.data ?? []) as CreditCardAccount[];
 const items = (review.data ?? []).map(item => {
  if (item.transaction_type !== "credit_card_payment") return item;
  const match = matchCreditCardDestination(item.destination_card_last_four, creditCards, item.destination_account_id);
  return { ...item, destination_match_status: match.status, suggested_destination_account_id: match.accountId };
 });
 return NextResponse.json({ items, creditCards, progress: progress(state.data as ScanState | null) });
}

export async function POST(request: NextRequest) {
 if (request.headers.get("origin") && request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
 const db = await createClient(); if (!db) return NextResponse.json({ error: "not_configured" }, { status: 503 });
 const { data: { user } } = await db.auth.getUser(); if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
 let fresh = false; let reprocessRejected = false; try { const body = await request.json() as { fresh?: unknown; reprocessRejected?: unknown }; fresh = body.fresh === true; reprocessRejected = body.reprocessRejected === true; } catch { /* Empty body means resume or report completed state. */ }
 const claim = await db.rpc("claim_gmail_scan");
 if (claim.error) { console.error("[gmail-scan]", JSON.stringify({ event: "database_failure", stage: "claim_scan", code: claim.error.code, message: claim.error.message.slice(0, 180) })); return NextResponse.json({ error: "scan_lock_unavailable" }, { status: 500 }); }
 if (!claim.data) return NextResponse.json({ error: "scan_already_running" }, { status: 409 });
 let stage = "load_state"; let state: ScanState | null = null;
 const clearLease = async (status?: ScanStatus) => { await db.from("gmail_scan_state").update({ ...(status ? { scan_status: status } : {}), lease_until: null, updated_at: new Date().toISOString() }).eq("user_id", user.id); };
 try {
  const stateResult = await db.from("gmail_scan_state").select("message_ids,rejected_message_ids,rejected_tracking_version,cursor,added_count,scan_status,message_ids_retrieved,details_downloaded,extraction_rejections,duplicate_messages_skipped,suggestions_inserted,database_insert_failures,diagnostics_version").eq("user_id", user.id).single();
  if (stateResult.error) throw new ScanFailure("scan_state_unavailable", stage);
  state = stateResult.data as ScanState;
  if (state.scan_status === "complete" && !fresh && !reprocessRejected) { await clearLease("complete"); return NextResponse.json({ complete: true, alreadyComplete: true, ...progress(state) }); }

  if (reprocessRejected) {
   if (state.rejected_message_ids.length === 0) { await clearLease(state.scan_status); return NextResponse.json({ error: "no_rejected_messages", message: "No rejected Gmail message IDs are available to reprocess." }, { status: 409 }); }
   const rejectedIds = [...state.rejected_message_ids];
   state = { ...state, message_ids: rejectedIds, cursor: 0, added_count: 0, scan_status: "running", message_ids_retrieved: rejectedIds.length, details_downloaded: 0, extraction_rejections: {}, duplicate_messages_skipped: 0, suggestions_inserted: 0, database_insert_failures: 0, diagnostics_version: 1 };
   const { error } = await db.from("gmail_scan_state").update({ message_ids: rejectedIds, cursor: 0, added_count: 0, scan_status: "running", message_ids_retrieved: rejectedIds.length, details_downloaded: 0, extraction_rejections: {}, duplicate_messages_skipped: 0, suggestions_inserted: 0, database_insert_failures: 0, diagnostics_version: 1, lease_until: new Date(Date.now() + 300_000).toISOString(), updated_at: new Date().toISOString() }).eq("user_id", user.id);
   if (error) throw new ScanFailure("scan_state_save_failed", "db_prepare_rejected_reprocess");
  } else if (fresh || state.scan_status === "complete" || state.scan_status === "idle" || (state.scan_status === "running" && state.message_ids.length === 0 && state.message_ids_retrieved === 0)) {
   stage = "gmail_discover_messages"; let pageToken: string | undefined; const ids: string[] = [];
   let access = await getGmailAccessToken(db, user.id);
   const gmailRequest = async (url: URL, operation: string) => {
    for (let attempt = 0; attempt < 5; attempt++) {
     let response: Response;
     try { response = await fetch(url, { headers: { Authorization: `Bearer ${access}` }, cache: "no-store", signal: AbortSignal.timeout(12_000) }); }
     catch (error) { log("gmail_request_network_error", { operation, attempt: attempt + 1, errorName: error instanceof Error ? error.name : "unknown" }); throw new ScanFailure("gmail_network_error", operation); }
     if (response.status === 401) { log("gmail_access_refresh_attempt", { operation }); access = await getGmailAccessToken(db, user.id, true); try { response = await fetch(url, { headers: { Authorization: `Bearer ${access}` }, cache: "no-store", signal: AbortSignal.timeout(12_000) }); } catch { throw new ScanFailure("gmail_network_error", operation); } }
     if (response.ok) return response;
     const reason = await readApiError(response); const limited = response.status === 429 || (response.status === 403 && reason === "rateLimitExceeded");
     if (response.status === 401) throw new ScanFailure("gmail_reconnect_required", operation, 401, reason);
     if (limited) { const delay = retryAfterMs(response.headers.get("Retry-After")) ?? Math.min(8_000, 500 * 2 ** attempt) + Math.floor(Math.random() * 400); log("gmail_rate_limit_retry", { operation, httpStatus: response.status, reason, attempt: attempt + 1, maxAttempts: 5, delayMs: delay }); if (attempt < 4) { await wait(delay); continue; } throw new ScanFailure("gmail_rate_limited", operation, response.status, reason); }
     log("gmail_api_error", { operation, httpStatus: response.status, reason }); throw new ScanFailure(response.status === 403 ? "gmail_permission_error" : "gmail_upstream_error", operation, response.status, reason);
    }
    throw new ScanFailure("gmail_rate_limited", operation, 429, "rateLimitExceeded");
   };
   for (let page = 0; page < 5; page++) {
    const url = new URL("https://gmail.googleapis.com/gmail/v1/users/me/messages"); url.searchParams.set("q", query); url.searchParams.set("maxResults", "100"); if (pageToken) url.searchParams.set("pageToken", pageToken);
    const response = await gmailRequest(url, `gmail_list_page_${page + 1}`); const data = await response.json() as ListResult; ids.push(...(data.messages ?? []).map(item => item.id)); pageToken = data.nextPageToken;
    await db.from("gmail_scan_state").update({ lease_until: new Date(Date.now() + 300_000).toISOString(), updated_at: new Date().toISOString() }).eq("user_id", user.id); if (!pageToken) break;
   }
   state = { ...state, message_ids: ids, cursor: 0, added_count: 0, scan_status: "running", message_ids_retrieved: ids.length, details_downloaded: 0, extraction_rejections: {}, duplicate_messages_skipped: 0, suggestions_inserted: 0, database_insert_failures: 0, diagnostics_version: 1, rejected_tracking_version: 1 };
   const { error } = await db.from("gmail_scan_state").update({ message_ids: ids, cursor: 0, added_count: 0, scan_status: "running", message_ids_retrieved: ids.length, details_downloaded: 0, extraction_rejections: {}, duplicate_messages_skipped: 0, suggestions_inserted: 0, database_insert_failures: 0, diagnostics_version: 1, rejected_tracking_version: 1, rejected_message_ids: state.rejected_message_ids, lease_until: new Date(Date.now() + 300_000).toISOString(), updated_at: new Date().toISOString() }).eq("user_id", user.id); if (error) throw new ScanFailure("scan_state_save_failed", "db_save_queue");
  }

  // Backfill counters for older in-progress rows. The queue already contains
  // only pending IDs; retain it intact so an upgrade cannot skip unprocessed IDs.
  if (state.diagnostics_version === 0 && state.scan_status !== "complete") {
   const originalCount = state.message_ids_retrieved || state.cursor + state.message_ids.length;
   state = { ...state, message_ids_retrieved: originalCount, details_downloaded: state.details_downloaded || state.cursor };
   const { error } = await db.from("gmail_scan_state").update({ message_ids: state.message_ids, message_ids_retrieved: state.message_ids_retrieved, details_downloaded: state.details_downloaded, cursor: state.cursor }).eq("user_id", user.id); if (error) throw new ScanFailure("scan_state_save_failed", "db_migrate_queue");
  }
  let access = await getGmailAccessToken(db, user.id);
  const gmailRequest = async (url: URL, operation: string) => {
   for (let attempt = 0; attempt < 5; attempt++) {
    let response: Response;
    try { response = await fetch(url, { headers: { Authorization: `Bearer ${access}` }, cache: "no-store", signal: AbortSignal.timeout(12_000) }); }
    catch (error) { log("gmail_request_network_error", { operation, attempt: attempt + 1, errorName: error instanceof Error ? error.name : "unknown" }); throw new ScanFailure("gmail_network_error", operation); }
    if (response.status === 401) { log("gmail_access_refresh_attempt", { operation }); access = await getGmailAccessToken(db, user.id, true); try { response = await fetch(url, { headers: { Authorization: `Bearer ${access}` }, cache: "no-store", signal: AbortSignal.timeout(12_000) }); } catch { throw new ScanFailure("gmail_network_error", operation); } }
    if (response.ok) return response;
    const reason = await readApiError(response); const limited = response.status === 429 || (response.status === 403 && reason === "rateLimitExceeded");
    if (response.status === 401) throw new ScanFailure("gmail_reconnect_required", operation, 401, reason);
    if (limited) { const delay = retryAfterMs(response.headers.get("Retry-After")) ?? Math.min(8_000, 500 * 2 ** attempt) + Math.floor(Math.random() * 400); log("gmail_rate_limit_retry", { operation, httpStatus: response.status, reason, attempt: attempt + 1, maxAttempts: 5, delayMs: delay }); if (attempt < 4) { await wait(delay); continue; } throw new ScanFailure("gmail_rate_limited", operation, response.status, reason); }
    log("gmail_api_error", { operation, httpStatus: response.status, reason }); throw new ScanFailure(response.status === 403 ? "gmail_permission_error" : "gmail_upstream_error", operation, response.status, reason);
   }
   throw new ScanFailure("gmail_rate_limited", operation, 429, "rateLimitExceeded");
  };
  while (state.message_ids.length > 0) {
   const batchIds = state.message_ids.slice(0, 8); const batchNumber = Math.floor(state.cursor / 8) + 1; stage = `gmail_message_batch_${batchNumber}`;
   log("batch_started", { batch: batchNumber, messageCount: batchIds.length, processed: state.details_downloaded, total: state.message_ids_retrieved });
   const outcomes = await Promise.allSettled(batchIds.map(async id => { const url = new URL(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}`); url.searchParams.set("format", "full"); const response = await gmailRequest(url, stage); return extractTransaction(await response.json() as GmailMessage); }));
   const failedIds: string[] = []; const candidates: ({ user_id: string } & Detected)[] = []; const rejected: Partial<Record<RejectionReason, number>> = {}; const bodyFormats: Record<BodyFormat, number> = { plain_text: 0, html_fallback: 0, missing: 0 }; let detailsDownloaded = 0; const rejectedIds = new Set(state.rejected_message_ids ?? []);
   outcomes.forEach((outcome, index) => {
    if (outcome.status === "rejected") { failedIds.push(batchIds[index]); return; }
    detailsDownloaded++; bodyFormats[outcome.value.bodyFormat]++; rejectedIds.delete(batchIds[index]); if (outcome.value.detected) candidates.push({ user_id: user.id, ...outcome.value.detected }); else if (outcome.value.rejection) { rejected[outcome.value.rejection] = (rejected[outcome.value.rejection] ?? 0) + 1; rejectedIds.add(batchIds[index]); }
   });
   let inserted = 0; let duplicates = 0; let credSettlementsReclassified = 0;
   if (candidates.length) {
    stage = `db_save_batch_${batchNumber}`; const { data, error } = await db.from("gmail_detected_transactions").upsert(candidates, { onConflict: "user_id,gmail_message_id", ignoreDuplicates: true }).select("id");
    if (error) { const updated = { ...state, database_insert_failures: state.database_insert_failures + 1 }; await db.from("gmail_scan_state").update({ database_insert_failures: updated.database_insert_failures, updated_at: new Date().toISOString() }).eq("user_id", user.id); console.error("[gmail-scan]", JSON.stringify({ event: "database_failure", stage, code: error.code, message: error.message.slice(0, 180), detectedCount: candidates.length })); throw new ScanFailure("review_save_failed", stage); }
    inserted = data?.length ?? 0; duplicates = candidates.length - inserted;
    for (const candidate of candidates) {
     if (candidate.transaction_type !== "credit_card_payment") continue;
     const { data: reclassified, error: reclassifyError } = await db.rpc("reclassify_gmail_cred_settlement", { p_gmail_message_id: candidate.gmail_message_id });
     if (reclassifyError) {
      console.error("[gmail-scan]", JSON.stringify({ event: "database_failure", stage: `${stage}_reclassify_cred`, code: reclassifyError.code, message: reclassifyError.message.slice(0, 180) }));
      throw new ScanFailure("review_reclassification_failed", `${stage}_reclassify_cred`);
     }
     if (reclassified === true) credSettlementsReclassified++;
    }
   }
   const total = state.message_ids_retrieved || state.message_ids.length + state.details_downloaded;
   const nextQueue = [...failedIds, ...state.message_ids.slice(batchIds.length)]; const completedDetails = state.details_downloaded + detailsDownloaded;
   const allRejections = { ...state.extraction_rejections }; for (const [reason, count] of Object.entries(rejected) as [RejectionReason, number][]) allRejections[reason] = (allRejections[reason] ?? 0) + count;
   const insertedTotal = state.suggestions_inserted + inserted; const duplicateTotal = state.duplicate_messages_skipped + duplicates; const status: ScanStatus = failedIds.length ? (outcomes.some(o => o.status === "rejected" && o.reason instanceof Error && o.reason.message === "gmail_rate_limited") ? "rate_limited" : "running") : nextQueue.length ? "running" : "complete";
   const nextRejectedIds = [...rejectedIds];
   const nextState: ScanState = { ...state, message_ids: nextQueue, rejected_message_ids: nextRejectedIds, cursor: completedDetails, details_downloaded: completedDetails, message_ids_retrieved: total, extraction_rejections: allRejections, duplicate_messages_skipped: duplicateTotal, suggestions_inserted: insertedTotal, added_count: insertedTotal, scan_status: status };
   const { error: progressError } = await db.from("gmail_scan_state").update({ message_ids: nextQueue, rejected_message_ids: nextRejectedIds, cursor: completedDetails, details_downloaded: completedDetails, message_ids_retrieved: total, extraction_rejections: allRejections, duplicate_messages_skipped: duplicateTotal, suggestions_inserted: insertedTotal, added_count: insertedTotal, scan_status: status, diagnostics_version: state.diagnostics_version, lease_until: new Date(Date.now() + 300_000).toISOString(), updated_at: new Date().toISOString() }).eq("user_id", user.id);
   if (progressError) throw new ScanFailure("scan_progress_save_failed", `db_progress_batch_${batchNumber}`);
   state = nextState;
   log("batch_completed", { batch: batchNumber, messageCount: batchIds.length, detailsDownloaded, bodyFormats, failedCount: failedIds.length, rejected, duplicateMessagesSkipped: duplicates, suggestionsInserted: inserted, credSettlementsReclassified, processed: completedDetails, total });
   if (failedIds.length) { await clearLease(status); const limited = status === "rate_limited"; return NextResponse.json({ error: limited ? "gmail_rate_limited" : "gmail_batch_partial", stage, batch: batchNumber, processed: completedDetails, total, added: insertedTotal, retryMessage: limited ? "Gmail rate limit reached. Saved items are preserved; Fetch Transactions can resume with the failed messages." : "Some Gmail messages could not be fetched. Saved items are preserved; Fetch Transactions can resume with the failed messages." }, { status: limited ? 429 : 502 }); }
   if (state.message_ids.length) await wait(300);
  }
  await clearLease("complete"); return NextResponse.json({ complete: true, alreadyComplete: false, scanned: state.message_ids_retrieved, added: state.suggestions_inserted, processed: state.details_downloaded, total: state.message_ids_retrieved, diagnostics: diagnostics(state) });
 } catch (error) {
  const failure = error instanceof ScanFailure ? error : undefined; const code = error instanceof Error ? error.message : "gmail_scan_failed"; const auth = code === "gmail_disconnected" || code === "gmail_reconnect_required"; const rate = code === "gmail_rate_limited"; const http = failure?.httpStatus ?? null;
  console.error("[gmail-scan]", JSON.stringify({ event: "scan_failed", stage: failure?.stage ?? stage, errorCode: code, httpStatus: http, reason: failure?.reason ?? null, errorName: error instanceof Error ? error.name : "unknown" }));
  if (state && !(state.scan_status === "complete" && fresh)) await db.from("gmail_scan_state").update({ scan_status: rate ? "rate_limited" : "running", lease_until: null, updated_at: new Date().toISOString() }).eq("user_id", user.id);
  return NextResponse.json({ error: auth ? "gmail_reconnect_required" : rate ? "gmail_rate_limited" : code, stage: failure?.stage ?? stage, httpStatus: http, reason: failure?.reason ? safeReason(failure.reason) : null, processed: state?.details_downloaded ?? 0, total: state?.message_ids_retrieved ?? 0, diagnostics: state ? diagnostics(state) : null }, { status: auth ? 401 : rate ? 429 : failure?.httpStatus === 403 ? 502 : 500 });
 } finally { await db.from("gmail_scan_state").update({ lease_until: null, updated_at: new Date().toISOString() }).eq("user_id", user.id); }
}
