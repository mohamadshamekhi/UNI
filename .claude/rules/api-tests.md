---
paths:
  - "apps/api/test/**"
---

# API integration tests (vitest)

- Run: `pnpm --filter @uni/api test` or one file with `pnpm --filter @uni/api exec vitest run test/<file>.test.ts`. Uses DB `uni_test`, `SMS_PROVIDER=memory`, `OUTBOX_POLLING=off` (`test/setup-env.ts`); files run serially.
- Build fixtures with `test/helpers.ts`: `startApp`, `createPlatformAdmin`, `createTenant`, `createUnit`, `registerStudent`, `setPasswordViaReset`, `login`, `as(token, slug)`, `nextMobile`, `PNG`, `sysPool()`.
- Outbox/notification effects are not dispatched automatically: call `await t.flush()` before asserting on them.
- Error assertions read `res.body.error.code` / `res.body.error.details.field` (not `body.code`).
- supertest: build the body (and await any upload) **before** starting the request; an `await` inside `.send(...)` after `.post()` gives a "null address" error.
- Each behaviour change gets a test in the matching `*.test.ts` (or a new file named after the feature); assert both the allowed and the denied path for access rules (see `paper-track-managers.test.ts`).
- Close what you open in `afterAll` (`pool.end()`, `t.close()`).
