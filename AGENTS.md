# AquaVoice Development Instructions

These instructions apply to the entire repository.

- Read `PROJECT_SPEC.md` before implementing new features.
- Use TypeScript strict mode; do not weaken compiler checks to bypass errors.
- Follow mobile-first responsive design and use touch targets of at least 44×44 pixels.
- Prefer focused, reusable components over duplicated markup or premature abstraction.
- Support Telugu and English Unicode text and preserve Telugu-compatible font fallbacks.
- Never expose secret API keys, privileged tokens, or service-role credentials to the browser.
- Validate all user input, integration output, and AI-generated input with explicit Zod schemas.
- Never fabricate successful API, database, speech, or AI responses.
- Do not implement features outside the current roadmap phase.
- Run `npm run lint`, `npm run typecheck`, and `npm run build` after significant changes.
- Do not overwrite unrelated working code or discard user changes.
- Document important architectural decisions in `docs/` and update `PROJECT_SPEC.md` when product scope changes.
- Prefer Server Components. Add `"use client"` only when browser APIs or interactive state require it.
- Keep provider-specific AI, speech, and Supabase code behind server-side modules in `src/lib`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
