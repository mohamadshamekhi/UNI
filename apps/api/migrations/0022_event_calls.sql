-- EVT-16 — the calls of a conference: sponsorship, an exhibition booth, a workshop proposal, a
-- seat on the review committee. The organiser opens a call with its own questions and, where
-- money is involved, a price; people apply through the conference site and the organiser decides.

CREATE TABLE event_calls (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL,
  event_id     uuid NOT NULL,
  kind         text NOT NULL CHECK (kind IN ('sponsor', 'booth', 'workshop', 'committee', 'media', 'other')),
  title        text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 200),
  description  text,
  /* the questions this call asks, in the same shape as the event's registration form */
  form         jsonb NOT NULL DEFAULT '[]',
  /* what an approved application costs; null = nothing to pay */
  fee_amount   bigint CHECK (fee_amount IS NULL OR fee_amount >= 0),
  opens_at     timestamptz,
  closes_at    timestamptz,
  /* how many applications may be approved at most; null = no limit */
  capacity     integer CHECK (capacity IS NULL OR capacity > 0),
  /* whether the applicant is asked for an organisation, as a sponsor or an exhibitor is */
  asks_org     boolean NOT NULL DEFAULT false,
  active       boolean NOT NULL DEFAULT true,
  sort         integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (closes_at IS NULL OR opens_at IS NULL OR closes_at > opens_at),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX event_calls_event_idx ON event_calls (event_id, sort);

CREATE TABLE event_applications (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL,
  call_id            uuid NOT NULL REFERENCES event_calls (id) ON DELETE CASCADE,
  event_id           uuid NOT NULL,
  user_id            uuid NOT NULL,
  membership_id      uuid,
  code               text NOT NULL,
  org_name           text,
  contact_name       text,
  contact_phone      text,
  contact_email      text,
  answers            jsonb NOT NULL DEFAULT '{}',
  status             text NOT NULL DEFAULT 'submitted'
                     CHECK (status IN ('submitted', 'needs_fix', 'approved', 'awaiting_payment', 'paid', 'rejected', 'cancelled')),
  /* what the organiser told the applicant, and what they kept to themselves */
  note               text,
  internal_note      text,
  amount             bigint,
  payment_request_id uuid REFERENCES payment_requests (id) ON DELETE SET NULL,
  decided_by         uuid,
  decided_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX event_applications_event_idx ON event_applications (event_id, status);
CREATE INDEX event_applications_call_idx ON event_applications (call_id, status);
CREATE INDEX event_applications_user_idx ON event_applications (user_id);
CREATE UNIQUE INDEX event_applications_code_uq ON event_applications (tenant_id, code);
-- one live application per person per call; a rejected or cancelled one may be replaced
CREATE UNIQUE INDEX event_applications_once_uq ON event_applications (call_id, user_id)
  WHERE status NOT IN ('rejected', 'cancelled');

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['event_calls', 'event_applications'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id())', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON event_calls, event_applications TO uni_app, uni_system;

-- an approved application may have to be paid for, so payments learn one more kind of reference
ALTER TABLE payment_requests DROP CONSTRAINT payment_requests_ref_type_check;
ALTER TABLE payment_requests ADD CONSTRAINT payment_requests_ref_type_check
  CHECK (ref_type IN ('case', 'event_registration', 'event_application', 'paper', 'manual'));
