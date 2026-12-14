---
paths:
  - "apps/api/src/**"
---

# API (NestJS)

- **Module shape:** `src/modules/<feature>/` with `*.controller.ts` (DTO classes + routes), `*.service.ts` (logic, DB), optional `*.views.ts` (response shaping per audience). Follow the nearest existing module.
- **Validation:** DTO classes with class-validator; the global pipe has `whitelist` + `forbidNonWhitelisted` (`src/bootstrap.ts`), so every accepted field needs a decorator. Free-form jsonb (forms, rules, flows) is parsed with a zod schema in the service (e.g. `flowSchema` in `modules/news/events.service.ts`, `fileRulesSchema` in `modules/papers/file-rules.ts`).
- **Errors:** throw `AppError('<CODE>', details?)`; codes and HTTP status live in `src/common/errors/app-error.ts` with a Persian message. Response shape `{ error: { code, message, details } }`.
- **Access:** route `@RequirePermission('<perm>')`, then in the service check the resource scope with `AclService` (load the row first, then assert on its unit/track). Permissions are declared in `modules/acl/permissions.catalog.ts`; never skip the service check because the route guard passed.
- **Transactions:** request handlers already run in one RLS transaction (`common/http/tx.interceptor.ts`); use `this.db.run(tx => …)`. `db.sys` (BYPASSRLS) only in workers/system paths.
- **Side effects** (SMS, notifications, cross-module reactions): `OutboxService.emit(type, payload, idempotencyKey, tenantId, tx)` inside the business transaction; handlers subscribe with `outbox.on(...)`.
- **Time:** store `timestamptz`; business days/dates are Tehran (`+03:30`, `Asia/Tehran`).
- **Env:** add new variables to `src/config/env.ts` (zod) and `.env.example`; never to code defaults that differ by environment.
