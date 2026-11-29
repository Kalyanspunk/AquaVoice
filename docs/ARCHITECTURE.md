# Architecture decisions

## ADR-001: Next.js App Router with server-first rendering

**Status:** accepted for Phase 1.

Route entry points live in `src/app`. Components are Server Components unless they need browser state or APIs. The bilingual welcome experience is a Client Component because it reads and writes `localStorage`; the remaining placeholder routes are server-rendered.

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
