"use client";
import { useCallback, useEffect, useState } from "react";

type Status = { configured: boolean; connected: boolean; connectedAt?: string | null };
type Rejections = Record<string, number>;
type Diagnostics = { messageIdsRetrieved: number; detailsDownloaded: number; extractionRejections: Rejections; duplicateMessagesSkipped: number; suggestionsInserted: number; databaseInsertFailures: number };
type Progress = { processed: number; total: number; added: number; status: string; rejectedMessageCount?: number; rejectedTrackingAvailable?: boolean; diagnosticsAvailable?: boolean; diagnostics?: Diagnostics };
type CreditCard = { id: string; name: string; last_four: string | null };
type Detected = { id: string; gmail_message_id: string; transaction_type: string; amount_paise: number; currency_code: "INR"; transaction_date: string; description: string; payment_source: string | null; payment_method: string | null; transaction_reference: string | null; destination_card_last_four: string | null; destination_account_id: string | null; destination_match_status?: "matched" | "suggested" | "needs_selection" | "no_active_card" | "selected"; suggested_destination_account_id?: string | null; review_status: "needs_review" | "reversal_initiated_unconfirmed" | "destination_selected_review_only"; sender: string | null };

const rejectionLabels: Record<string, string> = { otp_promotion: "OTP or promotion", collect_request: "UPI collect request", pending_or_failed: "Pending or failed notification", balance_alert: "Balance alert", credit_card_bill_payment: "Credit card bill payment", body_not_available: "No readable text body", amount_missing_or_ambiguous: "Missing or ambiguous INR amount (legacy counter)", amount_marker_missing: "No INR amount marker", amount_marker_unparsed: "INR marker without a supported numeric amount", amount_multiple_matches: "Multiple INR amount matches", amount_invalid: "Invalid amount", transaction_type_unrecognized: "Unrecognized transaction type", date_missing_or_invalid: "Missing or invalid transaction date" };

export default function GmailConnection() {
 const [status, setStatus] = useState<Status | null>(null); const [busy, setBusy] = useState(false); const [message, setMessage] = useState(""); const [items, setItems] = useState<Detected[]>([]); const [creditCards, setCreditCards] = useState<CreditCard[]>([]); const [selectedCards, setSelectedCards] = useState<Record<string, string>>({}); const [confirmingId, setConfirmingId] = useState<string | null>(null); const [progress, setProgress] = useState<Progress | null>(null); const [reviewError, setReviewError] = useState("");
 const load = useCallback(async () => { try { const r = await fetch("/api/gmail/status", { cache: "no-store" }); if (!r.ok) throw new Error(); setStatus(await r.json() as Status); } catch { setMessage("Gmail connection status is unavailable right now."); } }, []);
 const loadItems = useCallback(async () => { try { const r = await fetch("/api/gmail/transactions", { cache: "no-store" }); if (!r.ok) { setReviewError("Saved Gmail review items could not be loaded. Please refresh Settings."); return; } const d = await r.json() as { items: Detected[]; creditCards: CreditCard[]; progress: Progress | null }; setItems(d.items); setCreditCards(d.creditCards); setProgress(d.progress); setReviewError(""); } catch { setReviewError("Saved Gmail review items could not be loaded. Please check your connection and refresh Settings."); } }, []);
 useEffect(() => {
  if (!busy) return;
  const refresh = async () => { try { const response = await fetch("/api/gmail/transactions?progress=1", { cache: "no-store" }); if (response.ok) { const data = await response.json() as { progress: Progress | null }; setProgress(data.progress); } } catch { /* The active POST still reports its final outcome. */ } };
  const timer = window.setInterval(() => void refresh(), 1500); return () => window.clearInterval(timer);
 }, [busy]);
 useEffect(() => {
  void load(); void loadItems(); const result = new URLSearchParams(window.location.search).get("gmail");
  if (result) { setMessage(result === "connected" ? "Gmail connected successfully." : result === "cancelled" ? "Gmail connection was cancelled." : result === "unconfigured" ? "Gmail OAuth is not configured yet." : "Gmail could not be connected. Check OAuth setup and try again."); window.history.replaceState({}, "", window.location.pathname); }
 }, [load, loadItems]);
 async function disconnect() { setBusy(true); setMessage(""); try { const r = await fetch("/api/gmail/disconnect", { method: "POST" }); if (!r.ok) throw new Error(); setMessage("Gmail disconnected."); await load(); } catch { setMessage("Could not disconnect Gmail. Please try again."); } finally { setBusy(false); } }
 async function confirmCardSettlement(item: Detected) {
  const destinationAccountId = selectedCards[item.id] ?? item.suggested_destination_account_id ?? item.destination_account_id;
  if (!destinationAccountId) { setMessage("Choose the destination credit card before confirming this suggestion."); return; }
  setConfirmingId(item.id); setMessage("");
  try {
   const response = await fetch("/api/gmail/transactions/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ suggestionId: item.id, destinationAccountId }) });
   const result = await response.json() as { error?: string; message?: string };
   if (!response.ok) throw new Error(result.error === "invalid_destination_or_suggestion" ? "Choose an active credit card belonging to your account." : "Could not confirm this review suggestion. Please try again.");
   setMessage(result.message ?? "Destination card saved for review. No ledger transaction was created.");
   await loadItems();
  } catch (error) { setMessage(error instanceof Error ? error.message : "Could not confirm this review suggestion. Please try again."); }
  finally { setConfirmingId(null); }
 }
 async function resetScan() {
  const confirmed = window.confirm("Reset this Gmail scan? This clears scan progress, pending/rejected message IDs, counters, and any stale scan lock. Your Gmail connection and saved review suggestions will be kept.");
  if (!confirmed) return;
  setBusy(true); setMessage("Resetting Gmail scan progress…");
  try {
   const response = await fetch("/api/gmail/transactions/reset", { method: "POST" });
   const result = await response.json() as { error?: string; message?: string };
   if (!response.ok) { setMessage(result.error === "scan_active" ? "A Gmail scan is still active. Wait for it to finish before resetting." : "Could not reset Gmail scan progress. Please try again."); return; }
   await loadItems();
   setMessage(result.message ?? "Gmail scan progress reset. Fetch Transactions will start a new Gmail search.");
  } catch { setMessage("Could not reset Gmail scan progress. Please try again."); }
  finally { setBusy(false); }
 }
 async function fetchTransactions(mode: "resume" | "fresh" | "reprocess" = "resume") {
  const fresh = mode === "fresh"; const reprocessRejected = mode === "reprocess"; setBusy(true); setMessage(fresh ? "Starting a fresh Gmail scan…" : reprocessRejected ? "Reprocessing previously rejected emails…" : "Fetching Gmail transactions…");
  try {
   const r = await fetch("/api/gmail/transactions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fresh, reprocessRejected }) });
   const result = await r.json() as { error?: string; complete?: boolean; alreadyComplete?: boolean; scanned?: number; added?: number; stage?: string; httpStatus?: number | null; reason?: string | null; processed?: number; total?: number; retryMessage?: string; diagnostics?: Diagnostics };
   if (typeof result.processed === "number" && typeof result.total === "number") setProgress({ processed: result.processed, total: result.total, added: result.added ?? 0, status: r.ok ? "complete" : result.error ?? "paused", diagnosticsAvailable: Boolean(result.diagnostics), diagnostics: result.diagnostics });
   if (!r.ok) {
    if (result.error === "gmail_reconnect_required") { setMessage("Gmail access expired or was revoked. Reconnect Gmail to continue."); setStatus(current => current ? { ...current, connected: false } : current); }
    else if (result.error === "gmail_rate_limited") setMessage(result.retryMessage ?? "Gmail rate limit reached. You can retry later; completed items are saved.");
    else if (result.error === "scan_already_running") setMessage("A Gmail scan is already running for this account.");
    else { const location = result.stage ? ` at ${result.stage.replaceAll("_", " ")}` : ""; const upstream = result.httpStatus ? ` (HTTP ${result.httpStatus}${result.reason ? `, ${result.reason}` : ""})` : ""; setMessage(`Gmail fetch failed${location}${upstream}. The connection was kept and any earlier saved review items remain available.`); }
   } else if (result.alreadyComplete) setMessage(`The previous scan is already complete: ${result.scanned ?? result.total ?? 0} messages processed and ${result.added ?? 0} suggestions inserted. Choose “Scan for new emails” to explicitly start a fresh scan.`);
   else setMessage(`Scan completed: ${result.scanned ?? 0} message IDs retrieved; ${result.processed ?? 0} details processed; ${result.added ?? 0} suggestions inserted.`);
   await loadItems();
  } catch { setMessage("Could not fetch Gmail messages. Please try again."); }
  finally { setBusy(false); }
 }
 const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
 const scanComplete = progress?.status === "complete";
 return <section className="panel gmail-panel">
  <div><p className="eyebrow">EMAIL CONNECTION</p><h2>Gmail</h2><p className="muted">Connect your Gmail account with read-only access. FinTrack will not send, edit, or delete email.</p></div>
  <div className="gmail-actions">{status?.connected ? <><span className="status active-status">Connected</span><button className="primary" disabled={busy} onClick={() => void fetchTransactions(scanComplete ? "fresh" : "resume")}>{busy ? "Fetching…" : scanComplete ? "Scan for new emails" : "Fetch Transactions"}</button>{scanComplete && (progress?.rejectedMessageCount ?? 0) > 0 && <button className="select" disabled={busy} onClick={() => void fetchTransactions("reprocess")}>Reprocess {progress?.rejectedMessageCount} rejected emails</button>}<button className="select" disabled={busy} onClick={() => void resetScan()}>Reset Gmail Scan</button><button className="select" disabled={busy} onClick={() => void disconnect()}>{busy ? "Working…" : "Disconnect Gmail"}</button></> : <a className="primary" href="/api/gmail/connect">Connect Gmail</a>}</div>
  {status && !status.configured && <p className="muted">Google OAuth configuration is required before connecting.</p>}
  {message && <p className="muted" role="status">{message}</p>}
  {reviewError && <p className="muted" role="alert">{reviewError}</p>}
  {busy && progress && <p className="muted" aria-live="polite">Details processed: {progress.processed} of {progress.total} message IDs retrieved; {progress.added} suggestions inserted.</p>}
  {progress && progress.status !== "complete" && !busy && progress.total > 0 && <p className="muted">Scan progress: {progress.processed} details processed of {progress.total} message IDs retrieved. {progress.status === "rate_limited" ? "A manual retry resumes with the failed messages." : "Use Fetch Transactions to resume."}</p>}
  {progress?.status === "complete" && !progress.diagnosticsAvailable && <p className="muted">This scan completed before detailed diagnostics were added. A fresh scan is needed to report extraction rejection counts.</p>}
  {progress?.status === "complete" && progress.diagnosticsAvailable && !progress.rejectedTrackingAvailable && (progress.rejectedMessageCount ?? 0) > 0 && <p className="muted">This scan predates rejected-message tracking. The retained rejection count can be reprocessed; earlier untracked rejected messages may require a fresh scan.</p>}
  {progress?.status === "complete" && progress.diagnosticsAvailable && (progress.rejectedMessageCount ?? 0) === 0 && <p className="muted">{progress.rejectedTrackingAvailable ? "No emails were rejected by this scan." : "This earlier scan did not retain rejected message IDs. A fresh scan is needed to revisit its rejected emails."}</p>}
  {progress?.diagnosticsAvailable && <div className="gmail-scan-summary" aria-label="Gmail scan summary"><p className="muted">Scan counts: {progress.diagnostics?.messageIdsRetrieved ?? 0} IDs retrieved; {progress.diagnostics?.detailsDownloaded ?? 0} details downloaded; {progress.diagnostics?.suggestionsInserted ?? 0} suggestions inserted; {progress.diagnostics?.duplicateMessagesSkipped ?? 0} duplicate messages skipped; {progress.diagnostics?.databaseInsertFailures ?? 0} database insert failures.</p>{Object.keys(progress.diagnostics?.extractionRejections ?? {}).length > 0 && <p className="muted">Rejected by checks: {Object.entries(progress.diagnostics?.extractionRejections ?? {}).map(([key, count]) => `${rejectionLabels[key] ?? key}: ${count}`).join("; ")}.</p>}</div>}
  {progress?.status === "complete" && items.length === 0 && <p className="muted">No review suggestions are currently saved. Emails without one clear INR amount, a supported transaction type, and a valid transaction date are skipped.</p>}
  {items.length > 0 && <div className="gmail-review"><h3>Detected emails for review</h3><p className="muted">These are suggestions only. Nothing has been added to your transaction ledger.</p>{items.map(item => {
   const isCardPayment = item.transaction_type === "credit_card_payment";
   const selectedId = selectedCards[item.id] ?? item.suggested_destination_account_id ?? item.destination_account_id ?? "";
   const destination = creditCards.find(card => card.id === selectedId);
   const destinationIsValid = Boolean(destination);
   const confirmed = item.review_status === "destination_selected_review_only" && Boolean(item.destination_account_id);
   return <article className="gmail-detected" key={item.id}><div><b>{isCardPayment ? "Credit-card bill payment · CRED Club" : item.description}</b><small>{money(item.amount_paise)} · {item.transaction_date}{isCardPayment ? " · UPI settlement" : ` · ${item.transaction_type}${item.payment_method ? ` · ${item.payment_method}` : ""}`}{item.sender ? ` · ${item.sender}` : ""}</small>{isCardPayment && <><small>Source: {item.payment_source ?? "Not identified"} · Recipient: CRED Club</small><small>Destination: {destination ? `${destination.name}${destination.last_four ? ` ending ${destination.last_four}` : ""}` : "Choose a credit card"}</small>{confirmed ? <small role="status">Destination saved for review only. No ledger transaction was created.</small> : creditCards.length === 0 ? <small>No active credit-card account found. <a href="/accounts">Add an account</a> before confirming.</small> : <><label className="muted" htmlFor={`card-${item.id}`}>Destination credit card</label><select id={`card-${item.id}`} className="select" value={destinationIsValid ? selectedId : ""} onChange={event => setSelectedCards(current => ({ ...current, [item.id]: event.target.value }))}><option value="">Choose a card</option>{creditCards.map(card => <option key={card.id} value={card.id}>{card.name}{card.last_four ? ` · ending ${card.last_four}` : ""}</option>)}</select><button className="primary" disabled={!destinationIsValid || confirmingId === item.id} onClick={() => void confirmCardSettlement(item)}>{confirmingId === item.id ? "Saving…" : "Confirm destination for review"}</button><small>Confirmation keeps this as a review item. FinTrack will not add a ledger transaction.</small></>}</>}{item.review_status === "reversal_initiated_unconfirmed" && <small role="status">Reversal initiated; settlement is not confirmed. Review before recording.</small>}{item.transaction_reference && <small>Reference: {item.transaction_reference}</small>}<small className="gmail-message-id">Gmail message: {item.gmail_message_id}</small></div>{!isCardPayment && <strong>{money(item.amount_paise)}</strong>}</article>;
  })}</div>}
 </section>;
}
