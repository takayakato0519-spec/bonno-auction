CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS routes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),created_at timestamptz DEFAULT now(),
 title text NOT NULL,description text,event_slug text UNIQUE,event_mode text DEFAULT 'bonno',is_deleted boolean DEFAULT false,
 event_cover_url text,event_starts_at timestamptz,event_ends_at timestamptz,event_area text,event_fee text,event_meeting_info text,event_photo_urls text[]
);
ALTER TABLE routes ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS bonno_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_slug text NOT NULL,
  text text NOT NULL,
  nickname text,
  status text NOT NULL DEFAULT 'visible',
  featured_at timestamptz,
  intensity_score integer,
  ai_keywords text[],
  analyzed_at timestamptz,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bonno_event_status ON bonno_submissions (event_slug, status);
ALTER TABLE bonno_submissions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bonno_investments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_slug text NOT NULL,
  submission_id uuid NOT NULL REFERENCES bonno_submissions(id) ON DELETE CASCADE,
  voter_token text NOT NULL,
  amount integer NOT NULL CHECK (amount > 0),
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bonno_investments_submission ON bonno_investments (submission_id);
CREATE INDEX IF NOT EXISTS idx_bonno_investments_voter ON bonno_investments (event_slug, voter_token);
ALTER TABLE bonno_investments ENABLE ROW LEVEL SECURITY;

ALTER TABLE routes ADD COLUMN IF NOT EXISTS bonno_requires_moderation boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS bonno_voting_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_slug text NOT NULL,
  code text NOT NULL,
  redeemed_at timestamptz,
  redeemed_voter_token text,
  created_at timestamptz DEFAULT now(),
  UNIQUE (event_slug, code)
);
CREATE INDEX IF NOT EXISTS idx_bonno_voting_codes_event ON bonno_voting_codes (event_slug);
CREATE INDEX IF NOT EXISTS idx_bonno_voting_codes_redeemed_token ON bonno_voting_codes (event_slug, redeemed_voter_token);
ALTER TABLE bonno_voting_codes ENABLE ROW LEVEL SECURITY;

ALTER TABLE routes ADD COLUMN IF NOT EXISTS bonno_requires_voting_code boolean NOT NULL DEFAULT false;
ALTER TABLE routes ADD COLUMN IF NOT EXISTS bonno_console_password text;
CREATE TABLE IF NOT EXISTS bonno_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_slug text NOT NULL,
  submission_id uuid NOT NULL REFERENCES bonno_submissions(id) ON DELETE CASCADE,
  reason text NOT NULL,
  note text,
  reporter_session text,
  status text NOT NULL DEFAULT 'pending', -- 'pending' | 'reviewed'
  created_at timestamptz DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by text
);
CREATE INDEX IF NOT EXISTS idx_bonno_reports_event_status ON bonno_reports (event_slug, status);
CREATE INDEX IF NOT EXISTS idx_bonno_reports_submission ON bonno_reports (submission_id);
ALTER TABLE bonno_reports ENABLE ROW LEVEL SECURITY;

