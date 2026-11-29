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
- **Data and identity (later phase):** Supabase Auth and PostgreSQL with row-level security and auditable ownership fields.
- **Voice and AI (later phase):** server-only adapters under `src/lib/speech` and `src/lib/ai`; provider secrets never enter client bundles.
- **Domain organization:** route entry points in `src/app`; reusable UI in `src/components`; provider and validation boundaries in `src/lib`; shared types, configuration, and static data in their dedicated directories.
- **Deployment:** Vercel-compatible builds with environment-specific secret configuration.
- **PWA:** installable manifest and icons in Phase 1; offline behavior only after an explicit, tested caching design.

See `docs/ARCHITECTURE.md` for the initial architecture decisions and directory responsibilities.

## Eight-phase development roadmap

### Phase 1 — Project foundation

Establish the application structure, design tokens, responsive bilingual welcome screen, route placeholders, PWA metadata, documentation, and quality gates. No live services.

### Phase 2 — Farm onboarding and interaction design

Design and implement accessible onboarding, farm/pond setup flows, navigation, reusable domain UI, manual review forms, and realistic local fixtures. Finalize the core domain vocabulary in Telugu and English.

### Phase 3 — Authentication and data layer

Integrate Supabase Auth and PostgreSQL, design migrations, enforce row-level security, add typed repositories, and connect farm and pond persistence. Establish audit fields and backup/recovery practices.

### Phase 4 — Activity records

Implement validated manual capture and lifecycle management for feed, water quality, mortality, expenses, medicines, and notes. Add activity history, filters, corrections, and pond-aware context.

### Phase 5 — Speech pipeline

Add explicit microphone permission flows, recording controls, server-side speech-to-text, Telugu/English language handling, transcript review, and text-to-speech responses. Measure latency and transcription failure modes.

### Phase 6 — AI command and question handling

Introduce server-side structured command parsing, clarification flows, grounded farm-record questions, schema validation, confidence handling, prompt-injection defenses, and comprehensive evaluation cases.

### Phase 7 — Reports and operational readiness

Build useful summaries and exports without overstating predictive capabilities. Add observability, support workflows, performance budgets, accessibility remediation, and carefully scoped connectivity resilience.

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

Only Phase 1 is implemented. Authentication, data persistence, speech recognition, text-to-speech, AI parsing, analytics, payments, and live API endpoints are intentionally deferred.
