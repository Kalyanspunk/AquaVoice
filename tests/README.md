# AquaVoice verification

- `npm test` covers workspace isolation and validation, activity updates, duplicate prevention, calendar boundaries, totals, sample command handling, and account command validation.
- `npm run test:db` applies all migrations to disposable PGlite PostgreSQL with temporary Supabase Auth roles. It verifies RLS, cross-account write protection, anonymous denial, foreign keys, transactional rollback, and idempotency.
- `npm run build` followed by `npm run test:e2e` runs the browser suite against the production build. Install Chromium with `npx playwright install chromium` or set `PLAYWRIGHT_CHANNEL=msedge` when Edge is installed.

The browser suite exercises English and Telugu, demo opt-in, confirmation and corrections, report and dashboard updates, persistence, onboarding, pond editing, keyboard dismissal, the five requested viewport widths, authentication entry pages, anonymous account redirects, and the fixed callback redirect. Screenshots and failure traces are generated under `test-results/`. Use dedicated test accounts on a migrated staging project for real email, session and cross-browser tests.
