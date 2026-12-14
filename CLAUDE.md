# Uni — university services platform

Multi-tenant platform for university processes: memberships, requests/workflows, theses, papers and
peer review, news, events/conferences, payments. UI language is Persian (RTL, Jalali dates, Tehran
time). Spec: `docs/spec/scenario-v0.2.txt`; per-phase designs: `docs/design/`; guides: `docs/guides/`.

## Stack (from the manifests)

- pnpm 11 workspaces + turbo 2, Node ≥ 22 (`.nvmrc`: 24)
- `apps/api` — NestJS 12, drizzle-orm 0.45, PostgreSQL with RLS, Redis (ioredis/bullmq), MinIO (S3), zod 4 + class-validator, vitest 5 (swc), TypeScript 7
- `apps/web` (portal) and `apps/backoffice` (panel) — Next.js 16, React 19, Tailwind CSS 4, TanStack Query, ESLint 9 (`eslint-config-next`)
- `packages/shared` — API client, BFF helpers, formatters, labels, types, UI kit (imported as `@uni/shared/...`)
- `e2e` — Playwright (needs the dev stack running)

## Map

```
apps/api/src/modules/<feature>/   controller · service · views — one folder per domain (acl, papers, news, payments, workflow…)
apps/api/src/common/              auth guards, request context, AppError + filter, TxInterceptor, DTO helpers
apps/api/src/database/            schema.ts (drizzle), migrate.ts, seed.ts, demo-seed.ts, demo-reset.ts
apps/api/migrations/NNNN_*.sql    forward-only SQL migrations (checksummed)
apps/api/test/                    vitest integration tests against database uni_test (helpers.ts)
apps/web/src/app/[tenant]/        portal routes per tenant slug
apps/backoffice/src/app/t/[slug]/ panel routes per tenant; /platform for platform admins
packages/shared/src/              api.ts, bff/, format.ts, jalali.ts, labels.ts, types.ts, ui/
```

## Commands (real scripts)

```bash
pnpm infra:up                                   # postgres:55432 redis:56379 minio:59000 mailpit:58025
pnpm typecheck | pnpm lint | pnpm test          # all workspaces via turbo
pnpm --filter @uni/api typecheck
pnpm --filter @uni/api test                     # vitest, isolated DB uni_test
pnpm --filter @uni/api exec vitest run test/<file>.test.ts
pnpm --filter @uni/api db:migrate
pnpm --filter @uni/api db:seed:demo             # demo tenant «demo» (docs/guides/demo-data.md)
pnpm --filter @uni/api db:seed:demo:reset
pnpm --filter @uni/web lint | pnpm --filter @uni/backoffice lint
pnpm test:e2e                                   # Playwright; dev stack must be up
```

Dev servers run from `.claude/launch.json` (api 4100, web 3100, backoffice 3200) — start them with the preview tool, not Bash.
`apps/api` has no linter; its check is `typecheck` + `test`.

## Boundaries that exist in code

- **Tenant isolation is in the database.** Every tenant table has `tenant_id` + RLS; requests run as `uni_app` inside one transaction (`TxInterceptor`) with `app.tenant_id`/`app.user_id` set. `uni_system` (BYPASSRLS) only for workers and explicit system writes.
- **Access path:** `AuthGuard` → `TenantGuard` → `PermissionGuard` (`@RequirePermission`) → `AclService` scope check in the service (scopes: `tenant | unit | unit_tree | case | paper_track`). Default deny.
- **Request bodies:** global `ValidationPipe` with `whitelist` + `forbidNonWhitelisted` — unknown fields are a 400. Errors are `{ error: { code, message, details } }` via `AppError`.
- **Frontends are BFFs:** the browser calls only `/api/*` on Next; tokens are httpOnly cookies; `/api/proxy/v1/*` forwards to the API.
- **Side effects go through the outbox** (written in the business transaction, dispatched by a poller).

Details per area: `.claude/rules/` (loaded by path).

## Golden rules

- Ask before adding, upgrading or removing a dependency (name, why, impact, one alternative).
- Ask before anything irreversible: deleting data, rewriting history, force-push, editing an applied migration.
- Commit or push only when asked; stage only the files of that change. Message style: `type(scope): summary` + body + `Co-Authored-By` line.
- Change only this repository. For other services/teams write a ready-to-send Persian message instead.
- Work in small, reviewable increments; don't refactor unrelated code in the same change.
- Never read or print real secrets (`.env`); use `.env.example`.

## Definition of done

1. `pnpm --filter <pkg> typecheck` passes for every touched package.
2. `pnpm lint` passes (web/backoffice).
3. API changes: the relevant `apps/api/test/*.test.ts` pass (new behaviour has a test).
4. UI changes: checked in the running app (preview), RTL and dark mode intact.
5. End of task: a «تغییرات لازم برای بقیه» section and the next step.

## Code graph (Graphify)

Query the Graphify graph before broad searches or edits and verify findings in the source; the rules,
commands and team setup are in `AGENTS.md` (single source). `graphify-out/` is git-ignored and rebuilt
locally; the Stop hook refreshes it after each turn.
