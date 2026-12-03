-- Conference page built by the organiser: sections (banner, …, and the event's own blocks) placed
-- in a full-width top, a main column and a side column. NULL keeps the standard event page.
ALTER TABLE events ADD COLUMN page jsonb;
