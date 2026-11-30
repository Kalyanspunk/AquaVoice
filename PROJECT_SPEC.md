# AquaVoice Project Specification

## Product vision

AquaVoice is a production-oriented, mobile-first, voice-first progressive web application for shrimp farmers in India. It should make daily farm record-keeping feel as natural as speaking to a trusted assistant: **Speak. Record. Manage Your Farm.**

The first market is Telugu-speaking shrimp farmers in Andhra Pradesh. The product will accept Telugu, English, and naturally mixed speech, convert it into reviewable farm records, and answer questions from the farmer's own data with clear spoken and written responses.

## Target users

- Primary: shrimp farm owners and day-to-day operators in Andhra Pradesh, including users who are more comfortable speaking Telugu than typing.
- Secondary: supervisors and family members who review pond activity, expenses, medicines, and operational history.
- Usage context: outdoors, one-handed, on intermittent mobile connections, with limited time and varying levels of digital literacy.

## Voice-first interaction principles

1. Voice is the shortest path to every frequent recording task; forms are a review and fallback mechanism.
2. Let farmers speak naturally in Telugu, English, or mixed language without learning rigid commands.
3. Always show what the system heard and what it proposes to record before committing material changes.
4. Ask a short clarification when a required value is missing or ambiguous; never silently invent farm data.
5. Use plain, locally understandable language and short spoken responses.
6. Make recording status, errors, permissions, and recovery actions obvious in both visual and audible form.
7. Keep core targets at least 44×44 pixels and support one-handed mobile use.
8. Provide a non-voice path when speech is impractical, inaccessible, or unavailable.

## Core MVP features

- Farm and pond setup.
- Secure user authentication and farm-level data isolation.
- Voice and manual capture for feed, water quality, mortality, expenses, medicines, and general pond activities.
- Confirmation and correction of parsed records before storage.
- Searchable activity history by pond, date, and activity type.
- Natural-language questions grounded only in the user's farm records.
- Spoken and written responses with source records or dates where useful.
- Basic operational summaries and exportable records.
- Telugu and English interface preferences.

## Proposed architecture

- **Client:** Next.js App Router, React, strict TypeScript, Tailwind CSS, shadcn/ui patterns, and Lucide icons.
- **Rendering:** Server Components by default; Client Components only for browser state and interactive controls.
- **Validation:** Zod schemas at every input boundary, including browser input, server actions, integration responses, and AI-generated structures.
- **Data and identity:** Supabase Auth and PostgreSQL with row-level security, ownership fields, and a browser-only demo workspace.
- **Voice and AI:** server-only speech and command providers under `src/lib/speech` and `src/lib/ai`. Provider secrets stay on the server.
- **Domain organization:** route entry points in `src/app`; reusable UI in `src/components`; provider and validation boundaries in `src/lib`; shared types, configuration, and static data in their dedicated directories.
- **Deployment:** Vercel-compatible builds with environment-specific secret configuration.
- **PWA:** installable manifest and icons in Phase 1; offline behavior only after an explicit, tested caching design.

See `docs/ARCHITECTURE.md` for the initial architecture decisions and directory responsibilities.

## Eight-phase development roadmap

### Phase 1 — Project foundation

Establish the application structure, design tokens, responsive bilingual welcome screen, route placeholders, PWA metadata, documentation, and quality gates. No live services.

### Phase 2 — Farm onboarding and interaction design

Implemented a bilingual, mobile-first frontend prototype with three-step onboarding, local farm and pond editing, a shared farm dashboard, and a sample voice workflow. Explicitly selecting Explore Demo opens Sri Lakshmi Aqua Farm and its three Vannamei ponds. Confirmed demo entries can be corrected or deleted and update the dashboard, history and reports.

The prototype validates versioned, browser-local snapshots with Zod. Personal setup and demo records have distinct workspaces. Dates use the Asia/Kolkata farm calendar. The deterministic assistant covers sample transcripts, clarification, editable confirmation, retry and feed questions. Recharts displays aggregates with equivalent text tables.

### Phase 3 — Authentication and data layer

Phase 3 implements email and password authentication, protected account screens, resumable onboarding, farm and pond persistence, and manual activity CRUD through authenticated server actions. Demo Mode and account data use separate repositories. The PostgreSQL migrations enforce ownership, relationships, atomic activity writes and idempotency. Hosted acceptance requires migration review and verification with dedicated accounts.

### Phase 4 — Microphone and transcription

Record up to 60 seconds of audio with browser microphone controls and a live audio level. Let signed-in farmers send audio for Telugu, English or mixed-language transcription and review, edit or repeat the result. Support manual activity writes through the existing workflow and sample commands through Demo Mode.

### Phase 5 — Command processing and activity confirmation

Extract seven activity types and nine farm question types from transcripts. Validate pond identities, dates, numbers and units. Keep a pending draft across spoken clarification and correction turns and require separate confirmation of the current revision. Confirmation prepares a validated draft for execution in Phase 6. Questions are prepared for Phase 7.

### Phase 6 — Execute confirmed activity commands

Execute the current signed and explicitly confirmed command revision through the existing PostgreSQL activity transaction. Preserve dates, optional local times, voice source and supported detail fields. Read back the stored result, refresh the existing ledger views, and offer audited Undo for the latest unchanged entry within five minutes. Recover verified results after interrupted requests.

### Phase 7 — Farm questions, spoken replies and reports

Execute 15 allowlisted farm queries against authenticated, row-level-secured ledger records. Provide daily, weekly, and monthly summaries, contextual date and pond follow-ups, and Telugu and English written and spoken responses. Support Sarvam cloud synthesis and local browser voices, with explicit playback preferences and microphone coordination.

### Phase 8 — Security hardening and pilot launch

Complete threat modeling, penetration testing, privacy review, load testing, multilingual usability trials, incident runbooks, production monitoring, farmer onboarding, and a measured Andhra Pradesh pilot.

## Security requirements

- Keep Supabase service keys, AI keys, speech keys, and all privileged credentials server-only.
- Validate and normalize all user input and all AI/provider output with explicit schemas.
- Enforce least privilege, database row-level security, and farm-level tenant isolation.
- Require authenticated authorization checks on every data read and mutation; never trust a client-provided owner ID.
- Use secure, HTTP-only session handling and protect state-changing operations against CSRF where applicable.
- Encrypt data in transit and use managed encryption at rest.
- Minimize collected personal data and define retention, export, and deletion policies before production use.
- Treat transcripts and farm records as sensitive. Redact secrets and personal data from logs and model telemetry.
- Record auditable changes for important farm records, including corrections and actor identity.
- Defend AI boundaries against prompt injection, tool misuse, ungrounded answers, and malformed structured output.
- Fail closed and report real errors. Never fabricate a successful database, speech, or AI response.
- Keep dependencies updated and run automated lint, type, build, and security checks before release.

## MVP acceptance criteria

- A farmer can complete farm and pond setup on a mobile device in Telugu or English.
- A farmer can record each supported activity by voice and can review or correct the transcript and parsed fields before saving.
- Required ambiguity produces a clarification request rather than invented data.
- Saved records persist securely, are isolated to the authorized farm, and appear correctly in activity history.
- A farmer can ask a supported question and receive a written and spoken answer grounded in identifiable farm records.
- Manual entry remains available when microphone access is denied or speech processing fails.
- The application meets agreed accessibility checks, uses 44px minimum touch targets, and works at supported mobile breakpoints.
- No secret appears in a browser bundle, client log, repository, or error response.
- Critical flows have automated tests, and lint, strict type checking, and production build all pass.
- Installation behavior and any supported connectivity limitations are accurately communicated; offline support is not claimed unless tested.

## Current phase boundary

Phase 7 adds read-only farm reports, spoken clarification and confirmation, and verified saved responses. It reuses the Phase 6 ledger view, transaction, and signing secret. Cloud synthesis is optional and depends on server configuration. Dedicated account acceptance and physical-device audio checks are required before Phase 8 deployment and pilot preparation.
