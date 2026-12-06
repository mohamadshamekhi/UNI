-- EVT-13 — certificates. The organiser designs each kind once (a background they upload and the
-- places the name, the title and the tracking code are printed at), then issues them in bulk;
-- everyone can check a code on a public page, so a certificate on paper can be trusted.

CREATE TABLE certificate_templates (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL,
  /* null = a template of the university, used by any event that has none of its own */
  event_id           uuid,
  kind               text NOT NULL CHECK (kind IN ('participation', 'workshop', 'paper', 'review')),
  title              text NOT NULL,
  /* the artwork: an image uploaded through /v1/files */
  background_file_id uuid,
  orientation        text NOT NULL DEFAULT 'landscape' CHECK (orientation IN ('landscape', 'portrait')),
  /* [{ key, x, y, size, weight, color, align, maxWidth }] — x/y in percent of the page */
  fields             jsonb NOT NULL DEFAULT '[]'::jsonb,
  body               text,
  active             boolean NOT NULL DEFAULT true,
  created_by         uuid,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id) ON DELETE CASCADE
);
-- one template per kind for an event, and one per kind for the university itself
CREATE UNIQUE INDEX certificate_templates_event_kind_uq ON certificate_templates (event_id, kind) WHERE event_id IS NOT NULL;
CREATE UNIQUE INDEX certificate_templates_tenant_kind_uq ON certificate_templates (tenant_id, kind) WHERE event_id IS NULL;

CREATE TABLE certificates (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL,
  event_id        uuid,
  kind            text NOT NULL CHECK (kind IN ('participation', 'workshop', 'paper', 'review')),
  template_id     uuid REFERENCES certificate_templates (id) ON DELETE SET NULL,
  /* who it is for: a registration, a companion of one, or a member (author, reviewer) */
  registration_id uuid REFERENCES event_registrations (id) ON DELETE CASCADE,
  companion_id    uuid REFERENCES event_companions (id) ON DELETE CASCADE,
  user_id         uuid,
  /* what it is for: the workshop, the paper, the review */
  ref_id          uuid,
  full_name       text NOT NULL,
  title           text NOT NULL,
  note            text,
  /* the tracking code printed on it, looked up on the public page */
  code            text NOT NULL,
  data            jsonb NOT NULL DEFAULT '{}'::jsonb,
  issued_at       timestamptz NOT NULL DEFAULT now(),
  issued_by       uuid,
  revoked_at      timestamptz,
  revoked_reason  text
);
CREATE UNIQUE INDEX certificates_code_uq ON certificates (code);
CREATE INDEX certificates_event_idx ON certificates (event_id, kind, issued_at DESC);
CREATE INDEX certificates_user_idx ON certificates (user_id);
-- the same certificate is never issued twice for the same person and the same thing
CREATE UNIQUE INDEX certificates_once_uq ON certificates (
  COALESCE(event_id, '00000000-0000-0000-0000-000000000000'::uuid),
  kind,
  COALESCE(registration_id, '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE(companion_id, '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE(user_id, '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE(ref_id, '00000000-0000-0000-0000-000000000000'::uuid)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['certificate_templates', 'certificates'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id())', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON certificate_templates, certificates TO uni_app, uni_system;
