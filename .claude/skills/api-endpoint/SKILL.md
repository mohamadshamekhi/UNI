---
name: api-endpoint
description: Add or change an API endpoint in apps/api end to end — DTO, permission, service with ACL scope check, view, shared types and an integration test.
---

# API endpoint

Read `.claude/rules/api.md` and the target module under `apps/api/src/modules/<feature>/` first; copy its patterns.

1. **Contract** — route, method, request fields, response shape, who may call it (permission + scope), error codes. If schema changes are needed, run the `new-migration` skill first.
2. **Controller** — DTO class with class-validator decorators for every field; `@RequirePermission('<perm>')`. New permission → add it to `modules/acl/permissions.catalog.ts` and the role templates that need it.
3. **Service** — inside `this.db.run(tx => …)`: load the resource, assert scope with `AclService`, act, `outbox.emit(...)` for side effects. Errors via `AppError('<CODE>')`; new codes go in `common/errors/app-error.ts` with a Persian message.
4. **View** — shape the response per audience in `*.views.ts`; never return raw rows with fields the caller may not see.
5. **Shared types** — update `packages/shared/src/types.ts` (and `labels.ts` for new enums) so both frontends type-check.
6. **Test** — add cases to the feature's `apps/api/test/*.test.ts`: success, validation error, and denied access.

## Validate
```bash
pnpm --filter @uni/api typecheck
pnpm --filter @uni/api exec vitest run test/<feature>.test.ts
pnpm --filter @uni/shared typecheck
```
Then run `tenant-security-reviewer` on the changed files, and finish with the «تغییرات لازم برای بقیه» section.
