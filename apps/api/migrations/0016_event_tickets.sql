-- EVT-10 — paid conferences, properly: a multi-day event, several registration groups with their
-- own price, capacity, sales window and eligibility, discount codes, and a registration that is a
-- basket of lines (the group's ticket today; workshops, meals and companions in the next step).

-- ── the days of a conference ────────────────────────────────────────────────
-- A congress runs over several days; workshops, meals and accommodation hang off a day, so the
-- days are a table of their own rather than a span on the event.
CREATE TABLE event_days (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL,
  event_id    uuid NOT NULL,
  day         date NOT NULL,
  title       text,
  starts_at   timestamptz,
  ends_at     timestamptz,
  sort        integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, day),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX event_days_event_idx ON event_days (event_id, day);

-- ── registration groups ─────────────────────────────────────────────────────
-- «گروه ثبت‌نام»: student / faculty / free, each with its own fee, capacity, sales window and
-- eligibility rule (the same shape as events.registration_rule). Two rows with different windows
-- give an early-bird price without any extra concept.
CREATE TABLE event_tickets (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL,
  event_id      uuid NOT NULL,
  title         text NOT NULL,
  note          text,
  amount        bigint NOT NULL DEFAULT 0 CHECK (amount >= 0),
  capacity      integer CHECK (capacity IS NULL OR capacity > 0),
  sales_from    timestamptz,
  sales_to      timestamptz,
  eligibility   jsonb NOT NULL DEFAULT '{}'::jsonb,
  requires_docs boolean NOT NULL DEFAULT false,
  active        boolean NOT NULL DEFAULT true,
  sort          integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX event_tickets_event_idx ON event_tickets (event_id, sort);

-- ── discount codes ──────────────────────────────────────────────────────────
-- percent (1..100) or a flat amount off the basket; limited by uses, per person, dates and the
-- groups it applies to (empty = every group).
CREATE TABLE event_discounts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL,
  event_id       uuid NOT NULL,
  code           text NOT NULL,
  kind           text NOT NULL CHECK (kind IN ('percent', 'amount')),
  value          bigint NOT NULL CHECK (value > 0),
  max_uses       integer CHECK (max_uses IS NULL OR max_uses > 0),
  used_count     integer NOT NULL DEFAULT 0,
  per_user_limit integer NOT NULL DEFAULT 1 CHECK (per_user_limit > 0),
  valid_from     timestamptz,
  valid_to       timestamptz,
  ticket_ids     uuid[] NOT NULL DEFAULT '{}',
  active         boolean NOT NULL DEFAULT true,
  created_by     uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (kind <> 'percent' OR value <= 100),
  UNIQUE (event_id, code),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id) ON DELETE CASCADE
);

-- ── the registration as a basket ────────────────────────────────────────────
ALTER TABLE event_registrations ADD COLUMN ticket_id   uuid REFERENCES event_tickets (id);
ALTER TABLE event_registrations ADD COLUMN discount_id uuid REFERENCES event_discounts (id);
-- what the person owes, worked out when they registered and never recomputed afterwards
ALTER TABLE event_registrations ADD COLUMN subtotal    bigint NOT NULL DEFAULT 0;
ALTER TABLE event_registrations ADD COLUMN discount    bigint NOT NULL DEFAULT 0;
ALTER TABLE event_registrations ADD COLUMN total       bigint NOT NULL DEFAULT 0;

-- One line per thing bought. ref_type 'ticket' is the group itself; 'workshop' and 'addon' are
-- filled by the next migration — the table is shaped for them now so the basket never changes.
CREATE TABLE registration_items (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL,
  registration_id uuid NOT NULL REFERENCES event_registrations (id) ON DELETE CASCADE,
  companion_id    uuid,
  ref_type        text NOT NULL CHECK (ref_type IN ('ticket', 'workshop', 'addon')),
  ref_id          uuid NOT NULL,
  title           text NOT NULL,
  qty             integer NOT NULL DEFAULT 1 CHECK (qty > 0),
  unit_amount     bigint NOT NULL DEFAULT 0 CHECK (unit_amount >= 0),
  amount          bigint NOT NULL DEFAULT 0 CHECK (amount >= 0),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX registration_items_reg_idx ON registration_items (registration_id);
CREATE INDEX registration_items_ref_idx ON registration_items (ref_type, ref_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['event_days', 'event_tickets', 'event_discounts', 'registration_items'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id())', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON event_days, event_tickets, event_discounts, registration_items TO uni_app, uni_system;
