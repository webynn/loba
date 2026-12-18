CREATE TABLE IF NOT EXISTS studio_admins (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS studio_sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id UUID NOT NULL REFERENCES studio_admins(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS studio_login_attempts (
  key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 1,
  resets_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS studio_lessons (
  id TEXT PRIMARY KEY,
  content JSONB NOT NULL,
  published JSONB,
  version INTEGER NOT NULL DEFAULT 1,
  published_version INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS studio_activity (
  id BIGSERIAL PRIMARY KEY,
  admin_email TEXT NOT NULL,
  action TEXT NOT NULL,
  lesson_title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS studio_migrations (
  name TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS studio_audio (
  id UUID PRIMARY KEY,
  mime TEXT NOT NULL,
  data BYTEA NOT NULL,
  admin_email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS studio_sessions_expiry ON studio_sessions(expires_at);
ALTER TABLE studio_admins ADD COLUMN IF NOT EXISTS approved BOOLEAN NOT NULL DEFAULT TRUE;

-- Learning languages are managed in Studio. Learners only see visible ones.
CREATE TABLE IF NOT EXISTS studio_languages (
  code TEXT PRIMARY KEY,
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  greeting TEXT NOT NULL DEFAULT '',
  cheer TEXT NOT NULL DEFAULT '',
  region_fr TEXT NOT NULL DEFAULT '',
  region_en TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#1c9bef',
  position INTEGER NOT NULL DEFAULT 100,
  published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Learner accounts: name, email and a password hash. Separate from Studio editors.
CREATE TABLE IF NOT EXISTS learners (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS learner_sessions (
  token_hash TEXT PRIMARY KEY,
  learner_id UUID NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS learner_sessions_expiry ON learner_sessions(expires_at);
CREATE TABLE IF NOT EXISTS learner_progress (
  learner_id UUID PRIMARY KEY REFERENCES learners(id) ON DELETE CASCADE,
  state JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Google identities belong only to learners, never Studio administrators.
ALTER TABLE learners ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE learners ADD COLUMN IF NOT EXISTS google_sub TEXT UNIQUE;
ALTER TABLE learner_sessions ADD COLUMN IF NOT EXISTS google_auth_at TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS learner_oauth_attempts (
  state_hash TEXT PRIMARY KEY,
  binding_hash TEXT NOT NULL,
  verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  session_hash TEXT,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '10 minutes'
);
CREATE INDEX IF NOT EXISTS learner_oauth_expiry ON learner_oauth_attempts(expires_at);

-- Bind native sign-in to its OAuth attempt; older web attempts remain compatible.
ALTER TABLE learner_oauth_attempts ADD COLUMN IF NOT EXISTS app_challenge TEXT;
ALTER TABLE learner_oauth_attempts ADD COLUMN IF NOT EXISTS app_state TEXT;
CREATE TABLE IF NOT EXISTS learner_app_handoffs (
  code_hash TEXT PRIMARY KEY,
  learner_id UUID NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  challenge TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '2 minutes'
);
CREATE INDEX IF NOT EXISTS learner_app_handoffs_expiry ON learner_app_handoffs(expires_at);

CREATE TABLE IF NOT EXISTS beta_testers (
 id uuid PRIMARY KEY,
 name text NOT NULL,
 email text NOT NULL,
 platform text NOT NULL CHECK (platform IN ('ios','android')),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(email,platform)
);

ALTER TABLE beta_testers
 ADD COLUMN IF NOT EXISTS phone text,
 ADD COLUMN IF NOT EXISTS channel_consent_at timestamptz;

-- Background songs are separate from short lesson recordings (and their cleanup).
CREATE TABLE IF NOT EXISTS studio_music (
 id uuid PRIMARY KEY, title text NOT NULL, credit text NOT NULL DEFAULT '',
 enabled boolean NOT NULL DEFAULT false, position integer NOT NULL DEFAULT 0,
 mime text NOT NULL, data bytea NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tester_feedback (
 id UUID PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL,
 platform TEXT NOT NULL CHECK(platform IN ('ios','android','web')),
 kind TEXT NOT NULL CHECK(kind IN ('bug','idea','other')),
 title TEXT NOT NULL, details TEXT NOT NULL, device TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','reviewing','resolved')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tester_feedback_created ON tester_feedback(created_at DESC);

CREATE TABLE IF NOT EXISTS tester_feedback_images (
 id UUID PRIMARY KEY, feedback_id UUID NOT NULL REFERENCES tester_feedback(id) ON DELETE CASCADE,
 mime TEXT NOT NULL, data BYTEA NOT NULL CHECK(octet_length(data) <= 2097152), position INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS tester_feedback_images_parent ON tester_feedback_images(feedback_id);

ALTER TABLE learners ADD COLUMN IF NOT EXISTS reset_token_hash TEXT;
ALTER TABLE learners ADD COLUMN IF NOT EXISTS reset_expires_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS learner_reset_token ON learners(reset_token_hash) WHERE reset_token_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS studio_ios_download_days (
  day date PRIMARY KEY,
  countries jsonb NOT NULL
);

-- Weekly leagues use UTC Monday boundaries. No profile names on the board.
CREATE TABLE IF NOT EXISTS league_week (
  week date NOT NULL, lang text NOT NULL CHECK(lang IN ('ln','sw')),
  player uuid NOT NULL REFERENCES learners(id) ON DELETE CASCADE,
  alias text NOT NULL, visible boolean NOT NULL DEFAULT true,
  points int NOT NULL DEFAULT 0, words int NOT NULL DEFAULT 0, games int NOT NULL DEFAULT 0,
  lessons int NOT NULL DEFAULT 0, days int NOT NULL DEFAULT 0, ledger jsonb NOT NULL DEFAULT '{}',
  ticket text, rival uuid REFERENCES learners(id) ON DELETE SET NULL,
  base int NOT NULL DEFAULT 0, winner uuid REFERENCES learners(id) ON DELETE SET NULL,
  PRIMARY KEY(week,lang,player), UNIQUE(week,lang,alias)
);
CREATE UNIQUE INDEX IF NOT EXISTS league_invite ON league_week(ticket) WHERE ticket IS NOT NULL AND ticket <> 'random';
CREATE INDEX IF NOT EXISTS league_rank ON league_week(week,lang,points DESC,words DESC) WHERE visible;

CREATE TABLE IF NOT EXISTS ios_update_devices (
  installation text PRIMARY KEY, token text UNIQUE NOT NULL,
  version text NOT NULL, build text NOT NULL, locale text NOT NULL,
  environment text NOT NULL, seen timestamptz NOT NULL DEFAULT now(),
  notified text, sending_until timestamptz
);
CREATE INDEX IF NOT EXISTS ios_update_seen ON ios_update_devices(seen);

-- Physical merchandise is separate from in-game rewards.
CREATE TABLE IF NOT EXISTS shop_products (
  id TEXT PRIMARY KEY,
  content JSONB NOT NULL,
  position INTEGER NOT NULL CHECK (position BETWEEN 1 AND 9999),
  published BOOLEAN NOT NULL DEFAULT FALSE,
  photo BYTEA,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  CHECK (deleted_at IS NULL OR NOT published)
);

-- Counts only. No person, session, URL, query or device identifiers.
CREATE TABLE IF NOT EXISTS public_learning_counts (
  day date NOT NULL, source text NOT NULL, action text NOT NULL, total bigint NOT NULL,
  PRIMARY KEY(day,source,action)
);
