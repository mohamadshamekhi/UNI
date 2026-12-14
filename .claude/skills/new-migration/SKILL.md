---
name: new-migration
description: Add a forward-only SQL migration (new table or column) with the RLS block, grants and the matching drizzle schema, then apply and verify it.
---

# New migration

1. Find the next number: `ls apps/api/migrations | tail -1`. Name the file `NNNN_<snake_name>.sql`. Never edit an existing migration.
2. Write the SQL following `.claude/rules/migrations.md`:
   - new tenant table → `tenant_id uuid NOT NULL` (composite FKs to the parent as in `0022_event_calls.sql`), the RLS `DO $$ … $$` block and `GRANT SELECT, INSERT, UPDATE, DELETE … TO uni_app, uni_system` (copy from `0022_event_calls.sql`);
   - indexes without `timestamptz AT TIME ZONE` in the expression;
   - a changed CHECK constraint is dropped and recreated.
3. Mirror it in `apps/api/src/database/schema.ts` (columns, `$type<>()` for jsonb, exported types).
4. Apply: `pnpm --filter @uni/api db:migrate`.

## Validate
```bash
pnpm --filter @uni/api typecheck
pnpm --filter @uni/api test   # rebuilds uni_test from all migrations, incl. tenant-isolation.test.ts
```
Then hand the migration to the `tenant-security-reviewer` agent.
