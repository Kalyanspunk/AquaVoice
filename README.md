# AquaVoice

**Speak. Record. Manage Your Farm.**

AquaVoice is a mobile-first, voice-first farm management PWA for shrimp farmers in India, initially focused on Telugu-speaking farmers in Andhra Pradesh. Phase 1 provides the production-oriented project foundation, visual system, bilingual welcome experience, application routes, and installable web app metadata. It does not connect to authentication, a database, speech services, or AI.

## Requirements

- Node.js 20.9 or newer
- npm 10 or newer

## Installation

```bash
git clone <repository-url>
cd <repository-directory>
npm install
cp .env.example .env.local
```

On Windows PowerShell, use `Copy-Item .env.example .env.local` for the last command. Phase 1 works with every environment value left empty.

## Development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The language selection on the welcome screen is stored only in the current browser.

## Quality commands

```bash
npm run lint
npm run typecheck
npm run build
npm run start
```

`npm run start` serves the production build and should be run after `npm run build`.

## Environment setup

Copy `.env.example` to `.env.local` when beginning integration work. Do not commit `.env.local` or any real credential. Variables prefixed with `NEXT_PUBLIC_` are visible to the browser; privileged service, speech, and AI keys must remain server-only.

No API key is required in Phase 1.

## Current routes

- `/` — bilingual AquaVoice welcome screen
- `/onboarding` — onboarding placeholder
- `/dashboard` — dashboard placeholder
- `/assistant` — honest voice integration preview
- `/ponds` — ponds placeholder
- `/activities` — activities placeholder
- `/reports` — reports placeholder
- `/settings` — settings placeholder

## Project structure

```text
src/app/                 App Router pages, metadata, and manifest
src/components/ui/       Reusable shadcn-style primitives
src/components/layout/   Shared layout and brand components
src/components/voice/    Voice-first interface components
src/components/*/        Feature-owned components as phases add them
src/lib/                 Shared utilities and server integration boundaries
src/hooks/               Reusable React hooks
src/types/               Shared TypeScript domain types
src/config/              Product and runtime-safe configuration
src/data/                Static, non-secret product content
public/icons/            PWA application icons
tests/                   Test strategy and future test suites
docs/                    Architecture decisions and engineering notes
```

Read [PROJECT_SPEC.md](PROJECT_SPEC.md) for the product roadmap and acceptance criteria. Repository-wide development rules live in [AGENTS.md](AGENTS.md).
