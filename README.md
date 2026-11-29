# AquaVoice

**Speak. Record. Manage Your Farm.**

AquaVoice is a mobile-first, voice-first farm management PWA for shrimp farmers in India, initially focused on Telugu-speaking farmers in Andhra Pradesh. Phase 3 adds Supabase Auth and an authenticated workspace for farm setup, ponds, activity records and reports. **Explore Demo** still opens Sri Lakshmi Aqua Farm in the browser and supports built-in sample transcripts in English and Telugu.

## Requirements

- Node.js 22 or newer
- npm 10 or newer

## Installation

```bash
git clone <repository-url>
cd <repository-directory>
npm install
cp .env.example .env.local
```

On Windows PowerShell, use `Copy-Item .env.example .env.local` for the last command. Demo Mode works with the settings left empty.

## Development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Choose **Explore Demo** to practice sample commands. With a configured and migrated Supabase project, choose **Get started** to register or **Sign in**. Confirm the email and complete farm setup. In your account workspace, **History → Add activity** saves a validated manual record to Supabase.

## Quality commands

```bash
npm run lint
npm run typecheck
npm run build
npm test
npm run test:db
npm run db:types
npx playwright install chromium
npm run test:e2e
npm run start
```

`npm run start` serves the production build. Playwright starts a separate local server on port 3100 using that build. Set `PLAYWRIGHT_CHANNEL=msedge` to use installed Microsoft Edge instead of downloading Chromium.

## Supabase setup

Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the ignored `.env.local` file. Set `AQUAVOICE_SITE_URL` to the exact origin used for sign-in and email links, such as `http://localhost:3000` for local development or an HTTPS deployment origin. Both public variables may be included in the browser build. This app uses publishable keys and user sessions for its requests. Keep management and database credentials outside the application environment.

Use a disposable Supabase project or the [Supabase CLI](https://supabase.com/docs/guides/local-development) with Docker for a full local Auth and Data API test. After `npx supabase start`, copy the local API URL and local publishable key from its output into `.env.local`.

### Inspect and apply migrations

The versioned migrations are additive and expect the AquaVoice table names to be free. Inspect the target schema and migration history before applying them. Use a staging project first. If the schema already contains overlapping objects, reconcile and review the baseline before proceeding.

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase migration list --remote
npx supabase db dump --remote --schema public --file supabase-remote-schema.sql
npx supabase db push --remote --dry-run
npx supabase db push --remote
```

Keep the schema dump outside Git. Generate types from the reviewed target schema when needed. `npm run db:types` regenerates the tracked types directly from this repository’s migrations using an isolated in-memory PostgreSQL instance.

```bash
npx supabase gen types --lang typescript --remote --schema public > src/types/database.ts
```

### Email confirmation and recovery

In the Supabase Auth dashboard, enable email/password signup and email confirmation. Set **Site URL** to the same `AQUAVOICE_SITE_URL`. Add these redirect URLs for each approved origin.

- `<origin>/auth/confirm`
- `<origin>/auth/confirm?flow=signup`
- `<origin>/auth/confirm?flow=recovery`

The callback supports Supabase’s PKCE links. Open those links in the browser that initiated the request. For confirmation or recovery across devices, use the corresponding token-hash email template with the canonical site origin.

```html
<!-- Confirm signup -->
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email">Confirm email</a>
<!-- Reset password -->
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=recovery">Reset password</a>
```

Verify delivery and account isolation with dedicated test accounts after applying migrations. The local SQL suite runs the real migrations and policies with test Auth roles. It does not send email or exercise the hosted Auth service.

Use local Mailpit for confirmation and reset tests, or configure custom SMTP to send mail to external test accounts. Supabase’s default hosted mail service is limited to project team addresses. See [Supabase Auth testing](https://supabase.com/docs/guides/auth/testing-auth-flows).

## Current routes

- `/` — bilingual AquaVoice welcome screen
- `/login`, `/signup`, `/forgot-password`, `/reset-password` — email/password account flows
- `/account/onboarding` — verified account setup with resumable drafts
- `/account/dashboard`, `/account/ponds`, `/account/ponds/[id]`, `/account/activities`, `/account/reports`, `/account/settings`, `/account/assistant` — protected account screens
- `/onboarding` — optional browser-local practice farm setup
- `/dashboard` — current farm totals, ponds and recent activity
- `/assistant` — labeled voice demo with clarification, review, confirmation and retry
- `/ponds` and `/ponds/[id]` — add and edit ponds, see readings, history and trends
- `/activities` — search, filter and correct local records
- `/reports` — date- and pond-filtered summaries and charts with text tables
- `/settings` — farm profile, preferences, workspace switching and demo reset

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
tests/                   Data, voice demo and browser tests
docs/                    Architecture decisions and engineering notes
```

Read [PROJECT_SPEC.md](PROJECT_SPEC.md) for the product roadmap and acceptance criteria. Repository-wide development rules live in [AGENTS.md](AGENTS.md).
