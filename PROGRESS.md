# FinTrack Progress

## Phase 1 — Foundation
- [x] Next.js App Router, TypeScript, Tailwind CSS, and ESLint project foundation.
- [x] Supabase SSR/browser clients, email/password authentication, logout, and protected routes.
- [x] Initial profiles, financial accounts, and categories schema with owner RLS.
- [x] Responsive dashboard foundation and project conventions.
- [x] Supabase project configured and user authentication working (confirmed during development).
- [ ] ESLint currently cannot start because installed dependencies are missing `@babel/core`.
- [ ] Production build last failed because Next could not fetch Geist fonts from Google Fonts in the build environment.

## Phase 2A — Navigation and authenticated placeholders
- [x] Sidebar and mobile navigation use route links with URL-based active state; Overview links to `/`.
- [x] Authenticated placeholder routes exist for Accounts, Transactions, Budgets, Analytics, and Settings.
- [x] `/budgets` is included in the protected middleware matcher.
- [x] Mobile drawer supports links, active state, overlay/close/Escape dismissal, and background scroll lock.
- [x] Shared back button works on mobile and desktop secondary pages and falls back to `/` without an in-app history entry.
- [x] TypeScript checks passed after navigation work.

## Phase 2B — Accounts management
- [x] Account list, create, edit, archive, and loading/empty/error states implemented with authenticated Supabase access and RLS.
- [x] Account creation supplies `user_id` from `auth.getUser()`; browser form does not provide ownership.
- [x] User manually confirmed Accounts management works.
- [ ] Cross-user isolation has not been independently tested in this workspace.

## Phase 2C — Transactions and categories
- [x] Transactions migration uses positive integer paise, one-row transfers, owner RLS, and composite owner foreign keys for account/category references.
- [x] Transaction creation, editing, deletion, filtering, and transfer support implemented.
- [x] Categories use the existing table with active/archived state, active-name uniqueness, and owner RLS.
- [x] Category creation supplies the validated Supabase user ID; category type edits are blocked when transactions reference the category.
- [x] User manually confirmed category creation and transaction creation/management work.
- [x] Transaction forms show active categories matching income/expense type and no category for transfers.
- [ ] Automated transaction arithmetic, filtering, and cross-user isolation tests were not run in this workspace.

## Phase 2D — Real dashboard data and Home transaction entry
- [x] Home loads active accounts and authenticated transaction data through the server Supabase client.
- [x] Account balances use opening balance plus income, less expenses and transfers sent, plus transfers received. Monthly income/expense excludes transfers. Recent transactions and account overview are shown.
- [x] Home Add Transaction reuses the shared transaction composer, supports income/expense/transfer, shows success/errors, and refreshes dashboard data after save.
- [x] User manually confirmed Home Add Transaction works and dashboard financial information is correct.
- [ ] Automated dashboard calculation tests were not run in this workspace.

## Phase 3A — Secure Gmail OAuth connection
- [x] Google OAuth authorization-code flow uses Gmail read-only scope, signed state bound to Supabase user, and HTTP-only state cookie.
- [x] Tokens are AES-256-GCM encrypted server-side and stored in an owner-RLS-protected `gmail_connections` table. No service-role credential or token is exposed to browser code.
- [x] Server refreshes expired access tokens; cancellation and authorization/configuration failures have status handling.
- [x] User manually confirmed Gmail OAuth connection works and remains connected after page refresh.
- [x] Gmail OAuth configuration and its Supabase migration are therefore applied in the user’s environment (manual confirmation of working connection).
- [ ] Cancellation, token-expiry, revocation, and cross-user isolation edge cases have not been independently tested.
- [ ] Phase 3B email scanning and transaction extraction have not started.

## Phase 3B — Gmail detection and review (in progress)
- [x] Added Settings `Fetch Transactions` action, server-side Gmail API list/get requests, bounded pagination (up to five 100-message pages from the last 180 days), and an extracted-details review list.
- [x] Gmail bodies are processed in server memory only. Persisted records contain owner, Gmail message ID, extracted INR amount/type/date/description/payment-source/sender, and creation time; raw body/subject is not stored or returned.
- [x] Added message deduplication unique on `(user_id, gmail_message_id)` and owner-based RLS on the new review table. No extracted item is inserted into `transactions`.
- [x] Heuristics skip OTP/promotional/unrelated balance alert and credit-card bill-payment emails, distinguish refunds/transfers/income/expenses, require one explicit INR amount and an explicit transaction date in message text, and ignore uncertain cases.
- [x] Uses the existing Gmail read-only scope and server-side token refresh helper; revoked access prompts reconnect.
- [x] `npx tsc --noEmit` passed after implementation.
- [ ] Production build attempted and failed because Next could not fetch Geist/Geist Mono from Google Fonts in this environment.
- [ ] Gmail scanning, extraction accuracy, API pagination, duplicate handling, and cross-user isolation have not been tested against a live mailbox.
- [ ] Apply `supabase/migrations/202612250001_gmail_detected_transactions.sql` in Supabase before using Fetch Transactions.
- [ ] Extraction is deliberately conservative and regex-based; bank email formats vary, so unmatched/ambiguous messages are skipped. No ML or paid service is used.
- [x] Investigated delayed POST 401/disconnected behavior without starting a scan. Confirmed the scanner deleted Gmail connection rows on any Gmail 401 or 403, and the status endpoint deleted rows on any token refresh failure. The scan also made up to 500 message-detail requests serially with one access token, explaining long request duration and possible token expiry mid-scan.
- [x] Removed automatic connection deletion from scan/status failures. A Gmail 401 triggers one forced server-side refresh and retry; only explicit OAuth `invalid_grant` reports reauthorization required. Gmail 403, 429, network, timeout, and other upstream failures are reported as temporary and retain stored credentials.
- [x] Changed message detail fetches to bounded parallel batches and persist each successful batch as it completes, preserving detections if a later batch/page fails. Existing user/message uniqueness remains.
- [x] Confirmed Settings performs one status GET and one review-list GET on mount; it does not automatically POST a scan. The only other status GET is user-triggered disconnect/status refresh.
- [x] `npx tsc --noEmit` passed after scan failure handling changes.
- [ ] No Gmail fetch was run for this investigation. Live verification of 401 refresh, temporary error retention, and partial persistence remains outstanding.
- [x] Added redacted Gmail scan diagnostics for current operation stage, Gmail status/reason code, refresh attempt/result, batch/page counts, and database operation/code/message. UI now displays safe stage/status/reason and refreshes the review list after failures so prior successful batches remain visible.
- [x] `npx tsc --noEmit` passed after diagnostic instrumentation.
- [ ] The specific upstream cause of the observed 502 is not knowable from the old generic response alone. Inspect the new `[gmail-scan]` / `[gmail-token]` deployment log event on the next user-initiated scan; no scan was initiated during this investigation.
- [x] Implemented targeted Gmail `rateLimitExceeded`/429 exponential backoff with jitter, five total attempts, and capped `Retry-After` handling. Successful batches remain saved; failed message IDs alone are kept at the resume cursor.
- [x] Added per-user durable scan queue/cursor and atomic five-minute scan lease via `claim_gmail_scan()`. The scan refreshes its lease during discovery and after each batch. Progress GET polling is read-only; a second POST receives 409 while a scan is active. A short 300ms pause separates successful batches.
- [x] Settings displays live processed/total progress while a manually started scan is running, plus clear resumable rate-limit messaging. No scan is triggered automatically.
- [x] `npx tsc --noEmit` passed after resumable rate-limit handling.
- [ ] Apply `supabase/migrations/202612260001_gmail_scan_progress.sql` before using resumable scanning. Rate-limit recovery and concurrent-scan behavior have not been exercised against a live Gmail mailbox.
- [x] Fixed completed-scan handling: a normal Fetch action now reports the saved completed scan instead of discovering the same 500-message window again. A separately labelled “Scan for new emails” action explicitly requests a fresh scan.
- [x] Updated the lease claim to preserve `scan_status` while locking. Previously, the claim changed a completed row to `running` before the route inspected it, which made completed scans look resumable and caused them to restart.
- [x] Progress now distinguishes listed Gmail message IDs from successfully downloaded message details. Durable counters track each conservative extraction rejection rule, duplicate skips, inserted suggestions, and database insert failures.
- [x] Review rows continue to load from the owner-filtered `gmail_detected_transactions` query; no scan or ledger write was run during this investigation.
- [x] Settings now surfaces review-query failures instead of silently presenting an empty review list when saved rows could not be loaded.
- [ ] Past zero-suggestion cause cannot be classified from the current persisted state: the previous schema had no per-rule diagnostics. A successful scan completion with zero additions means no candidate passed extraction or all candidates conflicted with existing unique message IDs; an insert error would have returned a failed scan. The live authenticated Supabase state could not be queried from this workspace.
- [ ] Apply `supabase/migrations/202612270001_gmail_scan_diagnostics.sql` to enable detailed diagnostics and the corrected scan-claim function. New diagnostic counters have not been verified against a live mailbox.
- [x] `npx tsc --noEmit` passed after scan completion and diagnostics changes.
- [x] Added HDFC-style `Rs.25000.00` UPI debit parsing, `DD-MM-YY` date support, explicit debit classification, VPA payee description, bank sender normalization, UPI method, and transaction reference extraction. Account identifiers are reduced to the last four digits before persistence and display.
- [x] Added conservative exclusions for UPI collect requests and pending/failed/declined notifications; existing OTP and amount/date validation remains in place.
- [x] Added sanitized parser tests for the HDFC debit fixture, Rs/Rs./INR/₹ amounts, two-digit-year dates, debit/credit/refund/transfer, and failed/pending/collect/OTP cases. `node --test src/lib/gmail/extract.test.mjs` passed (5 tests); `npx tsc --noEmit` passed.
- [x] Rejected Gmail message IDs are now stored separately from the pending queue and can be reprocessed only through an explicit Settings action. Reprocessing requests only those message details and preserves existing review rows and deduplication.
- [ ] Rejected IDs from scans completed before this tracking was deployed were not persisted and cannot be reconstructed from aggregate counters. To revisit those legacy rejects, the user must explicitly start a fresh scan; no scan was started during this change.
- [ ] Apply `supabase/migrations/202612280001_gmail_hdfc_extraction.sql` after the earlier Gmail detection, scan-progress, and scan-diagnostics migrations. It adds payment method/reference fields and the rejected-message queue; RLS ownership policies remain unchanged.
- [x] Added a confirmed “Reset Gmail Scan” Settings action and authenticated owner-scoped reset RPC. It clears only the caller's progress row and refuses to reset while that user's scan lease is active; OAuth credentials and detected review records are untouched.
- [x] An idle reset state now causes the next manual Fetch Transactions request to discover Gmail message IDs again. Existing `(user_id, gmail_message_id)` deduplication remains in place.
- [ ] Apply `supabase/migrations/202612290001_gmail_scan_reset.sql` after the scan-state migrations. Reset/active-scan race behavior has not been exercised against Supabase; no scan or reset was run during implementation.
- [x] Confirmed the scanner invokes the shared HDFC-capable extractor for each successfully downloaded Gmail message. The body reader previously decoded only `text/plain`; HTML-only or HTML-fallback notifications produced an empty extraction body and were counted as missing INR amounts.
- [x] Added recursive MIME decoding that prefers plain text and falls back to sanitized HTML-to-text, including common HTML entity decoding. Added sanitized HTML and multipart fixtures; the HDFC plain-text fixture remains passing.
- [x] Split new amount rejection counters into no INR marker, marker without a supported numeric amount, and multiple INR markers/matches; retained the old aggregate key for historical counters. Safe batch logs now include plain-text/HTML-fallback/missing-body totals and rejection pattern counts without email content or identifiers.
- [ ] The observed 169 historical amount rejections cannot be attributed to HTML-only content without their original messages. No real message examples were inspected and no scan was run; real mailbox success remains unverified.
- [x] `node --test src/lib/gmail/extract.test.mjs` passed all 7 tests, `npx tsc --noEmit` passed, and `git diff --check` passed. No migration is required for this MIME/parser instrumentation because rejection details remain in the existing JSONB counter column.
- [x] Confirmed `src/app/api/gmail/transactions/route.ts` calls the shared extractor on the parsed Gmail `messages.get` response. Added plain-text preference and decoded HTML fallback for nested MIME parts; batch logs expose only body-format and rejection counts.
- [x] Split current amount rejections into missing marker, marker with unsupported value, and multiple markers, while retaining historical `amount_missing_or_ambiguous` reporting. No message body or financial identifiers are logged.
- [x] `node --test src/lib/gmail/extract.test.mjs` passed 7 sanitized tests, including the HDFC plain-text fixture and HTML/multipart MIME fixtures. `npx tsc --noEmit` and `git diff --check` passed. Live Gmail extraction remains unverified; no scan was run.
- [x] Added assertions for separate missing-marker, malformed-marker, multiple-match, and no-readable-body rejection codes; extraction suite passes 8 tests after this diagnostic addition.
- [x] Added HDFC credit card purchase extraction as an expense and initiated reversal extraction as a refund candidate with `reversal_initiated_unconfirmed` review status. The review UI explicitly warns that initiation does not confirm settlement.
- [x] Added sanitized purchase/reversal fixtures using a synthetic card suffix, plus negative tests for declined card purchases and credit card bill payments. UPI extraction, unique message deduplication, and review-only storage are unchanged.
- [ ] Apply `supabase/migrations/202612300001_gmail_card_alert_review_status.sql` to persist the unconfirmed-reversal review status. It adds one constrained column to the detected suggestion table; it does not change RLS.
- [x] `node --test src/lib/gmail/extract.test.mjs` passed all 11 parser tests; `npx tsc --noEmit` and `git diff --check` passed. No live Gmail scan was run.
- [x] Added conservative HDFC UPI settlement detection when the alert explicitly names CRED Club and reports a completed debit. The suggestion stores integer paise, the transaction date, UPI method, source-account last four only, bank sender, and UPI reference; it is typed as `credit_card_payment`, never as income or expense.
- [x] Added active credit-card destination matching by explicitly extracted card suffix, or a suggested card only when exactly one active card exists. Multiple/ambiguous cards require selection; no active card requires adding one. Account settings can retain only four card digits for matching.
- [x] Gmail review now labels settlement suggestions, shows source and destination, permits a different destination card, and confirms a selected card through an owner-checked server RPC. Confirmation remains review-only and does not create a ledger transaction. Existing per-user Gmail message-ID upsert deduplication is unchanged.
- [x] Added sanitized CRED settlement and explicit-card-suffix fixtures/tests, plus tests for ordinary UPI expense classification, failed/ambiguous CRED alerts, destination matching states, and Gmail message-ID deduplication.
- [ ] Apply `supabase/migrations/202612310001_gmail_cred_card_settlements.sql` in Supabase. It adds optional four-digit account suffixes and constrained review-suggestion destination/status fields plus an authenticated owner-checking confirmation RPC. It does not alter RLS policies or ledger tables.
- [x] `node --test src/lib/gmail/extract.test.mjs` passed 16 tests; `npx tsc --noEmit` and `git diff --check` passed. Live Gmail and Supabase migration behavior remain unverified; no Gmail scan was run.
- [ ] There is no separate CRED confirmation email parser, so cross-email duplicate matching is not added. The supported HDFC alert is deduplicated by the existing unique `(user_id, gmail_message_id)` key and conflict-ignoring upsert; amount-only matching is not used.
- [x] Investigated the reported HDFC CRED alert still showing as an expense. The extractor detects explicit CRED Club UPI debits before the generic expense rule, and the route passes the resulting transaction type directly to the database. The stale classification came from the duplicate path: `ignoreDuplicates: true` skipped the existing Gmail message ID and never corrected its previously stored expense suggestion.
- [x] Added a narrowly scoped authenticated RPC that reclassifies only the caller's existing UPI expense whose saved description contains CRED Club, when the current extractor has positively classified that same Gmail message ID as a card settlement. It preserves the existing row and message-ID uniqueness and does not touch ledger transactions or other expenses. Batch diagnostics report the number corrected.
- [x] Added regression assertions for the sanitized CRED fixture's type, paise amount, date and recipient, matching behavior, ordinary UPI expenses, duplicate persistence flow, and review UI mapping.
- [ ] Apply `supabase/migrations/202612310002_reclassify_existing_gmail_cred_settlements.sql` after `202612310001_gmail_cred_card_settlements.sql`. It adds an authenticated, owner-checked RPC and does not change RLS policies.
- [x] `node --test src/lib/gmail/extract.test.mjs`, `npx tsc --noEmit`, and `git diff --check` passed. No scan or scan-state reset was run. Runtime correction of the user's existing row remains unverified until the migration is applied and the user manually runs a scan.

## Historical Next.js prerender work
- [x] Found no render-time `Date.now()`/`new Date()` clock calls in the dashboard. Request-specific Supabase auth runs behind `connection()` and the route uses `export const instant = false` with Cache Components.
- [x] Removed unsupported `dynamic = "force-dynamic"` exports from Gmail route handlers. Next.js 16 Cache Components remains enabled.
- [x] TypeScript checks passed after the route configuration change.
- [ ] Production build verification remains blocked by Google Fonts network fetch failure; this is separate from the fixed route config error.
