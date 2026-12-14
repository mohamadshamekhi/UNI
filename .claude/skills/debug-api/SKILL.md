---
name: debug-api
description: Diagnose an API bug (wrong status, wrong data, access leak, failing test) by reproducing it in a vitest integration test before fixing it.
---

# Debug an API bug

1. **Pin the symptom** — endpoint, tenant, caller role, request body, actual vs expected (status, `error.code`, data). Check the server log (`preview_logs` for the `api` server) for the requestId.
2. **Reproduce in a test** — add a failing case to the matching `apps/api/test/*.test.ts` using `test/helpers.ts`; run it alone:
   ```bash
   pnpm --filter @uni/api exec vitest run test/<file>.test.ts -t "<case name>"
   ```
3. **Trace** — controller → service → ACL/scope check → SQL. Common causes here: a DTO field missing a decorator (400 `VALIDATION_FAILED`), a scope check before the row is loaded, RLS hiding rows (`uni_app` vs `db.sys`), outbox effects not yet dispatched (`t.flush()` in tests), Tehran vs UTC dates.
4. **Fix the cause**, not the test. Keep the new test.

## Validate
```bash
pnpm --filter @uni/api exec vitest run test/<file>.test.ts
pnpm --filter @uni/api typecheck
pnpm --filter @uni/api test
```
