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

## ADR-008 — Authenticated speech capture and transcript review

The account assistant uses `MediaRecorder` to collect WebM/Opus or MP4 audio and Web Audio to measure actual signal levels. The browser stops at 60 seconds, performs conservative size, duration and silence checks, and keeps the result in memory. Quiet or clipped levels are guidance for reviewing the recording. Only an explicit upload sends audio. Transcript review shows the original and keeps any correction in separate temporary state for future command processing.

`POST /api/transcribe` verifies Supabase claims and uses a farm-owner-only RPC before contacting the speech provider. It reads a bounded multipart body, checks the file type and container metadata, enforces limits supported by the container, and combines cancellation with request and provider timeouts. The server-only OpenAI adapter implements the typed provider contract. Automatic mode gives OpenAI vocabulary or language preferences supported by the selected model. The result includes language metadata only when reported by the provider.

PostgreSQL serializes quota reservations per account across server instances. The private ledger holds only the user ID, request ID and timestamp. Accepted IDs prevent repeat provider calls for 24 hours. Subsequent requests prune expired rows in bounded batches, so expired rows can remain during inactivity. Otherwise the same ID may safely retry transient failures before reservation. Deleting the account cascades to its ledger rows.

Audio stays out of application logs and storage. The endpoint and browser fetch use `no-store`. Any future service worker must bypass this route and other authenticated responses. The demo stays on the deterministic sample path, using its explicit browser-local workspace.

## ADR-009 — Server-owned command drafts and revision-bound confirmation

`POST /api/commands` verifies the Supabase account and reads its farm ID and pond names through RLS. OpenAI Responses structured output extracts typed intents and observed transcript spans. The provider receives pond names and aliases, the farm-local date, the active pond and a compact pending context. Farm IDs, user records and unrelated activities stay on the server. The app resolves pond references, validates number evidence and compatible units, and prepares the existing activity model or a scoped query. Common explicit confirmation and cancellation phrases run through deterministic controls.

PostgreSQL leases serialize turns across server instances. Request IDs and a durable per-owner quota guard the paid extraction call. Every successful turn advances the revision. The server signs the bounded draft snapshot with a purpose-specific HMAC bound to the user, farm and conversation. The signing operation uses the existing server-only OpenAI key as key material. Rotating that key invalidates outstanding draft snapshots. Database RPC callers cannot introduce trusted drafts by writing their own snapshot contents. The confirmed preview is revalidated against authorized ponds before producing the terminal confirmation.

The authenticated session holds normalized draft fields and a proposed replacement. Expired rows are inaccessible and subsequent reservations prune them in bounded batches. Validated fields such as a note or product name can contain the relevant excerpt from an utterance. Full transcripts stay out of the database and logs, and the OpenAI request sets `store: false`. The provider’s independent data policies still apply. The browser retains only the active conversation view and latest retry input in memory. The command endpoint has no repository-write or query-execution path.

## ADR-010 — Confirmed voice execution and audited reversal

The command service signs the reviewed snapshot with a dedicated per-environment execution secret when configured. The farm owner, conversation ID, command ID and revision bind its use. On hosted Supabase, PostgreSQL reads the matching key from Vault. A standalone integration database can use the private key table. The generic authenticated activity RPC accepts manual additions. Voice additions use the execution RPC and the same private writer.

The execute route accepts a reference only. It checks the scoped database preview against the activity schema. Inside the write transaction, PostgreSQL locks the conversation and checks the signature, state, current revision, expiry, pond and crop relationship. The server-generated command ID becomes the activity idempotency key. A receipt links the confirmed revision to the actual activity. Parent, detail, timestamps and receipt commit atomically. The same receipt serves recovery after a lost response or browser reload. Requests are rate limited per account. The account store merges verified reads and refreshes the shared workspace.

An explicit Undo is eligible for five minutes on the latest unchanged voice activity. A database revision increments on any activity edit. The reversal uses the existing owner-checked deletion, records the reversal time and retains the command receipt and original activity ID. The activity idempotency ledger continues to prevent recreation after either Undo or ordinary deletion. Sales, expense, mortality, feed and water aggregates continue to use the stored ledger. The RLS-aware activity view supplies occurrence timestamps to readbacks and screens.

## ADR-011 — Read-only reports and authenticated speech synthesis

Report requests use an allowlisted discriminated union and caller-authenticated Supabase reads over the Phase 6 ledger view. Explicit farm and pond checks supplement the underlying row policies. The query endpoint does not write command or farm records. Deterministic analytics reuse the report utilities and sum monetary values in integer paise. The signed conversation snapshot keeps prepared report scope separately from pending activity confirmation.

Server-issued speech tickets bind bilingual text to the authenticated account and expire after 15 minutes. The cloud endpoint accepts those tickets or fixed guidance IDs, applies a bounded per-process quota, and sends only the selected phrase to Sarvam. A tab keeps a small in-memory replay cache and releases audio resources before opening the microphone. Device synthesis selects a local voice in the requested language. No report audio is stored in Supabase.
