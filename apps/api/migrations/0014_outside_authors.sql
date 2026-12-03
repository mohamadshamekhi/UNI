-- Outside authors: people without a membership who send a paper to a call for papers that is open
-- to everyone. They get a membership with a status of its own ("author") rather than "active", so
-- every existing member-only check (news, events, workflows, notifications) keeps them out and only
-- the paper routes let them in. Applying for real membership later turns the same row into a request.
ALTER TABLE memberships DROP CONSTRAINT memberships_status_check;
ALTER TABLE memberships ADD CONSTRAINT memberships_status_check
  CHECK (status IN ('draft', 'pending_review', 'needs_revision', 'active', 'rejected', 'suspended', 'ended', 'author'));
-- one outside-author row per person and university, even when two papers are sent at once
CREATE UNIQUE INDEX memberships_author_uq ON memberships (tenant_id, user_id) WHERE status = 'author';
