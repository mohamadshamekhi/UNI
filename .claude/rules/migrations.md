---
paths:
  - "apps/api/migrations/**"
  - "apps/api/src/database/schema.ts"
---

# Database migrations

Runner: `apps/api/src/database/migrate.ts` stores a checksum per file in `schema_migrations`.

- **Forward-only.** Add a new `NNNN_<name>.sql` with the next number; never edit an applied file (the checksum fails). Run with `pnpm --filter @uni/api db:migrate`.
- **Every tenant table** has `tenant_id uuid NOT NULL` and ends with the RLS block used in `0022_event_calls.sql`:
  ```sql
  DO $$ DECLARE t text; BEGIN
    FOREACH t IN ARRAY ARRAY['<table>'] LOOP
      EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
      EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id())', t);
    END LOOP; END $$;
  GRANT SELECT, INSERT, UPDATE, DELETE ON <table> TO uni_app, uni_system;
  ```
  Nothing checks this automatically — confirm after migrating that `pg_class.relrowsecurity` and `relforcerowsecurity` are true for the table.
- **No `timestamptz AT TIME ZONE` inside an index expression** (not immutable). Defaults such as `(now() AT TIME ZONE 'Asia/Tehran')::date` (see `0018_event_checkins.sql`) are fine.
- Changing a CHECK constraint: drop and recreate it in a new migration (see `0024_paper_track_scope.sql`).
- Keep `schema.ts` (drizzle) in step with the SQL in the same change; jsonb columns get a `$type<...>()`.
