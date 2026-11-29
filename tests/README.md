# Test strategy

Automated feature tests begin when Phase 2 introduces domain behavior. Test suites should be colocated here by level (unit, integration, and end-to-end) and must prioritize:

- Telugu/English text and language preference behavior.
- Validation at browser, server, provider, and AI boundaries.
- Farm-level authorization and row-level security once persistence exists.
- Voice permission denial, transcription failure, correction, and confirmation flows.
- Mobile keyboard, touch target, screen reader, and reduced-motion behavior.

Phase 1 is verified through ESLint, strict TypeScript checking, production build generation, route compilation, and browser smoke testing.
