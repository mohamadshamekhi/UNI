-- EVT-15 — the programme of a conference: the sessions of each day (opening, panels, talks,
-- poster rounds) and what happens inside each one, minute by minute. A line of a session may
-- point at an accepted paper, so the programme and the papers stay one thing.

CREATE TABLE event_sessions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL,
  event_id    uuid NOT NULL,
  day_id      uuid REFERENCES event_days (id) ON DELETE SET NULL,
  title       text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 200),
  kind        text NOT NULL DEFAULT 'talk' CHECK (kind IN ('ceremony', 'talk', 'panel', 'poster', 'workshop', 'break', 'other')),
  room        text,
  /* who runs it, and who sits on the panel */
  chair       text,
  description text,
  starts_at   timestamptz,
  ends_at     timestamptz,
  online_url  text,
  active      boolean NOT NULL DEFAULT true,
  sort        integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX event_sessions_event_idx ON event_sessions (event_id, sort, starts_at);

CREATE TABLE session_items (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL,
  session_id  uuid NOT NULL REFERENCES event_sessions (id) ON DELETE CASCADE,
  /* an accepted paper of this conference, when the line is a presentation of one */
  paper_id    uuid REFERENCES papers (id) ON DELETE SET NULL,
  kind        text NOT NULL DEFAULT 'paper' CHECK (kind IN ('paper', 'talk', 'break', 'other')),
  title       text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 300),
  presenter   text,
  affiliation text,
  starts_at   timestamptz,
  ends_at     timestamptz,
  note        text,
  sort        integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX session_items_session_idx ON session_items (session_id, sort, starts_at);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['event_sessions', 'session_items'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id())', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON event_sessions, session_items TO uni_app, uni_system;
