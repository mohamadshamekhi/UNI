-- EVT-14 — the conference's discussion forum: participants ask, the secretariat answers, and the
-- organiser moderates. Topics hold posts, posts can be liked, answered and reported; the whole
-- thing is per event and opens only when the organiser turns it on.

ALTER TABLE events ADD COLUMN forum_enabled boolean NOT NULL DEFAULT false;
-- who may write: everyone registered, or any member of the university
ALTER TABLE events ADD COLUMN forum_writers text NOT NULL DEFAULT 'registered' CHECK (forum_writers IN ('registered', 'members'));

CREATE TABLE forum_topics (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL,
  event_id       uuid NOT NULL,
  title          text NOT NULL CHECK (length(btrim(title)) BETWEEN 3 AND 200),
  body           text NOT NULL CHECK (length(btrim(body)) BETWEEN 2 AND 5000),
  /* a free label the organiser suggests: «ثبت‌نام», «مقالات», «اسکان» … */
  category       text,
  author_user_id uuid NOT NULL,
  /* the secretariat's own posts are marked, so an answer carries weight */
  official       boolean NOT NULL DEFAULT false,
  pinned         boolean NOT NULL DEFAULT false,
  locked         boolean NOT NULL DEFAULT false,
  hidden         boolean NOT NULL DEFAULT false,
  reply_count    integer NOT NULL DEFAULT 0,
  view_count     integer NOT NULL DEFAULT 0,
  last_reply_at  timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX forum_topics_event_idx ON forum_topics (event_id, pinned DESC, last_reply_at DESC NULLS LAST, created_at DESC);

CREATE TABLE forum_posts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL,
  topic_id       uuid NOT NULL REFERENCES forum_topics (id) ON DELETE CASCADE,
  /* one level of threading: a reply to a reply still hangs off the first one */
  parent_id      uuid REFERENCES forum_posts (id) ON DELETE CASCADE,
  body           text NOT NULL CHECK (length(btrim(body)) BETWEEN 2 AND 5000),
  author_user_id uuid NOT NULL,
  official       boolean NOT NULL DEFAULT false,
  /* the asker or the secretariat marked this one as the answer */
  is_answer      boolean NOT NULL DEFAULT false,
  hidden         boolean NOT NULL DEFAULT false,
  like_count     integer NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  edited_at      timestamptz
);
CREATE INDEX forum_posts_topic_idx ON forum_posts (topic_id, created_at);

CREATE TABLE forum_likes (
  tenant_id uuid NOT NULL,
  post_id   uuid NOT NULL REFERENCES forum_posts (id) ON DELETE CASCADE,
  user_id   uuid NOT NULL,
  at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE forum_reports (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL,
  event_id         uuid NOT NULL,
  topic_id         uuid REFERENCES forum_topics (id) ON DELETE CASCADE,
  post_id          uuid REFERENCES forum_posts (id) ON DELETE CASCADE,
  reporter_user_id uuid NOT NULL,
  reason           text NOT NULL CHECK (length(btrim(reason)) BETWEEN 2 AND 500),
  status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'kept', 'removed')),
  handled_by       uuid,
  handled_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK ((topic_id IS NULL) <> (post_id IS NULL)),
  FOREIGN KEY (tenant_id, event_id) REFERENCES events (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX forum_reports_event_idx ON forum_reports (event_id, status, created_at DESC);
-- the same person reports the same thing once
CREATE UNIQUE INDEX forum_reports_once_uq ON forum_reports (
  reporter_user_id,
  COALESCE(topic_id, '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE(post_id, '00000000-0000-0000-0000-000000000000'::uuid)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['forum_topics', 'forum_posts', 'forum_likes', 'forum_reports'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id())', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON forum_topics, forum_posts, forum_likes, forum_reports TO uni_app, uni_system;
