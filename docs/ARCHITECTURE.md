# Architecture decisions

## ADR-001: Next.js App Router with server-first rendering

**Status:** accepted for Phase 1.

Route entry points live in `src/app`. Components are Server Components unless they need browser state or APIs. Welcome and onboarding use standalone layouts. The `(farm)` route group supplies shared navigation for the application screens, which read browser-local state after hydration.

This reduces browser JavaScript, makes server-only integration boundaries natural, and remains compatible with Vercel deployment.

## ADR-002: Feature-oriented component boundaries

Shared visual primitives live in `src/components/ui`, layout elements in `src/components/layout`, and feature components under `dashboard`, `voice`, `ponds`, `activities`, and `reports`. Feature directories may remain empty until their phase begins; placeholder abstractions are not created solely to populate folders.

Provider adapters will live under `src/lib/ai`, `src/lib/speech`, and `src/lib/supabase`. No provider adapter exists in Phase 1 because no external service is connected.

## ADR-003: Runtime validation at trust boundaries

TypeScript protects code at compile time; Zod protects runtime boundaries. Phase 1 uses a schema to validate the persisted language preference. Later phases must validate form input, server actions, database rows where appropriate, and structured AI/provider responses.

## ADR-004: Installable PWA without offline claims

Phase 1 supplies metadata, a manifest, theme colors, and original scalable app icons. It does not register a service worker or cache application data. Offline support must be designed around record integrity and tested before it is advertised.

## ADR-005: Local font stack for multilingual resilience

The initial UI uses a system font stack with `Noto Sans Telugu`, `Nirmala UI`, and `Gautami` fallbacks. This avoids a render-blocking external font request while keeping Telugu text readable on common platforms. A self-hosted font can be evaluated in a later performance and typography pass.

## ADR-006 — Shared local farm records in Phase 2

The app uses a React external store backed by the versioned key `aquavoice-data:v1`. The server renders a stable initial snapshot. After hydration, the browser reads and validates persisted data using Zod. The adapter separates personal setup, a demo workspace created by Explore Demo, and application preferences. It retains the Phase 1 language preference when the versioned key is absent. Storage errors are shown in the UI.

Activity and pond mutations check identifiers and references. Confirmation uses a stable activity ID, with a duplicate check in the data layer. Dashboard and report views derive their totals from the same records. The farm calendar uses Asia/Kolkata date keys and charts preserve missing observations separately from recorded zeros.

The demonstration command adapter accepts predefined sample IDs and returns a draft record, a clarification, a query or an explicit failure. The UI owns the listening, review and confirmation states. Phase 3 can replace local persistence with authenticated repositories. A later speech integration can replace the demonstration adapter.

## ADR-007 — Server-owned account data and atomic activity writes

The `/account` routes establish a verified cookie session on every private load. Server actions verify independently before using the typed Supabase repository. Supabase client requests are uncached. Account state lives in the provider for the current navigation and is fetched from PostgreSQL after a successful write. The public demo still uses the browser store. Sample commands can write only into the explicit demo workspace.

The schema gives each account one farm in this phase. Farm and pond references are checked by composite foreign keys, and subtype tables use generated type discriminators to match activity parents. Reads use owner-scoped RLS. Base table writes are revoked from API roles, and dedicated write functions use explicit caller checks, a fixed search path, and authenticated-only grants. Parent, subtype and idempotency ledger writes share one transaction. The ledger keeps a fingerprint after record deletion to block re-creation by an old retry.

The app treats area and incomplete stocking information as optional during setup. Entered areas must be positive. A planned cycle can hold partial stocking information. The farm uses Asia/Kolkata. Date-only activities use local midnight in PostgreSQL and record the insertion time separately. The database uses `water_quality` and `sale` for app types `water` and `sales`. The read function maps normalized rows into the frontend workspace shape and preserves missing measurements, plus the distinct value zero.

Onboarding drafts are tied to the authenticated owner and removed on successful onboarding. The unique owner constraint and a transaction lock prevent duplicate farms on retry. The account prototype reads one farm snapshot for the existing dashboard and report calculations. Large-account pagination and server-side report aggregation are future scaling work.
