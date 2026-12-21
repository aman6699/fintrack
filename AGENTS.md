# Project conventions
- Use Next.js App Router, TypeScript, and the existing `src/` structure.
- Keep server-only access and browser access in separate Supabase helpers under `src/lib/supabase`.
- Use only the public anon key in client code; never commit credentials or expose service-role keys.
- Protect authenticated routes on the server and enforce ownership with Supabase RLS.
- Keep UI responsive, accessible, and dependency-light. Clearly label all illustrative financial data.
- Do not implement Gmail, AI assistant, CRED, or Google Pay integrations without an approved phase.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
