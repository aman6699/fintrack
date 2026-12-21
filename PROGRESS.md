# Progress

## Phase 1
- [x] Verified existing Next.js App Router, TypeScript, Tailwind CSS, and ESLint setup.
- [x] Added Supabase SSR/browser clients and email/password sign-in, logout, and route protection.
- [x] Added initial schema migration with RLS.
- [x] Added responsive sample dashboard and navigation.
- [x] Added project conventions and requirements.
- [ ] Run lint, TypeScript, and production build.
- [ ] Configure Supabase project credentials and Auth user manually.

No Phase 2 work has started.

## Phase 2A navigation (in progress)
- [x] Replaced dashboard sidebar and mobile navigation state buttons with Next.js links.
- [x] Active navigation styling now derives from the current pathname.
- [x] Added `/budgets` to the authenticated middleware matcher.
- [x] Added authenticated placeholder pages at `/accounts`, `/transactions`, `/budgets`, `/analytics`, and `/settings` with consistent headings and descriptions; no financial functionality or data was added.
- [x] TypeScript passed (`npx tsc --noEmit`).
- [ ] ESLint could not start: missing `@babel/core` in installed dependency tree; no lint results produced.
- [x] Added `export const instant = false` to all five placeholder routes, matching the working Home route's Next.js 16.5.3 blocking-route configuration. Supabase auth checks and `connection()` remain intact.
- [x] TypeScript passed after the blocking-route configuration update.
- [x] Renamed the `/` navigation item to Overview (active state remains URL-derived) and added an accessible mobile-only back button on secondary placeholder pages, with history and `/` fallback.
- [x] TypeScript passed after navigation adjustments (`npx tsc --noEmit`).
- [x] Fixed desktop sidebar navigation: it now includes Overview, Accounts, Transactions, Budgets, Analytics, and Settings as route links. Kept mobile navigation intact and restored its link styling after conversion to `Link` elements.
- [x] TypeScript passed after sidebar fix (`npx tsc --noEmit`).
- [x] Added a mobile navigation drawer opened by the hamburger, with route links and active styling; it closes via link selection, overlay, close button, or Escape and locks background scrolling while open. Existing bottom navigation and desktop sidebar remain unchanged.
- [x] TypeScript passed after mobile drawer implementation (`npx tsc --noEmit`).

## Phase 2B — Accounts management
- [x] Inspected the existing migration: account fields are `id`, `user_id`, `name`, `account_type`, `currency_code`, `opening_balance`, `is_active`, `created_at`, and `updated_at`; RLS restricts all access to rows whose `user_id = auth.uid()`.
- [x] Implemented account listing, create, edit, and archive with authenticated Supabase client operations and loading, empty, and error states. No balance input or financial calculations were added.
- [x] Supported schema account types: checking (shown as Bank account), savings, cash, credit card, investment, and other. The schema has no institution field and no wallet type, so neither can be stored; no migration was added.
- [x] TypeScript passed (`npx tsc --noEmit`).
- [ ] ESLint blocked by missing `@babel/core` in installed dependencies.
- [ ] Live Supabase CRUD could not be exercised in this environment; verify create/list/edit/archive against the configured project.
- [x] RLS insert failure root cause identified: the account creation insert omitted required `user_id`, so the policy `WITH CHECK (auth.uid() = user_id)` rejected it. `profiles` is not a required relationship for account rows; the FK targets `auth.users(id)` directly.
- [x] Account creation now obtains the validated Supabase session user via `auth.getUser()` and inserts that user's ID as `user_id`. No browser form field controls ownership. Existing RLS policy still enforces ownership for insert and all CRUD access.
- [x] `npx tsc --noEmit` passed after the fix.
- [ ] Authenticated create and cross-user isolation could not be exercised without a live Supabase session/project test setup; verify in Supabase before considering CRUD runtime-tested.

## Phase 2C — Transactions management
- [x] Inspected the existing schema and confirmed there were no transaction/ledger tables. Accounts and categories are owned by `user_id` with RLS; existing account types and category shape are unchanged.
- [x] Added a new transactions migration: integer `amount_paise`, transaction kind, date, notes, source account, optional destination, and category. Composite ownership foreign keys ensure all account/category references belong to the transaction owner; RLS applies `auth.uid() = user_id` for all operations.
- [x] Transfers are one row with distinct source/destination accounts and no category, preserving separation from income/expense rows for future analytics.
- [x] Added transaction list, income/expense/transfer creation, edit, confirmed delete, account/category/date/type filters, and loading/empty/error states.
- [x] Input rupees are parsed as decimal text into integer paise; database requires positive amounts. Browser user ID is taken from validated Supabase auth, not form fields.
- [x] `npx tsc --noEmit` passed.
- [ ] ESLint unavailable: installed dependencies are missing `@babel/core`.

## Phase 2D — Dashboard and Home transaction entry
- [x] Extracted the existing transaction creation/edit composer and authenticated Supabase save logic into a shared component. Transactions and Home both use it; Home supports expense, income, and transfer with the same account/category validation.
- [x] Home Add Transaction closes on success, shows a success status, and calls `router.refresh()` to reload dashboard data; save failures stay visible in the form.
- [x] Home now reads active accounts and the authenticated user's transactions through the server Supabase client under existing RLS.
- [x] Account balances are calculated in paise as opening balance plus income, less expenses, less transfers sent, plus transfers received. Only active accounts are included. INR aggregate total sums INR account balances; each account displays in its stored currency.
- [x] Current-month income and expenses sum only matching transaction types; transfers are excluded. Recent transactions show the latest five records. Empty account and transaction states are shown, and failed requests display an error without fabricated numeric totals.
- [x] `npx tsc --noEmit` passed after Tasks 1 and 2.
- [ ] ESLint could not start because `@babel/core` is missing from the existing dependency tree.
- [ ] Could not run authenticated Home/transaction integration tests against a live Supabase project; verify with real session data, including transfers, before treating runtime figures as validated.
- [ ] Live Supabase CRUD, filtering, and cross-user isolation could not be tested in this environment. Apply the new migration before using the Transactions page.
- [x] Confirmed each transaction form has one `transaction_date` picker; From/To date inputs are only history filters. Transfers use that same single transaction date.
- [x] Made the shared secondary-page back button visible on desktop/laptop as well as mobile. It uses Next.js history only when an in-app history index exists, otherwise returns to `/`; the main dashboard has no back button.
- [x] `npx tsc --noEmit` passed after these UX corrections.
- [x] Added manual Categories management under Settings using the existing `categories` table: active/archived lists, create, safe edit, and archive. Category IDs and ownership use the authenticated Supabase session/RLS.
- [x] Added a migration adding `is_active` and an active-only unique index per user/type/name. Existing categories remain active by default; existing transaction references are preserved.
- [x] Transaction forms now load active categories only, filter by income/expense type, omit categories for transfers, and link to Settings with a helpful message when no applicable category exists. The list reloads when returning to the Transactions page.
- [x] Category type edits are blocked when existing transactions reference the category; archive preserves references.
- [x] `npx tsc --noEmit` passed for category management and transaction integration.
- [ ] Live create/edit/archive and type-specific category selection could not be tested without a configured Supabase session.
- [ ] Apply `supabase/migrations/202612230001_category_archiving.sql` in Supabase before using the new category UI; ESLint status remains blocked by missing `@babel/core`.
- [x] Category RLS insert failure diagnosed: the existing owner policy is `FOR ALL` with `USING (auth.uid() = user_id)` and `WITH CHECK (auth.uid() = user_id)`, and RLS is enabled. Category creation omitted the required `user_id`, unlike the corrected account insert. No schema trigger/profile dependency conflicts were found.
- [x] Category creation now reads the authenticated user with `auth.getUser()` and supplies that session ID; no form-provided owner ID is trusted. Existing RLS remains the enforcement boundary.
- [x] `npx tsc --noEmit` passed. No SQL migration is required for this insert fix.

## Dashboard prerender investigation
- [x] Project-wide search and Home render-path review found no `Date.now()`, `new Date()`, performance clock reads, or time-derived dashboard sample values.
- [x] Root cause: Cache Components is enabled in `next.config.ts`; Home performs request-dependent Supabase cookie/auth access without first establishing the request boundary. Next.js prerendering reached unstable request-time work. Added `connection()` at the start of Home, before Supabase access.
- [x] TypeScript check passed (`npx tsc --noEmit`).
- [ ] ESLint could not run: installed dependency tree is missing `@babel/core` (ESLint 9.39.5 / eslint-config-next); no lint findings were produced.
- [ ] Live Home route verification is pending: no dev server was running to restart in this session. Clear `.next` and restart the app to verify against the configured Supabase session.

## Blocking RouteServer follow-up
- [x] Confirmed Next.js 16.5.3 supports the App Router `instant` segment config by inspecting installed `app-segment-config.d.ts` and runtime implementation.
- [x] Root cause: Home performs uncached, request-specific Supabase session/auth work while Cache Components (`cacheComponents: true`) is enabled. `connection()` marks request-time execution, but the route still needs an explicit blocking-route opt-out from instant-navigation prerendering. Added `export const instant = false` to the Home page only; authentication remains in place and user session data is not cached.
- [x] Cleared `.next` and attempted `npm run dev`; startup was blocked by environment `listen EPERM` on `0.0.0.0:3000`, so live route rendering could not be verified here.
- [x] `npx tsc --noEmit` passed.
- [ ] `npm run lint` remains blocked because the installed dependency tree is missing `@babel/core`.
