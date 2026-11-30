# AquaVoice

**Speak. Record. Manage Your Farm.**

AquaVoice is a mobile-first, voice-first farm management PWA for shrimp farmers in India, initially focused on Telugu-speaking farmers in Andhra Pradesh. Signed-in farmers can manage ponds and use **Speak** to record, review, and save farm activities in Telugu, English, or mixed speech. **Explore Demo** opens Sri Lakshmi Aqua Farm in the browser with built-in sample commands.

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

If sign-in works and AquaVoice shows a database setup message, check that the Supabase project in `.env.local` has the farm schema, repository functions and transcription quota migrations applied. An email account alone is enough to sign in. The farm screens and microphone require those database objects.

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

## Microphone and transcription setup

1. Apply the reviewed Supabase migrations, including `20261129090200_transcription_limits.sql`.
2. Set `OPENAI_API_KEY` in the ignored `.env.local` file or in deployment secrets. Set `SPEECH_PROVIDER=openai` and optionally `OPENAI_TRANSCRIPTION_MODEL`. The default is `gpt-4o-mini-transcribe`. OpenAI lists a February 26, 2027 shutdown for that model. Set `OPENAI_TRANSCRIPTION_MODEL=gpt-transcribe` to use its successor. [OpenAI transcription guide](https://developers.openai.com/api/docs/guides/speech-to-text)
3. Restart the app after changing environment variables. Open it on HTTPS or localhost, sign in, complete farm setup and choose **Speak**. Use an HTTPS origin when opening it on a phone. A plain HTTP LAN address typically cannot access the microphone.
4. Choose **Automatic** for mixed Telugu and English, or select **Telugu** or **English**. Start and stop recording, then choose **Transcribe recording** to send it to OpenAI. Review the original transcript, optionally edit a copy, or record again. Save farm activities through **History → Add activity**.

Recordings stop automatically after 60 seconds and are capped at 4 MiB. Supported browsers can record WebM/Opus or MP4 audio. The authenticated endpoint allows up to five requests per rolling minute and 24 per rolling day per farmer, with a request ID that prevents duplicate paid calls within the window. Retries reuse the same in-memory recording and ID. If the server already reserved that ID, the app may require a new recording.

AquaVoice keeps audio and transcript review in memory and clears them when the session ends. Audio is sent to OpenAI only after the farmer selects **Transcribe recording**. Review the provider’s applicable data controls for your account. See [the voice test matrix](docs/VOICE_TESTING.md) for device and language verification.

## Command understanding

Apply the reviewed `20261129090300_command_conversations.sql` migration to your environment. The command engine reuses the server-side `OPENAI_API_KEY`. The default settings are `AI_COMMAND_PROVIDER=openai`, `OPENAI_COMMAND_MODEL=gpt-4.1-mini` and `AI_COMMAND_TTL_MINUTES=15`. The draft lifetime can be set between 5 and 30 minutes. Restart the app after changing environment variables. [OpenAI model documentation](https://developers.openai.com/api/docs/models/gpt-4.1-mini)

In a signed-in farm, record a sentence and choose **Transcribe recording**. AquaVoice shows the transcript and sends it to command understanding. Answer a clarification or correct a field with another recording. Review the draft, then say “yes” in another recording or choose **Confirm draft** to save its current revision. Farm questions show their scope, dates and answers from the ledger.

Command requests have a separate per-account limit of 12 per minute and 100 per day. The app keeps pending draft fields temporarily and uses request IDs and revisions for safe retries. AquaVoice sends the current transcript, allowed pond names and minimal pending context to OpenAI. See the [command evaluation matrix](docs/AI_COMMAND_TESTING.md) for live and automated coverage.

## Enable voice saving

Use the linked Supabase environment for the existing account database. Preview the migration, apply `20261130090000_voice_execution.sql`, and generate a signing secret in the ignored `.env.local` file.

```powershell
npx.cmd supabase db push --remote --dry-run
npx.cmd supabase db push --remote
npm.cmd run db:voice-key
```

In the same Supabase project's **Vault**, create a secret named `aquavoice_execution_secret` with the value of `AQUAVOICE_EXECUTION_SECRET` from `.env.local`. Use that same value in the server environment for this project. Restart the app after configuring it. For an isolated PostgreSQL environment without Vault, an administrator supplies the same value in the private `aquavoice_private.voice_execution_key` table. Enabling or rotating the signing secret expires older pending drafts. [Supabase Vault](https://supabase.com/docs/guides/database/vault)

After confirmation, the database writes the activity and its details together and returns the stored record. The dashboard, pond pages, History, and Reports use that ledger. **View activity** opens the exact saved entry. **Undo** requires confirmation and is available for five minutes on the latest unchanged voice entry. If a connection fails during saving, AquaVoice checks the command's result before offering a retry. A browser reload checks the latest command from the same tab. Use [the voice execution test guide](docs/VOICE_EXECUTION_TESTING.md) for hosted verification with isolated accounts.

## Farm questions and assistant voice

From **Speak**, try “Ee roju total feed entha?”, then “Mari Pond 2?” and “Ninna?”. AquaVoice keeps the previous question’s metric and changes the requested pond or date. **View full report** opens Reports with the matching filters. Periods use Asia/Kolkata and weeks begin Monday. Feed, expenses, mortality, sales and date-based summaries use the recorded ledger. Water questions show each latest available measurement with its own date.

In **Settings → Assistant voice**, select Telugu or English, enable automatic playback if desired, and test a voice. Use `TTS_PROVIDER=browser` for local browser voices, `sarvam` for cloud synthesis with optional local fallback, or `off` to disable speech. For Sarvam, set `SARVAM_API_KEY` and keep the existing `AQUAVOICE_EXECUTION_SECRET` in the server environment. `TTS_DEFAULT_LANGUAGE` accepts `interface`, `te` or `en`. `TTS_AUTOPLAY` defaults to `false`. `TTS_SARVAM_SPEAKER` selects `priya`, `ishita`, `shubh` or `ratan` on Bulbul v3. Restart AquaVoice after changing environment settings. [Sarvam REST API](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/rest-api)

Cloud synthesis sends the selected response text to Sarvam. The browser keeps short-lived audio in the current tab for replay. Device voices must match the selected language and be marked local by the browser. When audio is unavailable, the response remains readable. See the [voice report and playback test guide](docs/VOICE_REPORTS_TESTING.md) for the calculation rules, query limits and device checks.

## Current routes

- `/` — bilingual AquaVoice welcome screen
- `/login`, `/signup`, `/forgot-password`, `/reset-password` — email/password account flows
- `/account/onboarding` — verified account setup with resumable drafts
- `/account/dashboard`, `/account/ponds`, `/account/ponds/[id]`, `/account/activities`, `/account/reports`, `/account/settings`, `/account/assistant` — protected account screens
- `/onboarding` — optional browser-local practice farm setup
- `/dashboard` — current farm totals, ponds and recent activity
- `/assistant` — labeled voice demo with clarification, review, confirmation and retry
- `POST /api/transcribe` — authenticated multipart audio upload for transcript review
- `POST /api/commands` — authenticated structured command and draft confirmation
- `POST /api/commands/execute` — save the current confirmed voice draft
- `POST /api/commands/status` — check a draft or recover the verified saved activity
- `POST /api/commands/undo` — reverse the latest eligible voice activity after separate confirmation
- `POST /api/commands/query` — run an allowlisted, authenticated, read-only report
- `POST /api/tts` — synthesize an account-bound assistant response or preset guidance phrase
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
