-- EVT-11 — what a participant buys besides their seat: workshops on a given day, the meals and
-- beds of that day, and the companions they bring. Every one of them becomes a line of the
-- registration's basket (registration_items), so there is still one invoice per registration.

-- ── workshops ───────────────────────────────────────────────────────────────
-- A workshop is its own thing, not a generic extra: it has a presenter, a room, a clock and a
-- certificate of its own. It belongs to a day of the conference (or to none, for a side course).
CREATE TABLE event_workshops (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL,
  event_id       uuid NOT NULL,
  day_id         uuid REFERENCES event_days (id) ON DELETE SET NULL,
  title          text NOT NULL,
  description    text,
  presenter      text,
  starts_at      timestamptz,
  ends_at        timestamptz,
  room           text,
  capacity       integer CHECK (capacity IS NULL OR capacity > 0),
  amount         bigint NOT NULL DEFAULT 0 CHECK (amount >= 0),
  /* the participant gets a certificate for attending this workshop */
  certificate    boolean NOT NULL DEFAULT false,
  /* a companion may take it too */
  for_companions boolean NOT NULL DEFAULT false,
  active         boolean NOT NULL DEFAULT true,
  sort           integer NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX event_workshops_event_idx ON event_workshops (event_id, sort);

-- ── meals, beds and the rest ────────────────────────────────────────────────
-- Everything else that is bought per day: lunch on the second day, a bed for the night between.
CREATE TABLE event_addons (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL,
  event_id       uuid NOT NULL,
  day_id         uuid REFERENCES event_days (id) ON DELETE CASCADE,
  kind           text NOT NULL CHECK (kind IN ('meal', 'accommodation', 'transfer', 'tour', 'other')),
  title          text NOT NULL,
  note           text,
  amount         bigint NOT NULL DEFAULT 0 CHECK (amount >= 0),
  capacity       integer CHECK (capacity IS NULL OR capacity > 0),
  /* how many of it one registration may take (a family of four needs four lunches) */
  max_qty        integer NOT NULL DEFAULT 1 CHECK (max_qty BETWEEN 1 AND 20),
  for_companions boolean NOT NULL DEFAULT true,
  active         boolean NOT NULL DEFAULT true,
  sort           integer NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX event_addons_event_idx ON event_addons (event_id, sort);

-- ── companions ──────────────────────────────────────────────────────────────
-- A person brought along: not a system account, but a named human with their own badge, who may
-- be signed up for the workshops and meals that allow companions.
CREATE TABLE event_companions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL,
  registration_id uuid NOT NULL REFERENCES event_registrations (id) ON DELETE CASCADE,
  full_name       text NOT NULL,
  national_id     text,
  relation        text,
  mobile          text,
  code            text NOT NULL,
  attended_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX event_companions_reg_idx ON event_companions (registration_id);

ALTER TABLE registration_items
  ADD CONSTRAINT registration_items_companion_fk FOREIGN KEY (companion_id) REFERENCES event_companions (id) ON DELETE CASCADE;

-- the organiser decides whether companions are allowed at all, what one costs and how many
ALTER TABLE events ADD COLUMN companions_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE events ADD COLUMN companion_fee bigint NOT NULL DEFAULT 0 CHECK (companion_fee >= 0);
ALTER TABLE events ADD COLUMN companion_max integer NOT NULL DEFAULT 2 CHECK (companion_max BETWEEN 1 AND 10);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['event_workshops', 'event_addons', 'event_companions'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id())', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON event_workshops, event_addons, event_companions TO uni_app, uni_system;
