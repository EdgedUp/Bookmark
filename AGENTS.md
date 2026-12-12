# AGENTS.md

## Testing & Verification Workflow

- **Do NOT run the full E2E test suite (`npm run test:e2e` or `npm run verify`) after minor or intermediate edits.**
- Rely on fast checks during incremental edits (e.g., `npm run sw:check`, `npm run test:unit`, `npm run test:ecad`, or targeted single-file runs such as `node --test <file>`).
- Run targeted or full E2E tests **only** after completing a logical feature/fix milestone or when explicitly requested.
