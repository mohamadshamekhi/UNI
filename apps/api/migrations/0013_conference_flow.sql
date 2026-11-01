-- Call-for-papers approval and the per-event flow after acceptance.
ALTER TABLE events ADD COLUMN paper_call_status text NOT NULL DEFAULT 'none' CHECK (paper_call_status IN ('none', 'pending', 'approved', 'rejected'));
ALTER TABLE events ADD COLUMN paper_call_note text;
ALTER TABLE events ADD COLUMN paper_call_decided_by uuid REFERENCES users (id);
ALTER TABLE events ADD COLUMN paper_call_decided_at timestamptz;
ALTER TABLE events ADD COLUMN paper_flow jsonb;
-- calls created before approval existed keep working
UPDATE events SET paper_call_status = 'approved' WHERE paper_track_id IS NOT NULL;

ALTER TABLE papers ADD COLUMN conference_stage text CHECK (conference_stage IN ('awaiting_final', 'awaiting_payment', 'confirmed'));
ALTER TABLE papers ADD COLUMN presentation text CHECK (presentation IN ('oral', 'poster', 'print'));
ALTER TABLE papers ADD COLUMN final_file_id uuid;
ALTER TABLE papers ADD COLUMN final_due_at timestamptz;
ALTER TABLE papers ADD COLUMN final_submitted_at timestamptz;
ALTER TABLE papers ADD COLUMN fee_request_id uuid;
ALTER TABLE papers ADD COLUMN conference_registration_id uuid;

ALTER TABLE payment_requests DROP CONSTRAINT payment_requests_ref_type_check;
ALTER TABLE payment_requests ADD CONSTRAINT payment_requests_ref_type_check CHECK (ref_type IN ('case', 'event_registration', 'paper', 'manual'));
