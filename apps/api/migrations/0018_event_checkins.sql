-- EVT-12 — the entry badge and the door. Every participant and every companion already carries a
-- code; this is the log of what that code was used for: walking in, sitting in a workshop, taking
-- the lunch of the second day. One row per scan, so a meal bought twice may be taken twice and a
-- workshop seat only once.

CREATE TABLE event_checkins (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL,
  event_id        uuid NOT NULL,
  registration_id uuid NOT NULL REFERENCES event_registrations (id) ON DELETE CASCADE,
  /* null = the participant themselves; otherwise the companion who was scanned */
  companion_id    uuid REFERENCES event_companions (id) ON DELETE CASCADE,
  /* entry: through the gate. workshop / addon: the thing in ref_id was used */
  kind            text NOT NULL CHECK (kind IN ('entry', 'workshop', 'addon')),
  ref_id          uuid,
  day_id          uuid REFERENCES event_days (id) ON DELETE SET NULL,
  /* the Tehran calendar day of the scan, so a gate entry is once a day */
  on_day          date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Tehran')::date),
  note            text,
  by_user_id      uuid,
  at              timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'entry') = (ref_id IS NULL)),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX event_checkins_event_idx ON event_checkins (event_id, at DESC);
CREATE INDEX event_checkins_who_idx ON event_checkins (registration_id, companion_id, kind, ref_id);

-- a badge is scanned at the gate once a day at most: the same person, the same day, one entry row
CREATE UNIQUE INDEX event_checkins_entry_day_uq
  ON event_checkins (registration_id, COALESCE(companion_id, '00000000-0000-0000-0000-000000000000'::uuid), on_day)
  WHERE kind = 'entry';

-- a badge code is looked up by the scanner: by event for a participant, on its own for a companion
CREATE INDEX event_registrations_code_idx ON event_registrations (event_id, code);
CREATE INDEX event_companions_code_idx ON event_companions (code);

ALTER TABLE event_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_checkins FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON event_checkins USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON event_checkins TO uni_app, uni_system;
