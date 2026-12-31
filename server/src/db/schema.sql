-- Camel Kanban schema

-- Deferred triggers (see log_sprint_estimate) run at once here: an event that
-- still waits would refuse a later ALTER TABLE.
SET CONSTRAINTS ALL IMMEDIATE;

CREATE TABLE IF NOT EXISTS columns (
  id          SERIAL PRIMARY KEY,
  title       TEXT NOT NULL,
  position    DOUBLE PRECISION NOT NULL,
  wip_limit   INTEGER CHECK (wip_limit IS NULL OR wip_limit > 0),
  policy      TEXT NOT NULL DEFAULT '',
  is_done     BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS cards (
  id          SERIAL PRIMARY KEY,
  column_id   INTEGER NOT NULL REFERENCES columns(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  position    DOUBLE PRECISION NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at  TIMESTAMPTZ,
  done_at     TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS card_events (
  id             SERIAL PRIMARY KEY,
  card_id        INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  from_column_id INTEGER REFERENCES columns(id) ON DELETE SET NULL,
  to_column_id   INTEGER NOT NULL REFERENCES columns(id) ON DELETE CASCADE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cards_column ON cards(column_id);
CREATE INDEX IF NOT EXISTS idx_events_card ON card_events(card_id);

-- Private image attachments for board cards. Paths point to storage managed by
-- the attachment provider; image bytes are never stored in PostgreSQL.
CREATE TABLE IF NOT EXISTS attachments (
  id                    SERIAL PRIMARY KEY,
  card_id               INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  mime_type             TEXT NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg')),
  thumbnail_path        TEXT NOT NULL,
  original_path         TEXT NOT NULL,
  thumbnail_size_bytes  INTEGER NOT NULL
                        CHECK (thumbnail_size_bytes > 0 AND thumbnail_size_bytes <= 10485760),
  original_size_bytes   INTEGER NOT NULL
                        CHECK (original_size_bytes > 0 AND original_size_bytes <= 10485760),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attachments_card_created
  ON attachments(card_id, created_at, id);

-- Team collaboration (2026-06: auth, optimistic locking, activity feed)

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  display_name  TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

-- Optimistic locking: clients send the version they last saw; a mismatch
-- means someone else changed the card first (conflict -> 409).
ALTER TABLE cards ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

-- Activity feed: who did what, beyond column moves.
ALTER TABLE card_events ADD COLUMN IF NOT EXISTS actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE card_events ADD COLUMN IF NOT EXISTS event_type TEXT NOT NULL DEFAULT 'move';
ALTER TABLE card_events ADD COLUMN IF NOT EXISTS payload JSONB NOT NULL DEFAULT '{}';
ALTER TABLE card_events ALTER COLUMN to_column_id DROP NOT NULL;
-- Delete events outlive the card row (card_id NULL, title kept in payload).
ALTER TABLE card_events ALTER COLUMN card_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_events_created ON card_events(created_at DESC);

-- Soft delete: cards are marked, not removed, so activity history and the
-- card_events FK survive. All board/flow queries filter `deleted_at IS NULL`.
ALTER TABLE cards ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_cards_active ON cards(column_id) WHERE deleted_at IS NULL;

-- Settings infrastructure (T1 foundation): single table, typed columns only (no JSONB),
-- global version for optimistic locking on PATCH, IF NOT EXISTS for idempotent re-runs.
-- migrate.ts applies ONLY this schema.sql (no migrations/ dir or separate files).
CREATE TABLE IF NOT EXISTS settings (
  key       TEXT PRIMARY KEY,
  text_value TEXT,
  bool_value BOOLEAN,
  version   INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Multi-workspace (2026-06: workspace boundaries, idempotent migration)

CREATE TABLE IF NOT EXISTS workspaces (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_personal   BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workspace_members (
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role         TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
  joined_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id),
  UNIQUE (user_id, workspace_id)
);

CREATE TABLE IF NOT EXISTS workspace_invites (
  id           SERIAL PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  username     TEXT NOT NULL,
  role         TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
  invited_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, username)
);

-- Shareable workspace invite link: one active link per workspace. The token is
-- derived (HMAC of workspace id + nonce) so owners can copy it again; only its
-- sha256 is used for lookup. Revoke deletes the row; regenerate replaces it.
CREATE TABLE IF NOT EXISTS workspace_invite_links (
  workspace_id INTEGER PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  nonce        TEXT NOT NULL,
  token_hash   TEXT NOT NULL UNIQUE,
  created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ NOT NULL
);

ALTER TABLE columns ADD COLUMN IF NOT EXISTS workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE card_events ADD COLUMN IF NOT EXISTS workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_columns_workspace ON columns(workspace_id);
CREATE INDEX IF NOT EXISTS idx_cards_workspace ON cards(workspace_id);
CREATE INDEX IF NOT EXISTS idx_events_workspace ON card_events(workspace_id);
CREATE INDEX IF NOT EXISTS idx_settings_workspace ON settings(workspace_id);

-- Legacy data migration: skip when workspaces already exist (idempotent re-run).
DO $$
DECLARE
  default_ws_id INTEGER;
  u RECORD;
  personal_ws_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM workspaces LIMIT 1) THEN
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM users LIMIT 1) THEN
    RETURN;
  END IF;

  INSERT INTO workspaces (name, owner_user_id, is_personal)
  SELECT 'Default Workspace', (SELECT id FROM users ORDER BY id LIMIT 1), false
  RETURNING id INTO default_ws_id;

  INSERT INTO workspace_members (workspace_id, user_id, role)
  SELECT
    default_ws_id,
    usr.id,
    CASE WHEN usr.id = (SELECT MIN(id) FROM users) THEN 'owner' ELSE 'member' END
  FROM users usr;

  FOR u IN SELECT id, display_name FROM users ORDER BY id LOOP
    INSERT INTO workspaces (name, owner_user_id, is_personal)
    VALUES (u.display_name || '''s Workspace', u.id, true)
    RETURNING id INTO personal_ws_id;

    INSERT INTO workspace_members (workspace_id, user_id, role)
    VALUES (personal_ws_id, u.id, 'owner');
  END LOOP;

  UPDATE columns SET workspace_id = default_ws_id WHERE workspace_id IS NULL;
  UPDATE cards SET workspace_id = default_ws_id WHERE workspace_id IS NULL;
  UPDATE card_events SET workspace_id = default_ws_id WHERE workspace_id IS NULL;
  UPDATE settings SET workspace_id = default_ws_id WHERE workspace_id IS NULL;
END $$;

-- Settings re-key: (1) column added above, (2) backfill in DO block, (3) NOT NULL + composite PK.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'settings'::regclass
      AND contype = 'p'
      AND array_length(conkey, 1) = 1
  ) THEN
    ALTER TABLE settings DROP CONSTRAINT settings_pkey;
    ALTER TABLE settings ALTER COLUMN workspace_id SET NOT NULL;
    ALTER TABLE settings ADD PRIMARY KEY (workspace_id, key);
  END IF;
EXCEPTION
  WHEN undefined_table THEN NULL;
END $$;

-- Enforce NOT NULL on scoped board tables after legacy backfill.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM columns WHERE workspace_id IS NULL) THEN
    ALTER TABLE columns ALTER COLUMN workspace_id SET NOT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM cards WHERE workspace_id IS NULL) THEN
    ALTER TABLE cards ALTER COLUMN workspace_id SET NOT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM card_events WHERE workspace_id IS NULL) THEN
    ALTER TABLE card_events ALTER COLUMN workspace_id SET NOT NULL;
  END IF;
EXCEPTION
  WHEN undefined_column THEN NULL;
END $$;

-- Card ownership & scheduling (2026-06: assignee + due date for team PM).
-- assignee_id: who owns the card; SET NULL if the user row is deleted.
-- due_date: a calendar DATE (no time-of-day) — avoids timezone off-by-one
-- from HTML date inputs; serialized to text as 'YYYY-MM-DD'.
ALTER TABLE cards ADD COLUMN IF NOT EXISTS assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS due_date DATE;

-- OAuth integration: Better Auth support (2026-06: additive, non-destructive)
-- Make username / password_hash nullable to support OAuth-only users.
ALTER TABLE users ALTER COLUMN username DROP NOT NULL;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

-- Email is captured ONLY via OAuth (always provider-verified).
ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT false;
-- updated_at required by Better Auth user model adapter.
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
-- NOTE: NO backfill. Per spec (Scope + Rule 3), existing password users have
-- email_verified=false and ARE intentionally gated until they link a provider.
-- Do not flip email_verified for password users — that defeats the email gate.

-- Partial unique index: multiple NULL emails allowed; non-NULL emails must be unique.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email IS NOT NULL;

-- Better Auth expects an `image` column for OAuth avatar URLs (not remapped in fields config).
ALTER TABLE users ADD COLUMN IF NOT EXISTS image TEXT;

-- Avatar picked in Settings (Avatartion part indexes); NULL = use provider photo or initials.
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_config JSONB;

-- Better Auth OAuth identity table (one row per provider-link per user).
CREATE TABLE IF NOT EXISTS ba_accounts (
  id                        TEXT PRIMARY KEY,
  account_id                TEXT NOT NULL,
  provider_id               TEXT NOT NULL,
  user_id                   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_token              TEXT,
  refresh_token             TEXT,
  id_token                  TEXT,
  access_token_expires_at   TIMESTAMPTZ,
  refresh_token_expires_at  TIMESTAMPTZ,
  scope                     TEXT,
  password                  TEXT,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ba_accounts_user ON ba_accounts(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ba_accounts_provider ON ba_accounts(provider_id, account_id);

-- Better Auth verification tokens (OAuth state, PKCE, etc.).
CREATE TABLE IF NOT EXISTS ba_verifications (
  id           TEXT PRIMARY KEY,
  identifier   TEXT NOT NULL,
  value        TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  created_at   TIMESTAMPTZ DEFAULT now(),
  updated_at   TIMESTAMPTZ DEFAULT now()
);

-- Better Auth internal sessions (separate from camel_session authority → sessions table).
CREATE TABLE IF NOT EXISTS ba_sessions (
  id          TEXT PRIMARY KEY,
  expires_at  TIMESTAMPTZ NOT NULL,
  token       TEXT NOT NULL UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  ip_address  TEXT,
  user_agent  TEXT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_ba_sessions_user ON ba_sessions(user_id);

-- Account-level auth/security audit log. Distinct from card_events (which is the
-- card activity log, FK to cards + workspace_id NOT NULL). Used for events that
-- have no card/workspace context — e.g. the Rule 4 link-collision orphan event.
CREATE TABLE IF NOT EXISTS auth_audit (
  id          SERIAL PRIMARY KEY,
  actor_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  event_type  TEXT NOT NULL,
  payload     JSONB NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_auth_audit_actor ON auth_audit(actor_id);

-- Performance indexes (issue #72)
-- Invite lookup by username (workspace list endpoint)
CREATE INDEX IF NOT EXISTS idx_invites_username
  ON workspace_invites(username);

-- Activity feed: filter by workspace + sort by recency in one index
CREATE INDEX IF NOT EXISTS idx_events_workspace_created
  ON card_events(workspace_id, created_at DESC, id DESC);

-- Board read: filter live cards by workspace + sort by position
CREATE INDEX IF NOT EXISTS idx_cards_workspace_position
  ON cards(workspace_id, position) WHERE deleted_at IS NULL;

-- Multiple assignees per card (junction table; replaces cards.assignee_id).
CREATE TABLE IF NOT EXISTS card_assignees (
  card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (card_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_card_assignees_user ON card_assignees(user_id);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'cards' AND column_name = 'assignee_id'
  ) THEN
    INSERT INTO card_assignees (card_id, user_id)
    SELECT id, assignee_id FROM cards
    WHERE assignee_id IS NOT NULL
    ON CONFLICT DO NOTHING;
    ALTER TABLE cards DROP COLUMN assignee_id;
  END IF;
END $$;

-- Signable columns: auto-assign cards to a designated member when moved/created.
-- is_signable: marks a column as having auto-assign behavior.
-- signable_assignee_id: the workspace member to auto-assign; SET NULL if user is deleted.
-- Non-exclusive: multiple columns can be signable, each with their own assignee.
ALTER TABLE columns ADD COLUMN IF NOT EXISTS is_signable BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE columns ADD COLUMN IF NOT EXISTS signable_assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL;

-- Column color: allows users to customize column appearance with predefined palettes.
-- Stores palette name (e.g. 'powder-blue', 'pale-sky') or NULL for default neutral styling.
ALTER TABLE columns ADD COLUMN IF NOT EXISTS color TEXT;

-- Notification center (2026-06: inbox, domain events, due date reminders)

CREATE TABLE IF NOT EXISTS workspace_settings (
  workspace_id  INTEGER PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  timezone      TEXT NOT NULL DEFAULT 'UTC'
);

CREATE TABLE IF NOT EXISTS notifications (
  id              SERIAL PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id    INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  type            TEXT NOT NULL,
  title           TEXT NOT NULL,
  body            TEXT,
  card_id         INTEGER REFERENCES cards(id) ON DELETE SET NULL,
  board_id        INTEGER,
  actor_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  read_at         TIMESTAMPTZ,
  source_deleted  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON notifications(user_id, read_at) WHERE read_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON notifications(user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_reminder_daily
  ON notifications(user_id, card_id, ((created_at AT TIME ZONE 'UTC')::date))
  WHERE type = 'due_date_reminder';

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS board_id INTEGER;

-- Tracker entity (2026-08: backlog/product items, independent of Board cards)

ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS tracker_key_counter INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS tracker_vocabularies (
  id           SERIAL PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('status', 'priority', 'label')),
  name         TEXT NOT NULL,
  position     DOUBLE PRECISION NOT NULL,
  colour       TEXT NOT NULL,
  slot         TEXT CHECK (slot IN ('backlog', 'todo', 'in_progress', 'done', 'canceled')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tracker_vocab_workspace_kind_name
  ON tracker_vocabularies (workspace_id, kind, lower(name));

CREATE INDEX IF NOT EXISTS idx_tracker_vocab_workspace_kind_position
  ON tracker_vocabularies (workspace_id, kind, position);

-- Retroactive default vocabulary for all existing workspaces (idempotent re-run).
DO $$
DECLARE
  ws RECORD;
BEGIN
  -- Keep in sync with tracker-vocabulary-seed.ts (DEFAULT_TRACKER_VOCABULARY); pairs with category backfill below
  FOR ws IN SELECT id FROM workspaces LOOP
    INSERT INTO tracker_vocabularies (workspace_id, kind, name, position, colour)
    SELECT ws.id, v.kind, v.name, v.position, v.colour
    FROM (VALUES
      ('status',   'Backlog',       1024::double precision, 'oklch(0.89 0.07 250)'),
      ('status',   'Todo',          2048::double precision, 'oklch(0.89 0.07 200)'),
      ('status',   'In Progress',   3072::double precision, 'oklch(0.89 0.07 150)'),
      ('status',   'Done',          4096::double precision, 'oklch(0.89 0.07 140)'),
      ('status',   'Canceled',      5120::double precision, 'oklch(0.89 0.07 30)'),
      ('priority', 'High',          1024::double precision, 'oklch(0.89 0.07 25)'),
      ('priority', 'Medium',        2048::double precision, 'oklch(0.89 0.07 85)'),
      ('priority', 'Low',           3072::double precision, 'oklch(0.89 0.07 220)'),
      ('label',    'Feature',       1024::double precision, 'oklch(0.89 0.07 280)'),
      ('label',    'Bug',           2048::double precision, 'oklch(0.89 0.07 15)'),
      ('label',    'Maintain',      3072::double precision, 'oklch(0.89 0.07 180)')
    ) AS v(kind, name, position, colour)
    WHERE NOT EXISTS (
      SELECT 1
      FROM tracker_vocabularies tv
      WHERE tv.workspace_id = ws.id
        AND tv.kind = v.kind
        AND lower(tv.name) = lower(v.name)
    );
  END LOOP;
END $$;

-- Tracker project / phase / WBS (2026-08-05)

CREATE TABLE IF NOT EXISTS tracker_projects (
  id           SERIAL PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  start_date   DATE,
  end_date     DATE,
  position     DOUBLE PRECISION NOT NULL,
  version      INTEGER NOT NULL DEFAULT 1,
  deleted_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tracker_phases (
  id           SERIAL PRIMARY KEY,
  project_id   INTEGER NOT NULL REFERENCES tracker_projects(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  subtitle     TEXT NOT NULL DEFAULT '',
  start_date   DATE,
  end_date     DATE,
  position     DOUBLE PRECISION NOT NULL,
  version      INTEGER NOT NULL DEFAULT 1,
  deleted_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE tracker_vocabularies ADD COLUMN IF NOT EXISTS category TEXT;

-- Optional Lucide icon name (kebab-case) per project (#280).
ALTER TABLE tracker_projects ADD COLUMN IF NOT EXISTS icon TEXT;

-- Optional planning capabilities per project (#407). Off unless a project opts in.
ALTER TABLE tracker_projects ADD COLUMN IF NOT EXISTS sprints_enabled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE tracker_projects ADD COLUMN IF NOT EXISTS time_estimates_enabled BOOLEAN NOT NULL DEFAULT false;

-- Shared default view of a project (#471). NULL means List: projects of before
-- keep it without a backfill, and project creation writes Timeline.
-- Overview is legal too (#563). A database that already has the column keeps
-- the old check, so replace that check when it does not mention reports.
ALTER TABLE tracker_projects ADD COLUMN IF NOT EXISTS default_view TEXT
  CHECK (default_view IN ('board', 'list', 'timeline', 'planning', 'overview', 'reports'));
DO $project_default_view$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'tracker_projects'::regclass
      AND conname = 'tracker_projects_default_view_check'
      AND pg_get_constraintdef(oid) LIKE '%reports%'
  ) THEN
    ALTER TABLE tracker_projects
      DROP CONSTRAINT IF EXISTS tracker_projects_default_view_check;
    ALTER TABLE tracker_projects
      ADD CONSTRAINT tracker_projects_default_view_check
      CHECK (default_view IN (
        'board', 'list', 'timeline', 'planning', 'overview', 'reports'));
  END IF;
END $project_default_view$;

-- Project description (#563). Empty until a manager writes one.
ALTER TABLE tracker_projects
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';

-- An archived project (#564) stays live, but nobody sees or changes its work
-- until it is brought back. The rules are with the triggers at the end.
ALTER TABLE tracker_projects ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
-- The group of cards deleted together with it (#557, #564), and its mark as an
-- entry of Trash: projects deleted before this have none and are not listed.
ALTER TABLE tracker_projects ADD COLUMN IF NOT EXISTS delete_group UUID;
CREATE INDEX IF NOT EXISTS idx_tracker_projects_archived
  ON tracker_projects (workspace_id) WHERE archived_at IS NOT NULL;
-- 30 days after its deletion a project loses its text for good (#564), as cards
-- do (#559). The row stays, because sprint results and activity refer to it.
ALTER TABLE tracker_projects ADD COLUMN IF NOT EXISTS purged_at TIMESTAMPTZ;
DO $tracker_projects_purged_deleted$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'tracker_projects'::regclass
      AND conname = 'tracker_projects_purged_deleted'
  ) THEN
    ALTER TABLE tracker_projects ADD CONSTRAINT tracker_projects_purged_deleted
      CHECK (purged_at IS NULL OR deleted_at IS NOT NULL);
  END IF;
END $tracker_projects_purged_deleted$;
CREATE INDEX IF NOT EXISTS idx_tracker_projects_purge_due
  ON tracker_projects (deleted_at, id)
  WHERE deleted_at IS NOT NULL AND purged_at IS NULL;

-- Project Managers (#407). The membership reference drops a manager who leaves
-- the workspace. Existing projects start without one.
CREATE TABLE IF NOT EXISTS tracker_project_managers (
  project_id   INTEGER NOT NULL REFERENCES tracker_projects(id) ON DELETE CASCADE,
  workspace_id INTEGER NOT NULL,
  user_id      INTEGER NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id),
  FOREIGN KEY (workspace_id, user_id)
    REFERENCES workspace_members (workspace_id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_tracker_project_managers_member
  ON tracker_project_managers (workspace_id, user_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tracker_projects_workspace_name
  ON tracker_projects (workspace_id, lower(name))
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tracker_phases_project_name
  ON tracker_phases (project_id, lower(name))
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_tracker_projects_workspace_position
  ON tracker_projects (workspace_id, position)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_tracker_phases_project_position
  ON tracker_phases (project_id, position)
  WHERE deleted_at IS NULL;

-- Board/tracker vocabulary unification (T2): additive DDL and indexes.
-- Keep slot nullable until all legacy vocabulary rows have been classified.
ALTER TABLE tracker_vocabularies ADD COLUMN IF NOT EXISTS slot TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'tracker_vocabularies'::regclass
      AND conname = 'tracker_vocabularies_slot_check'
  ) THEN
    ALTER TABLE tracker_vocabularies
      ADD CONSTRAINT tracker_vocabularies_slot_check
      CHECK (slot IN ('backlog', 'todo', 'in_progress', 'done', 'canceled'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tracker_vocab_workspace_status_slot
  ON tracker_vocabularies (workspace_id, slot)
  WHERE kind = 'status' AND slot IS NOT NULL;

ALTER TABLE cards ADD COLUMN IF NOT EXISTS status_id INTEGER
  REFERENCES tracker_vocabularies(id);

-- cards.status_id FK uses NO ACTION, not SET NULL.
DO $cards_status_id_fk$
DECLARE
  old_conname name;
BEGIN
  SELECT c.conname INTO old_conname
  FROM pg_constraint c
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
  WHERE c.conrelid = 'cards'::regclass
    AND c.contype = 'f'
    AND a.attname = 'status_id'
    AND c.confdeltype = 'n'
  LIMIT 1;

  IF old_conname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE cards DROP CONSTRAINT %I', old_conname);
    ALTER TABLE cards
      ADD CONSTRAINT cards_status_id_fkey
      FOREIGN KEY (status_id) REFERENCES tracker_vocabularies(id);
  END IF;
EXCEPTION
  WHEN undefined_table THEN NULL;
  WHEN undefined_column THEN NULL;
END $cards_status_id_fk$;

ALTER TABLE cards ADD COLUMN IF NOT EXISTS key_number INTEGER;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS priority_id INTEGER
  REFERENCES tracker_vocabularies(id) ON DELETE SET NULL;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS project_id INTEGER
  REFERENCES tracker_projects(id) ON DELETE SET NULL;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS phase_id INTEGER
  REFERENCES tracker_phases(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_cards_status
  ON cards (status_id)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_cards_priority
  ON cards (priority_id)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_cards_project
  ON cards (project_id)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_cards_phase
  ON cards (phase_id)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_cards_workspace_key_live
  ON cards (workspace_id, key_number)
  WHERE deleted_at IS NULL AND key_number IS NOT NULL;

CREATE TABLE IF NOT EXISTS card_labels (
  card_id       INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  vocabulary_id INTEGER NOT NULL REFERENCES tracker_vocabularies(id) ON DELETE CASCADE,
  PRIMARY KEY (card_id, vocabulary_id)
);

CREATE INDEX IF NOT EXISTS idx_card_labels_vocabulary
  ON card_labels (vocabulary_id);

-- #472: a column belongs to one project's own workflow, or (NULL) to its
-- workspace. No ON DELETE action: a cascade would take the cards with it, and a
-- project row goes only with its workspace.
ALTER TABLE columns ADD COLUMN IF NOT EXISTS project_id INTEGER
  REFERENCES tracker_projects(id);
CREATE INDEX IF NOT EXISTS idx_columns_project
  ON columns(project_id) WHERE project_id IS NOT NULL;

-- T2 slot seed/update: default statuses are named identity, while slot is the
-- stable marker used for mapping. Priorities and labels intentionally remain
-- unslotted. Existing non-null slots are never overwritten.
DO $$
DECLARE
  ws RECORD;
BEGIN
  FOR ws IN SELECT id FROM workspaces LOOP
    INSERT INTO tracker_vocabularies
      (workspace_id, kind, name, position, colour, slot)
    SELECT ws.id, v.kind, v.name, v.position, v.colour, v.slot
    FROM (VALUES
      ('status',   'Backlog',       1024::double precision, 'oklch(0.89 0.07 250)', 'backlog'::text),
      ('status',   'Todo',          2048::double precision, 'oklch(0.89 0.07 200)', 'todo'::text),
      ('status',   'In Progress',   3072::double precision, 'oklch(0.89 0.07 150)', 'in_progress'::text),
      ('status',   'Done',          4096::double precision, 'oklch(0.89 0.07 140)', 'done'::text),
      ('status',   'Canceled',      5120::double precision, 'oklch(0.89 0.07 30)',  'canceled'::text),
      ('priority', 'High',          1024::double precision, 'oklch(0.89 0.07 25)',  NULL::text),
      ('priority', 'Medium',        2048::double precision, 'oklch(0.89 0.07 85)', NULL::text),
      ('priority', 'Low',           3072::double precision, 'oklch(0.89 0.07 220)', NULL::text),
      ('label',    'Feature',       1024::double precision, 'oklch(0.89 0.07 280)', NULL::text),
      ('label',    'Bug',           2048::double precision, 'oklch(0.89 0.07 15)',  NULL::text),
      ('label',    'Maintain',      3072::double precision, 'oklch(0.89 0.07 180)', NULL::text)
    ) AS v(kind, name, position, colour, slot)
    WHERE NOT EXISTS (
      SELECT 1
      FROM tracker_vocabularies tv
      WHERE tv.workspace_id = ws.id
        AND tv.kind = v.kind
        AND lower(tv.name) = lower(v.name)
    )
    AND NOT EXISTS (
      SELECT 1
      FROM tracker_vocabularies tv
      WHERE v.kind = 'status'
        AND v.slot IS NOT NULL
        AND tv.workspace_id = ws.id
        AND tv.kind = 'status'
        AND tv.slot = v.slot
    );

    UPDATE tracker_vocabularies tv
    SET slot = v.slot
    FROM (VALUES
      ('Backlog', 'backlog'::text),
      ('Todo', 'todo'::text),
      ('In Progress', 'in_progress'::text),
      ('Done', 'done'::text),
      ('Canceled', 'canceled'::text)
    ) AS v(name, slot)
    WHERE tv.workspace_id = ws.id
      AND tv.kind = 'status'
      AND lower(tv.name) = lower(v.name)
      AND tv.slot IS NULL
      AND NOT EXISTS (
        SELECT 1
        FROM tracker_vocabularies conflict
        WHERE conflict.workspace_id = tv.workspace_id
          AND conflict.kind = 'status'
          AND conflict.slot = v.slot
          AND conflict.id <> tv.id
      );
  END LOOP;
END $$;

-- board-tracker unify backfill: null-only status mapping and live key allocation.
-- The optional agent column is intentionally mentioned only inside guarded
-- EXECUTE SQL;
-- schema.sql runs before agent-schema.sql on a fresh database.
DO $board_tracker_status_backfill$
DECLARE
  has_board_id BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'columns'
      AND column_name = 'board_id'
  ) INTO has_board_id;

  IF has_board_id THEN
    EXECUTE $sql$
      WITH non_done_columns AS (
        SELECT
          col.id,
          col.workspace_id,
          col.board_id,
          row_number() OVER (
            PARTITION BY col.workspace_id, col.board_id
            ORDER BY col.position, col.id
          ) AS non_done_rank
        FROM columns AS col
        WHERE NOT col.is_done
      ),
      column_slots AS (
        SELECT col.id, col.workspace_id, col.board_id, 'done'::text AS slot
        FROM columns AS col
        WHERE col.is_done
        UNION ALL
        SELECT
          nd.id,
          nd.workspace_id,
          nd.board_id,
          CASE
            WHEN nd.non_done_rank = 1 THEN 'backlog'
            WHEN nd.non_done_rank = 2 THEN 'todo'
            ELSE 'in_progress'
          END AS slot
        FROM non_done_columns AS nd
      ),
      target AS (
        SELECT
          card.id AS card_id,
          card.workspace_id,
          card.column_id,
          target_column.board_id
        FROM cards AS card
        JOIN columns AS target_column
          ON target_column.id = card.column_id
         AND target_column.workspace_id = card.workspace_id
        WHERE card.status_id IS NULL
      ),
      resolved AS (
        SELECT target.card_id, vocabulary.id AS status_id
        FROM target
        JOIN column_slots AS col
         ON col.id = target.column_id
         AND col.workspace_id = target.workspace_id
         AND col.board_id IS NOT DISTINCT FROM target.board_id
        JOIN tracker_vocabularies AS vocabulary
          ON vocabulary.workspace_id = target.workspace_id
         AND vocabulary.kind = 'status'
         AND vocabulary.slot IS NOT NULL
         AND vocabulary.slot = col.slot
      )
      UPDATE cards AS card
      SET status_id = resolved.status_id
      FROM resolved
      WHERE card.id = resolved.card_id
        AND card.status_id IS NULL
    $sql$;
  ELSE
    EXECUTE $sql$
      WITH non_done_columns AS (
        SELECT
          col.id,
          col.workspace_id,
          row_number() OVER (
            PARTITION BY col.workspace_id
            ORDER BY col.position, col.id
          ) AS non_done_rank
        FROM columns AS col
        WHERE NOT col.is_done
      ),
      column_slots AS (
        SELECT col.id, col.workspace_id, 'done'::text AS slot
        FROM columns AS col
        WHERE col.is_done
        UNION ALL
        SELECT
          nd.id,
          nd.workspace_id,
          CASE
            WHEN nd.non_done_rank = 1 THEN 'backlog'
            WHEN nd.non_done_rank = 2 THEN 'todo'
            ELSE 'in_progress'
          END AS slot
        FROM non_done_columns AS nd
      ),
      resolved AS (
        SELECT card.id AS card_id, vocabulary.id AS status_id
        FROM cards AS card
        JOIN column_slots AS col
          ON col.id = card.column_id
         AND col.workspace_id = card.workspace_id
        JOIN tracker_vocabularies AS vocabulary
          ON vocabulary.workspace_id = card.workspace_id
         AND vocabulary.kind = 'status'
         AND vocabulary.slot IS NOT NULL
         AND vocabulary.slot = col.slot
        WHERE card.status_id IS NULL
      )
      UPDATE cards AS card
      SET status_id = resolved.status_id
      FROM resolved
      WHERE card.id = resolved.card_id
        AND card.status_id IS NULL
    $sql$;
  END IF;
END $board_tracker_status_backfill$;

-- Column status roles (#284). A column's effective status slot is
-- `is_done ? 'done' : status_role`; `is_done` keeps its own meaning. Done
-- columns store a fallback role used when Done is cleared.
ALTER TABLE columns ADD COLUMN IF NOT EXISTS status_role TEXT;
-- #472: a deleted column is retired and its row stays, because cards and their
-- history refer to it.
ALTER TABLE columns ADD COLUMN IF NOT EXISTS retired_at TIMESTAMPTZ;
DO $column_status_role_check$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'columns_status_role_check'
      AND conrelid = 'columns'::regclass
  ) THEN
    ALTER TABLE columns
      ADD CONSTRAINT columns_status_role_check
      CHECK (status_role IN ('backlog', 'todo', 'in_progress'));
  END IF;
END $column_status_role_check$;

-- One-time backfill: preserve the positional mapping (first non-done column
-- per board is backlog, second todo, later in_progress; done columns fall back
-- to in_progress). Only NULL rows are touched, so re-runs are no-ops.
-- `board_id` is added by agent-schema.sql, which runs after this file on a
-- fresh database, so it is referenced only inside guarded EXECUTE SQL.
DO $column_status_role_backfill$
DECLARE
  has_board_id BOOLEAN;
  partition_sql TEXT;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'columns'
      AND column_name = 'board_id'
  ) INTO has_board_id;

  partition_sql := CASE
    WHEN has_board_id THEN 'col.workspace_id, col.board_id'
    ELSE 'col.workspace_id'
  END;

  EXECUTE format($sql$
    WITH ranked AS (
      SELECT
        col.id,
        row_number() OVER (
          PARTITION BY %s
          ORDER BY col.position, col.id
        ) AS non_done_rank
      FROM columns AS col
      WHERE NOT col.is_done
    )
    UPDATE columns AS col
    SET status_role = CASE
      WHEN col.is_done THEN 'in_progress'
      WHEN ranked.non_done_rank = 1 THEN 'backlog'
      WHEN ranked.non_done_rank = 2 THEN 'todo'
      ELSE 'in_progress'
    END
    FROM columns AS self
    LEFT JOIN ranked ON ranked.id = self.id
    WHERE self.id = col.id
      AND col.status_role IS NULL
  $sql$, partition_sql);
END $column_status_role_backfill$;

ALTER TABLE columns ALTER COLUMN status_role SET NOT NULL;

-- Safety net for inserts that omit status_role (raw SQL, agent boards, older
-- code during a rolling deploy). Picks the first of backlog, todo not yet held
-- by a non-done column on the same workspace board, else in_progress; done
-- columns get the in_progress fallback. A project's own columns are judged among
-- themselves (#472). The board is compared through jsonb so this also works
-- before agent-schema.sql adds `board_id`. Concurrent inserts on one board may
-- pick the same role; roles are not unique, so that is fine.
CREATE OR REPLACE FUNCTION columns_status_role_default() RETURNS trigger
LANGUAGE plpgsql AS $fn$
DECLARE
  new_board TEXT := to_jsonb(NEW) ->> 'board_id';
  candidate TEXT;
BEGIN
  IF NEW.status_role IS NOT NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.is_done THEN
    NEW.status_role := 'in_progress';
    RETURN NEW;
  END IF;
  FOREACH candidate IN ARRAY ARRAY['backlog', 'todo'] LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM columns AS sibling
      WHERE sibling.workspace_id = NEW.workspace_id
        AND sibling.retired_at IS NULL
        AND sibling.project_id IS NOT DISTINCT FROM NEW.project_id
        AND NOT sibling.is_done
        AND sibling.status_role = candidate
        AND (to_jsonb(sibling) ->> 'board_id') IS NOT DISTINCT FROM new_board
    ) THEN
      NEW.status_role := candidate;
      RETURN NEW;
    END IF;
  END LOOP;
  NEW.status_role := 'in_progress';
  RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS columns_status_role_default ON columns;
CREATE TRIGGER columns_status_role_default
  BEFORE INSERT ON columns
  FOR EACH ROW EXECUTE FUNCTION columns_status_role_default();

DO $board_tracker_key_backfill$
DECLARE
  ws RECORD;
  card_row RECORD;
  allocated_key INTEGER;
BEGIN
  FOR ws IN SELECT id FROM workspaces ORDER BY id LOOP
    -- Serialize allocation and bring the counter past every existing key.
    PERFORM 1 FROM workspaces WHERE id = ws.id FOR UPDATE;
    UPDATE workspaces AS workspace
    SET tracker_key_counter = GREATEST(
      workspace.tracker_key_counter,
      COALESCE((
        SELECT MAX(card.key_number)
        FROM cards AS card
        WHERE card.workspace_id = workspace.id
      ), 0)
    )
    WHERE workspace.id = ws.id
      AND EXISTS (
        SELECT 1
        FROM cards AS pending_card
        WHERE pending_card.workspace_id = workspace.id
          AND pending_card.deleted_at IS NULL
          AND pending_card.key_number IS NULL
      );

    FOR card_row IN
      SELECT id
      FROM cards
      WHERE workspace_id = ws.id
        AND deleted_at IS NULL
        AND key_number IS NULL
      ORDER BY id
      FOR UPDATE
    LOOP
      UPDATE workspaces
      SET tracker_key_counter = tracker_key_counter + 1
      WHERE id = ws.id
      RETURNING tracker_key_counter INTO allocated_key;

      UPDATE cards
      SET key_number = allocated_key
      WHERE id = card_row.id
        AND deleted_at IS NULL
        AND key_number IS NULL;
    END LOOP;
  END LOOP;
END $board_tracker_key_backfill$;

-- Finalize the card identity migration only after all legacy rows have been
-- assigned a status. The guard keeps repeated migrations idempotent.
DO $board_tracker_status_not_null$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'cards'
      AND column_name = 'status_id'
      AND is_nullable = 'YES'
  ) AND NOT EXISTS (
    SELECT 1
    FROM cards
    WHERE status_id IS NULL
  ) THEN
    ALTER TABLE cards ALTER COLUMN status_id SET NOT NULL;
  END IF;
END $board_tracker_status_not_null$;

-- tracker: category backfill
UPDATE tracker_vocabularies
SET category = 'backlog'
WHERE kind = 'status'
  AND lower(name) = lower('Backlog')
  AND category IS NULL;

-- Todo backlog
UPDATE tracker_vocabularies
SET category = 'backlog'
WHERE kind = 'status'
  AND lower(name) = lower('Todo')
  AND category IS NULL;

-- In Progress started
UPDATE tracker_vocabularies
SET category = 'started'
WHERE kind = 'status'
  AND lower(name) = lower('In Progress')
  AND category IS NULL;

-- Done completed
UPDATE tracker_vocabularies
SET category = 'completed'
WHERE kind = 'status'
  AND lower(name) = lower('Done')
  AND category IS NULL;

-- Canceled canceled
UPDATE tracker_vocabularies
SET category = 'canceled'
WHERE kind = 'status'
  AND lower(name) = lower('Canceled')
  AND category IS NULL;

UPDATE tracker_vocabularies
SET category = 'backlog'
WHERE category IS NULL
  AND kind = 'status';

-- Commit Focus: personal focus sessions
CREATE TABLE IF NOT EXISTS focus_sessions (
  id                  SERIAL PRIMARY KEY,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id        INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  task_source         TEXT NOT NULL CHECK (task_source IN ('board','tracker')),
  task_id             INTEGER NOT NULL,
  task_key            TEXT,
  return_path         TEXT NOT NULL,
  state               TEXT NOT NULL CHECK (state IN ('ready','running','paused','finished')),
  accumulated_seconds INTEGER NOT NULL DEFAULT 0 CHECK (accumulated_seconds >= 0),
  running_since       TIMESTAMPTZ,
  version             INTEGER NOT NULL DEFAULT 1,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at         TIMESTAMPTZ,
  CHECK ((state = 'running' AND running_since IS NOT NULL) OR (state <> 'running' AND running_since IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_focus_sessions_active_unique
  ON focus_sessions (user_id, workspace_id)
  WHERE state <> 'finished';

CREATE INDEX IF NOT EXISTS idx_focus_sessions_history
  ON focus_sessions (user_id, workspace_id, finished_at);

-- Personal navigation preferences; targets are checked against live access on reads/writes.
CREATE TABLE IF NOT EXISTS user_stars (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('board', 'project', 'task')),
  target_id INTEGER NOT NULL CHECK (target_id > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, target_id)
);

-- Card comments (#237 item 1). Conversation on a board card; each new comment
-- also writes a `comment_added` card_events row through recordActivity().
CREATE TABLE IF NOT EXISTS card_comments (
  id           SERIAL PRIMARY KEY,
  card_id      INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  author_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  body         TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_card_comments_card_created
  ON card_comments (card_id, created_at, id);

-- #237: images on a comment are card attachments; the comment keeps their ids
-- in the order chosen. Ids whose attachment was deleted are dropped on read.
ALTER TABLE card_comments
  ADD COLUMN IF NOT EXISTS attachment_ids INTEGER[] NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS card_checklist_items (
  id SERIAL PRIMARY KEY,
  card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 500),
  done BOOLEAN NOT NULL DEFAULT false,
  position DOUBLE PRECISION NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_card_checklist_items_card_position ON card_checklist_items (card_id, position, id);

-- #237: project milestones shown on the tracker timeline.
CREATE TABLE IF NOT EXISTS tracker_milestones (
  id           SERIAL PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id   INTEGER NOT NULL REFERENCES tracker_projects(id) ON DELETE CASCADE,
  name         TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  start_date   DATE NOT NULL,
  end_date     DATE NOT NULL,
  created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT tracker_milestones_span CHECK (end_date >= start_date)
);
-- Installs that already have the single `date` column keep that table.
ALTER TABLE tracker_milestones ADD COLUMN IF NOT EXISTS end_date DATE;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'tracker_milestones'
      AND column_name = 'date'
  ) THEN
    ALTER TABLE tracker_milestones RENAME COLUMN date TO start_date;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tracker_milestones_span'
  ) THEN
    ALTER TABLE tracker_milestones
      ADD CONSTRAINT tracker_milestones_span CHECK (end_date >= start_date);
  END IF;
END $$;
UPDATE tracker_milestones SET end_date = start_date WHERE end_date IS NULL;
ALTER TABLE tracker_milestones ALTER COLUMN end_date SET NOT NULL;
DROP INDEX IF EXISTS idx_tracker_milestones_project_date;
CREATE INDEX IF NOT EXISTS idx_tracker_milestones_project_span
  ON tracker_milestones (project_id, start_date, end_date, id);

-- #408: a milestone converts into one phase. The link keeps the conversion
-- idempotent even if the phase is renamed or deleted afterwards.
ALTER TABLE tracker_phases ADD COLUMN IF NOT EXISTS source_milestone_id INTEGER
  REFERENCES tracker_milestones(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_tracker_phases_source_milestone
  ON tracker_phases (source_milestone_id);

-- #408: when a phase was actually completed, kept apart from its planned dates.
-- The reason is set when it was completed with open tasks.
ALTER TABLE tracker_phases ADD COLUMN IF NOT EXISTS completed_on DATE;
ALTER TABLE tracker_phases ADD COLUMN IF NOT EXISTS completion_reason TEXT;

-- #406: finish-to-start links between tasks of one project. The API keeps
-- them acyclic and inside the project.
CREATE TABLE IF NOT EXISTS tracker_dependencies (
  predecessor_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  successor_id   INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  project_id     INTEGER NOT NULL REFERENCES tracker_projects(id) ON DELETE CASCADE,
  created_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (predecessor_id, successor_id),
  CONSTRAINT tracker_dependencies_not_self CHECK (predecessor_id <> successor_id)
);
CREATE INDEX IF NOT EXISTS idx_tracker_dependencies_successor
  ON tracker_dependencies (successor_id);
CREATE INDEX IF NOT EXISTS idx_tracker_dependencies_project
  ON tracker_dependencies (project_id);

-- Sprints of a project (#409): planned until started, running until ended.
-- A deleted sprint keeps its row, so its number is never used again.
CREATE TABLE IF NOT EXISTS tracker_sprints (
  id          SERIAL PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES tracker_projects(id) ON DELETE CASCADE,
  number      INTEGER NOT NULL,
  name        TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  goal        TEXT NOT NULL DEFAULT '' CHECK (char_length(goal) <= 1000),
  start_date  DATE,
  end_date    DATE,
  started_at  TIMESTAMPTZ,
  ended_at    TIMESTAMPTZ,
  version     INTEGER NOT NULL DEFAULT 1,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  deleted_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT tracker_sprints_number UNIQUE (project_id, number),
  CONSTRAINT tracker_sprints_span CHECK (end_date >= start_date),
  CONSTRAINT tracker_sprints_lifecycle CHECK (
    (ended_at IS NULL OR started_at IS NOT NULL)
    AND (started_at IS NULL
         OR (start_date IS NOT NULL AND end_date IS NOT NULL
             AND deleted_at IS NULL))
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tracker_sprints_running
  ON tracker_sprints (project_id)
  WHERE started_at IS NOT NULL AND ended_at IS NULL;

-- GitHub issue sync (#269): one repository per workspace, issue -> card links,
-- and processed webhook deliveries (dedup for GitHub redelivery).
CREATE TABLE IF NOT EXISTS github_repo_connections (
  id             SERIAL PRIMARY KEY,
  workspace_id   INTEGER NOT NULL UNIQUE REFERENCES workspaces(id) ON DELETE CASCADE,
  repo_id        BIGINT NOT NULL,
  repo_full_name TEXT NOT NULL,
  connected_by   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_github_repo_connections_repo
  ON github_repo_connections (repo_id);

CREATE TABLE IF NOT EXISTS github_issue_cards (
  connection_id INTEGER NOT NULL REFERENCES github_repo_connections(id) ON DELETE CASCADE,
  issue_number  INTEGER NOT NULL,
  card_id       INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  PRIMARY KEY (connection_id, issue_number)
);
CREATE INDEX IF NOT EXISTS idx_github_issue_cards_card ON github_issue_cards (card_id);

CREATE TABLE IF NOT EXISTS github_webhook_deliveries (
  delivery_id TEXT PRIMARY KEY,
  event       TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Work items single table: tracker items are column-less `cards` rows
-- (column_id IS NULL) sharing one key sequence with board cards. Moved from
-- the retired work-item-merge.sql; every statement is idempotent.
ALTER TABLE cards ALTER COLUMN column_id DROP NOT NULL;

-- Work-item fields. NULL means "use the computed value".
ALTER TABLE cards ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS end_date DATE;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS plan_position DOUBLE PRECISION;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

-- Epics (#475): an Epic is a `cards` row that groups Tasks of one project
-- through their epic_id. It never has a column or a phase.
ALTER TABLE cards ADD COLUMN IF NOT EXISTS item_type TEXT NOT NULL DEFAULT 'task';
ALTER TABLE cards ADD COLUMN IF NOT EXISTS epic_id INTEGER REFERENCES cards(id);
CREATE INDEX IF NOT EXISTS idx_cards_epic ON cards (epic_id)
  WHERE epic_id IS NOT NULL;
-- Subtasks (#476): a `cards` row under exactly one Task. Its project and Epic
-- are read from that Task, so they are never stored twice.
ALTER TABLE cards ADD COLUMN IF NOT EXISTS parent_id INTEGER
  REFERENCES cards(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_cards_parent ON cards (parent_id)
  WHERE parent_id IS NOT NULL;
DO $cards_epic_checks$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'cards'::regclass AND conname = 'cards_item_type_check'
      AND pg_get_constraintdef(oid) NOT LIKE '%subtask%'
  ) THEN
    ALTER TABLE cards DROP CONSTRAINT cards_item_type_check;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'cards'::regclass AND conname = 'cards_item_type_check'
  ) THEN
    ALTER TABLE cards
      ADD CONSTRAINT cards_item_type_check CHECK (item_type IN ('task', 'epic', 'subtask'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'cards'::regclass AND conname = 'cards_epic_shape'
  ) THEN
    ALTER TABLE cards ADD CONSTRAINT cards_epic_shape CHECK (
      item_type <> 'epic'
      OR (project_id IS NOT NULL AND column_id IS NULL
          AND phase_id IS NULL AND epic_id IS NULL)
    );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'cards'::regclass AND conname = 'cards_epic_link_shape'
  ) THEN
    ALTER TABLE cards ADD CONSTRAINT cards_epic_link_shape
      CHECK (epic_id IS NULL OR project_id IS NOT NULL);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'cards'::regclass AND conname = 'cards_subtask_shape'
  ) THEN
    ALTER TABLE cards ADD CONSTRAINT cards_subtask_shape CHECK (
      (item_type = 'subtask') = (parent_id IS NOT NULL)
      AND (item_type <> 'subtask'
           OR (project_id IS NULL AND phase_id IS NULL AND epic_id IS NULL))
    );
  END IF;
END $cards_epic_checks$;

-- Epic schedule (#633): start and target date reuse start_date and end_date.
-- Completion date and reason exist only on Epics.
ALTER TABLE cards ADD COLUMN IF NOT EXISTS completed_on DATE;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS completion_reason TEXT;
-- Manual order of a project's Epics (#633); NULL until the backfill places it.
ALTER TABLE cards ADD COLUMN IF NOT EXISTS epic_position DOUBLE PRECISION;
DO $cards_epic_schedule$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'cards'::regclass AND conname = 'cards_epic_completion_shape'
  ) THEN
    ALTER TABLE cards ADD CONSTRAINT cards_epic_completion_shape CHECK (
      (item_type = 'epic' OR (completed_on IS NULL AND completion_reason IS NULL))
      AND (completed_on IS NOT NULL OR completion_reason IS NULL)
    );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'cards'::regclass AND conname = 'cards_epic_position_shape'
  ) THEN
    -- A conversion clears it when an Epic becomes another type.
    ALTER TABLE cards ADD CONSTRAINT cards_epic_position_shape CHECK (
      item_type = 'epic' OR epic_position IS NULL
    );
  END IF;
  -- Tasks may carry inverted dates and convert to Epics, so the API alone
  -- keeps an Epic's start before its target.
  ALTER TABLE cards DROP CONSTRAINT IF EXISTS cards_epic_date_order;
END $cards_epic_schedule$;

-- Sprints (#409): a Task's current sprint, and its order on Planning in that
-- sprint or, without one, in "No sprint". Subtasks read both from their Task.
ALTER TABLE cards ADD COLUMN IF NOT EXISTS sprint_id INTEGER
  REFERENCES tracker_sprints(id) ON DELETE SET NULL;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS sprint_position DOUBLE PRECISION;
CREATE INDEX IF NOT EXISTS idx_cards_sprint ON cards (sprint_id)
  WHERE sprint_id IS NOT NULL;
DO $cards_sprint_checks$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'cards'::regclass AND conname = 'cards_sprint_shape'
  ) THEN
    ALTER TABLE cards ADD CONSTRAINT cards_sprint_shape CHECK (
      (sprint_id IS NULL OR sprint_position IS NOT NULL)
      AND (sprint_position IS NULL
           OR (item_type = 'task' AND project_id IS NOT NULL
               AND deleted_at IS NULL))
    );
  END IF;
END $cards_sprint_checks$;

-- A Task leaves its sprint with its project, also when it is deleted or moves
-- to an agent board. As a trigger this holds for every path that writes cards.
CREATE OR REPLACE FUNCTION cards_leave_sprint() RETURNS trigger
LANGUAGE plpgsql AS $cards_leave_sprint$
BEGIN
  IF NEW.deleted_at IS NOT NULL
     OR NEW.project_id IS DISTINCT FROM OLD.project_id
     OR (NEW.column_id IS DISTINCT FROM OLD.column_id AND EXISTS (
       SELECT 1 FROM columns AS col
       WHERE col.id = NEW.column_id AND col.board_id IS NOT NULL
     )) THEN
    NEW.sprint_id := NULL;
    NEW.sprint_position := NULL;
  END IF;
  RETURN NEW;
END $cards_leave_sprint$;
DROP TRIGGER IF EXISTS cards_leave_sprint ON cards;
CREATE TRIGGER cards_leave_sprint
  BEFORE UPDATE OF project_id, deleted_at, column_id ON cards
  FOR EACH ROW WHEN (OLD.sprint_position IS NOT NULL)
  EXECUTE FUNCTION cards_leave_sprint();

-- What happened to the Tasks of a running sprint (#409). Rows are only ever
-- added, and id gives their order. They keep the title and the two parts of the
-- key, so no later change of a card or workspace can change a sprint's history.
--   in_scope   there when the sprint started
--   added, removed, completed, reopened, canceled   while it ran
--   moved_on   open when it ended, with where it went (NULL: no sprint)
--   closed     completed or canceled when it ended, with its last title
--   estimated  its estimate changed while the sprint ran (#410)
CREATE TABLE IF NOT EXISTS tracker_sprint_events (
  id               SERIAL PRIMARY KEY,
  sprint_id        INTEGER NOT NULL REFERENCES tracker_sprints(id) ON DELETE CASCADE,
  -- No foreign key: the card may be deleted for good.
  card_id          INTEGER NOT NULL,
  key_number       INTEGER,
  workspace_name   TEXT NOT NULL,
  title            TEXT NOT NULL,
  kind             TEXT NOT NULL CHECK (kind IN (
    'in_scope', 'added', 'removed', 'completed', 'reopened', 'canceled',
    'moved_on', 'closed')),
  destination_name TEXT,
  actor_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  -- When managers were told of an added or removed Task; the only later change.
  noticed_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_tracker_sprint_events_sprint
  ON tracker_sprint_events (sprint_id, id);
CREATE INDEX IF NOT EXISTS idx_tracker_sprint_events_unnoticed
  ON tracker_sprint_events (sprint_id, actor_id)
  WHERE noticed_at IS NULL AND kind IN ('added', 'removed')
    AND actor_id IS NOT NULL;

-- Notifications about a sprint open its project's Planning.
ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS sprint_id INTEGER
    REFERENCES tracker_sprints(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS project_id INTEGER
    REFERENCES tracker_projects(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_notifications_sprint
  ON notifications (sprint_id, user_id) WHERE sprint_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_sprint_reminder_daily
  ON notifications (user_id, sprint_id, ((created_at AT TIME ZONE 'UTC')::date))
  WHERE type = 'sprint_reminder';

-- Writes the log above for every path that changes a Task of a running sprint.
-- Ending a sprint sets ended_at before it moves the Tasks, so that writes none.
CREATE OR REPLACE FUNCTION cards_log_sprint() RETURNS trigger
LANGUAGE plpgsql AS $cards_log_sprint$
DECLARE
  old_sprint INTEGER := CASE WHEN TG_OP <> 'INSERT' THEN OLD.sprint_id END;
  new_sprint INTEGER := CASE WHEN TG_OP <> 'DELETE' THEN NEW.sprint_id END;
  -- Empty, not NULL, after an earlier transaction of the connection set it.
  actor INTEGER := NULLIF(current_setting('camel.actor_id', true), '')::integer;
  old_category TEXT;
  new_category TEXT;
  status_kind TEXT;
BEGIN
  IF old_sprint IS DISTINCT FROM new_sprint THEN
    -- A row that is gone, as while its workspace is deleted, writes nothing.
    IF old_sprint IS NOT NULL THEN
      INSERT INTO tracker_sprint_events
        (sprint_id, card_id, key_number, workspace_name, title, kind, actor_id)
      SELECT s.id, OLD.id, OLD.key_number, w.name, OLD.title, 'removed', actor
      FROM tracker_sprints AS s
      JOIN workspaces AS w ON w.id = OLD.workspace_id
      WHERE s.id = old_sprint
        AND s.started_at IS NOT NULL AND s.ended_at IS NULL;
    END IF;
    IF new_sprint IS NOT NULL THEN
      INSERT INTO tracker_sprint_events
        (sprint_id, card_id, key_number, workspace_name, title, kind, actor_id)
      SELECT s.id, NEW.id, NEW.key_number, w.name, NEW.title, 'added', actor
      FROM tracker_sprints AS s
      JOIN workspaces AS w ON w.id = NEW.workspace_id
      WHERE s.id = new_sprint
        AND s.started_at IS NOT NULL AND s.ended_at IS NULL;
    END IF;
  ELSIF TG_OP = 'UPDATE' AND NEW.status_id IS DISTINCT FROM OLD.status_id THEN
    SELECT category INTO old_category
    FROM tracker_vocabularies WHERE id = OLD.status_id;
    SELECT category INTO new_category
    FROM tracker_vocabularies WHERE id = NEW.status_id;
    status_kind := CASE
      WHEN new_category IS NOT DISTINCT FROM old_category THEN NULL
      WHEN new_category IN ('completed', 'canceled') THEN new_category
      WHEN old_category IN ('completed', 'canceled') THEN 'reopened'
    END;
    IF status_kind IS NOT NULL THEN
      INSERT INTO tracker_sprint_events
        (sprint_id, card_id, key_number, workspace_name, title, kind, actor_id)
      SELECT s.id, NEW.id, NEW.key_number, w.name, NEW.title, status_kind, actor
      FROM tracker_sprints AS s
      JOIN workspaces AS w ON w.id = NEW.workspace_id
      WHERE s.id = new_sprint
        AND s.started_at IS NOT NULL AND s.ended_at IS NULL;
    END IF;
  END IF;
  RETURN NULL;
END $cards_log_sprint$;
DROP TRIGGER IF EXISTS cards_log_sprint_insert ON cards;
CREATE TRIGGER cards_log_sprint_insert
  AFTER INSERT ON cards
  FOR EACH ROW WHEN (NEW.sprint_id IS NOT NULL)
  EXECUTE FUNCTION cards_log_sprint();
-- cards_leave_sprint clears sprint_id when these other columns change.
DROP TRIGGER IF EXISTS cards_log_sprint_update ON cards;
CREATE TRIGGER cards_log_sprint_update
  AFTER UPDATE OF sprint_id, status_id, project_id, deleted_at, column_id ON cards
  FOR EACH ROW WHEN (OLD.sprint_id IS NOT NULL OR NEW.sprint_id IS NOT NULL)
  EXECUTE FUNCTION cards_log_sprint();
DROP TRIGGER IF EXISTS cards_log_sprint_delete ON cards;
CREATE TRIGGER cards_log_sprint_delete
  AFTER DELETE ON cards
  FOR EACH ROW WHEN (OLD.sprint_id IS NOT NULL)
  EXECUTE FUNCTION cards_log_sprint();

-- A card's type and parent change only in a conversion (#556), which lists the
-- cards it writes in `camel.convert_cards` for its transaction. Every other
-- write is refused. This guards against stray writes, not against the database
-- role, which the app and the migration share. Agent-board cards stay fixed.
CREATE OR REPLACE FUNCTION card_may_convert(
  card INTEGER, old_column INTEGER, new_column INTEGER
) RETURNS boolean LANGUAGE plpgsql STABLE AS $card_may_convert$
BEGIN
  RETURN COALESCE(card = ANY(string_to_array(
      NULLIF(current_setting('camel.convert_cards', true), ''), ',')::int[]), false)
    AND NOT EXISTS (
      SELECT 1 FROM columns AS col
      WHERE col.id IN (old_column, new_column) AND col.board_id IS NOT NULL
    );
END $card_may_convert$;

-- The rules that need the other row. A composite foreign key would need a
-- unique index on project_id, which turns every project change into a key
-- update and blocks concurrent comment and event inserts on that card.
CREATE OR REPLACE FUNCTION cards_check_epic() RETURNS trigger
LANGUAGE plpgsql AS $cards_check_epic$
DECLARE
  check_link BOOLEAN;
  check_open BOOLEAN;
  new_category TEXT;
  epic RECORD;
BEGIN
  IF TG_OP = 'INSERT' THEN
    check_link := true;
    check_open := true;
  ELSE
    IF NEW.item_type <> OLD.item_type
       AND NOT card_may_convert(OLD.id, OLD.column_id, NEW.column_id) THEN
      RAISE EXCEPTION 'card % cannot change its type', OLD.id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'cards_item_type_fixed';
    END IF;
    -- A project change is checked at commit, by cards_check_epic_move.
    IF OLD.item_type = 'epic' AND NEW.workspace_id <> OLD.workspace_id THEN
      RAISE EXCEPTION 'epic % cannot leave its workspace', OLD.id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'cards_epic_project_fixed';
    END IF;
    check_link := NEW.item_type <> OLD.item_type
      OR NEW.epic_id IS DISTINCT FROM OLD.epic_id
      OR NEW.project_id IS DISTINCT FROM OLD.project_id
      OR NEW.workspace_id <> OLD.workspace_id;
    -- A Task that was already open may stay open in a Done epic (#633), so a
    -- change of status counts only when it leaves a finished one. A Task
    -- restored from the trash returns to the Epic it was in, so it counts
    -- no more.
    check_open := check_link
      OR (NEW.status_id IS DISTINCT FROM OLD.status_id AND COALESCE((
            SELECT st.category IN ('completed', 'canceled')
            FROM tracker_vocabularies AS st WHERE st.id = OLD.status_id), false));
  END IF;
  -- Finished work may stay in, join or leave a Done epic. A canceled Task that
  -- joins still brings its open Subtasks; its row lock keeps others out.
  SELECT st.category INTO new_category
  FROM tracker_vocabularies AS st WHERE st.id = NEW.status_id;
  check_open := NEW.deleted_at IS NULL AND (
    (check_open AND COALESCE(new_category NOT IN ('completed', 'canceled'), true))
    OR (check_link AND new_category = 'canceled' AND EXISTS (
      SELECT 1 FROM cards AS sub
      WHERE sub.parent_id = NEW.id AND sub.deleted_at IS NULL AND NOT EXISTS (
        SELECT 1 FROM tracker_vocabularies AS st
        WHERE st.id = sub.status_id AND st.category IN ('completed', 'canceled')
      )
    ))
  );
  IF NEW.epic_id IS NULL OR NOT (check_link OR check_open) THEN
    RETURN NEW;
  END IF;

  -- The share lock keeps the epic live and its status fixed until this
  -- transaction ends. Read the row alone: after a wait, a join or a filter on
  -- the status would test the old one.
  SELECT e.item_type, e.deleted_at, e.workspace_id, e.project_id, e.status_id
  INTO epic FROM cards AS e WHERE e.id = NEW.epic_id FOR SHARE;
  IF check_link AND (
    epic.item_type IS DISTINCT FROM 'epic'
    OR epic.deleted_at IS NOT NULL
    OR epic.workspace_id <> NEW.workspace_id
    OR epic.project_id IS DISTINCT FROM NEW.project_id
  ) THEN
    RAISE EXCEPTION 'epic % is not a live epic of the card''s project', NEW.epic_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'cards_epic_link';
  END IF;
  IF check_open AND EXISTS (
    SELECT 1 FROM tracker_vocabularies AS st
    WHERE st.id = epic.status_id AND st.slot = 'done'
  ) THEN
    RAISE EXCEPTION 'epic % is done and cannot hold an open card', NEW.epic_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'cards_done_epic';
  END IF;
  RETURN NEW;
END $cards_check_epic$;
DROP TRIGGER IF EXISTS cards_check_epic ON cards;
CREATE TRIGGER cards_check_epic
  BEFORE INSERT OR UPDATE OF
    item_type, epic_id, project_id, workspace_id, status_id, deleted_at
  ON cards FOR EACH ROW EXECUTE FUNCTION cards_check_epic();

-- An Epic moves to another project only together with its cards (#478). The
-- Epic is written first, so that each card then finds it in the new project;
-- this looks at what the whole transaction leaves behind.
CREATE OR REPLACE FUNCTION cards_check_epic_move() RETURNS trigger
LANGUAGE plpgsql AS $cards_check_epic_move$
BEGIN
  IF EXISTS (
    SELECT 1 FROM cards AS c
    JOIN cards AS e ON e.id = c.epic_id
    WHERE e.id = NEW.id AND c.project_id IS DISTINCT FROM e.project_id
  ) THEN
    RAISE EXCEPTION 'epic % cannot leave its project without its cards', NEW.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'cards_epic_project_fixed';
  END IF;
  RETURN NULL;
END $cards_check_epic_move$;
DROP TRIGGER IF EXISTS cards_check_epic_move ON cards;
CREATE CONSTRAINT TRIGGER cards_check_epic_move
  AFTER UPDATE OF project_id ON cards
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (
    OLD.item_type = 'epic' AND NEW.project_id IS DISTINCT FROM OLD.project_id
  )
  EXECUTE FUNCTION cards_check_epic_move();

-- A Subtask's parent is a live Task of its workspace, on the workspace Board
-- or without a column, and changes only in a conversion. With a parent that is always a
-- Task, and Tasks without a parent, no cycle or deeper level can exist.
CREATE OR REPLACE FUNCTION cards_check_subtask() RETURNS trigger
LANGUAGE plpgsql AS $cards_check_subtask$
DECLARE
  -- The row starts to count as live: it is inserted or undeleted.
  appears BOOLEAN := true;
  opens BOOLEAN;
  old_category TEXT;
  new_category TEXT;
  open_count INTEGER;
  parent RECORD;
  epic_status_id INTEGER;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.parent_id IS DISTINCT FROM OLD.parent_id
        AND NOT card_may_convert(OLD.id, OLD.column_id, NEW.column_id))
       OR (NEW.parent_id IS NOT NULL
           AND NEW.workspace_id <> OLD.workspace_id) THEN
      RAISE EXCEPTION 'card % cannot change its parent', OLD.id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'cards_parent_fixed';
    END IF;
    -- Nor does the Task leave its Subtasks: also not deleted ones, which can
    -- come back.
    IF NEW.item_type = 'task'
       AND (NEW.workspace_id <> OLD.workspace_id
            OR (NEW.column_id IS DISTINCT FROM OLD.column_id AND EXISTS (
              SELECT 1 FROM columns AS col
              WHERE col.id = NEW.column_id AND col.board_id IS NOT NULL
            )))
       AND EXISTS (SELECT 1 FROM cards AS sub WHERE sub.parent_id = NEW.id) THEN
      RAISE EXCEPTION 'task % cannot leave the board of its subtasks', NEW.id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'cards_parent_fixed';
    END IF;
    -- This row is locked by now, so a Subtask being added is seen here or
    -- finds its Task deleted.
    IF NEW.item_type = 'task' AND OLD.deleted_at IS NULL
       AND NEW.deleted_at IS NOT NULL AND EXISTS (
         SELECT 1 FROM cards AS sub
         WHERE sub.parent_id = NEW.id AND sub.deleted_at IS NULL
       ) THEN
      RAISE EXCEPTION 'task % has live subtasks', NEW.id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'cards_live_subtasks';
    END IF;
    -- A new parent takes the row as it would take a new Subtask.
    appears := OLD.deleted_at IS NOT NULL OR (NEW.parent_id IS NOT NULL
      AND NEW.parent_id IS DISTINCT FROM OLD.parent_id);
    IF NEW.deleted_at IS NOT NULL
       OR NOT (appears OR NEW.status_id IS DISTINCT FROM OLD.status_id) THEN
      RETURN NEW;
    END IF;
    IF NOT appears THEN
      SELECT st.category INTO old_category
      FROM tracker_vocabularies AS st WHERE st.id = OLD.status_id;
    END IF;
  END IF;
  SELECT st.category INTO new_category
  FROM tracker_vocabularies AS st WHERE st.id = NEW.status_id;

  -- Completing a Task. As above, a Subtask being opened is seen here or finds
  -- its Task completed.
  IF NEW.item_type = 'task' AND new_category = 'completed'
     AND old_category IS DISTINCT FROM 'completed' THEN
    SELECT count(*) INTO open_count FROM cards AS sub
    WHERE sub.parent_id = NEW.id AND sub.deleted_at IS NULL AND NOT EXISTS (
      SELECT 1 FROM tracker_vocabularies AS st
      WHERE st.id = sub.status_id AND st.category IN ('completed', 'canceled')
    );
    IF open_count > 0 THEN
      RAISE EXCEPTION 'task % has open subtasks', NEW.id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'cards_open_subtasks',
              DETAIL = open_count::text;
    END IF;
  END IF;

  -- A parent on another type of row is left to cards_subtask_shape.
  IF NEW.parent_id IS NULL OR NEW.item_type <> 'subtask' THEN
    RETURN NEW;
  END IF;
  opens := NEW.deleted_at IS NULL
    AND COALESCE(new_category NOT IN ('completed', 'canceled'), true)
    AND (appears OR COALESCE(old_category IN ('completed', 'canceled'), false));
  IF NOT (appears OR opens) THEN
    RETURN NEW;
  END IF;

  -- The share lock keeps the parent live, and open when it is, until this
  -- transaction ends. Read the row alone: a join would test the old status.
  SELECT p.item_type, p.deleted_at, p.workspace_id, p.column_id, p.status_id,
         p.epic_id
  INTO parent FROM cards AS p WHERE p.id = NEW.parent_id FOR SHARE;
  IF appears AND (
    parent.item_type IS DISTINCT FROM 'task'
    OR parent.deleted_at IS NOT NULL
    OR parent.workspace_id IS DISTINCT FROM NEW.workspace_id
    OR EXISTS (
      SELECT 1 FROM columns AS col
      WHERE col.id = parent.column_id AND col.board_id IS NOT NULL
    )
  ) THEN
    RAISE EXCEPTION 'card % is not a live task of this workspace', NEW.parent_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'cards_subtask_parent';
  END IF;
  IF opens AND EXISTS (
    SELECT 1 FROM tracker_vocabularies AS st
    WHERE st.id = parent.status_id AND st.category = 'completed'
  ) THEN
    RAISE EXCEPTION 'task % is done and cannot hold an open subtask', NEW.parent_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'cards_done_task';
  END IF;
  -- Only below a canceled Task: an open one may be in a Done Epic (#633).
  IF opens AND parent.epic_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM tracker_vocabularies AS st
    WHERE st.id = parent.status_id AND st.category = 'canceled'
  ) THEN
    SELECT e.status_id INTO epic_status_id
    FROM cards AS e WHERE e.id = parent.epic_id FOR SHARE;
    IF EXISTS (
      SELECT 1 FROM tracker_vocabularies AS st
      WHERE st.id = epic_status_id AND st.slot = 'done'
    ) THEN
      RAISE EXCEPTION 'epic % is done and cannot hold an open subtask', parent.epic_id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'cards_done_epic';
    END IF;
  END IF;
  RETURN NEW;
END $cards_check_subtask$;
DROP TRIGGER IF EXISTS cards_check_subtask ON cards;
CREATE TRIGGER cards_check_subtask
  BEFORE INSERT OR UPDATE OF
    item_type, parent_id, workspace_id, column_id, deleted_at, status_id
  ON cards FOR EACH ROW EXECUTE FUNCTION cards_check_subtask();

-- What may point at a card after its conversion (#556). At commit, because a
-- conversion writes the card and the cards around it one by one.
CREATE OR REPLACE FUNCTION cards_check_conversion() RETURNS trigger
LANGUAGE plpgsql AS $cards_check_conversion$
DECLARE
  card RECORD;
BEGIN
  SELECT c.item_type, c.parent_id INTO card FROM cards AS c WHERE c.id = NEW.id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF (card.item_type <> 'task' AND (
        EXISTS (SELECT 1 FROM cards AS sub WHERE sub.parent_id = NEW.id)
        OR EXISTS (SELECT 1 FROM tracker_dependencies AS d
                   WHERE d.predecessor_id = NEW.id OR d.successor_id = NEW.id)))
     OR (card.item_type <> 'epic'
         AND EXISTS (SELECT 1 FROM cards AS t WHERE t.epic_id = NEW.id))
     OR EXISTS (SELECT 1 FROM cards AS p
                WHERE p.id = card.parent_id AND p.item_type <> 'task') THEN
    RAISE EXCEPTION 'card % is still used as its old type', NEW.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'cards_convert_references';
  END IF;
  RETURN NULL;
END $cards_check_conversion$;
DROP TRIGGER IF EXISTS cards_check_conversion ON cards;
CREATE CONSTRAINT TRIGGER cards_check_conversion
  AFTER UPDATE OF item_type, parent_id ON cards
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (
    OLD.item_type IS DISTINCT FROM NEW.item_type
    OR OLD.parent_id IS DISTINCT FROM NEW.parent_id
  )
  EXECUTE FUNCTION cards_check_conversion();

-- Time estimates (#410). A row is what one assignee estimates for one Task or
-- Subtask; no row means unknown, which is not 0. It counts only while the
-- person is assigned, so a part returns with its person.
CREATE TABLE IF NOT EXISTS card_time_estimates (
  card_id  INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  minutes  INTEGER NOT NULL CHECK (minutes BETWEEN 0 AND 599999),
  PRIMARY KEY (card_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_card_time_estimates_user
  ON card_time_estimates (user_id);

-- Who was asked for a missing part (#410), once per item and person until it is
-- answered: when the part becomes known, in whatever way. Whether a request
-- still applies is decided when it is read. The draft is for its person alone.
CREATE TABLE IF NOT EXISTS card_estimate_requests (
  id             SERIAL PRIMARY KEY,
  card_id        INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requested_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  requested_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  due_date       DATE,
  draft_minutes  INTEGER CHECK (draft_minutes BETWEEN 0 AND 599999),
  -- The deadline day on which the person was reminded, or asked.
  reminded_on    DATE,
  answered_at    TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_card_estimate_requests_open
  ON card_estimate_requests (card_id, user_id) WHERE answered_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_card_estimate_requests_user
  ON card_estimate_requests (user_id) WHERE answered_at IS NULL;

-- What a Task counts: its assignees' parts or its Subtasks, never both.
ALTER TABLE cards ADD COLUMN IF NOT EXISTS time_source TEXT NOT NULL
  DEFAULT 'assignees';
DO $cards_time_source_check$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'cards'::regclass AND conname = 'cards_time_source_check'
  ) THEN
    ALTER TABLE cards ADD CONSTRAINT cards_time_source_check CHECK (
      time_source = 'assignees'
      OR (time_source = 'subtasks' AND item_type = 'task')
    );
  END IF;
END $cards_time_source_check$;

-- The sum of the known parts of an item's assignees, NULL when none is known,
-- and how many parts are unknown. Nobody assigned counts as one unknown.
CREATE OR REPLACE FUNCTION card_parts_estimate(
  item INTEGER, OUT minutes INTEGER, OUT missing INTEGER
) LANGUAGE sql STABLE AS $card_parts_estimate$
  SELECT sum(e.minutes)::int,
         CASE WHEN count(*) = 0 THEN 1
              ELSE (count(*) - count(e.minutes))::int END
  FROM card_assignees AS a
  LEFT JOIN card_time_estimates AS e
    ON e.card_id = a.card_id AND e.user_id = a.user_id
  WHERE a.card_id = item
$card_parts_estimate$;

-- What a Task's Subtasks add up to. Those that are deleted or canceled do not
-- count; one that lacks anything is one unknown, and so is having none.
CREATE OR REPLACE FUNCTION card_subtasks_estimate(
  item INTEGER, OUT minutes INTEGER, OUT missing INTEGER
) LANGUAGE sql STABLE AS $card_subtasks_estimate$
  SELECT sum(part.minutes)::int,
         CASE WHEN count(*) = 0 THEN 1
              ELSE (count(*) FILTER (WHERE part.missing > 0))::int END
  FROM cards AS sub
  LEFT JOIN tracker_vocabularies AS st ON st.id = sub.status_id
  CROSS JOIN LATERAL card_parts_estimate(sub.id) AS part
  WHERE sub.parent_id = item AND sub.deleted_at IS NULL
    AND st.category IS DISTINCT FROM 'canceled'
$card_subtasks_estimate$;

-- The estimate of a Task or Subtask, by its time source.
CREATE OR REPLACE FUNCTION card_estimate(
  item INTEGER, OUT minutes INTEGER, OUT missing INTEGER
) LANGUAGE plpgsql STABLE AS $card_estimate$
BEGIN
  IF EXISTS (
    SELECT 1 FROM cards AS c WHERE c.id = item AND c.time_source = 'subtasks'
  ) THEN
    SELECT total.minutes, total.missing
    INTO card_estimate.minutes, card_estimate.missing
    FROM card_subtasks_estimate(item) AS total;
  ELSE
    SELECT total.minutes, total.missing
    INTO card_estimate.minutes, card_estimate.missing
    FROM card_parts_estimate(item) AS total;
  END IF;
END $card_estimate$;

-- The estimates of a running sprint's Tasks, in its log (#410): in_scope and
-- added rows hold the estimate at that moment, estimated rows a new one. None
-- existed before, so an older row counts as not estimated.
ALTER TABLE tracker_sprint_events
  ADD COLUMN IF NOT EXISTS estimate_minutes INTEGER,
  ADD COLUMN IF NOT EXISTS estimate_missing INTEGER;
UPDATE tracker_sprint_events SET estimate_missing = 1
WHERE kind IN ('in_scope', 'added') AND estimate_missing IS NULL;
CREATE INDEX IF NOT EXISTS idx_tracker_sprint_events_card
  ON tracker_sprint_events (card_id, id);
DO $sprint_event_kinds$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'tracker_sprint_events'::regclass
      AND conname = 'tracker_sprint_events_kind_check'
      AND pg_get_constraintdef(oid) LIKE '%estimated%'
  ) THEN
    ALTER TABLE tracker_sprint_events
      DROP CONSTRAINT IF EXISTS tracker_sprint_events_kind_check;
    ALTER TABLE tracker_sprint_events
      ADD CONSTRAINT tracker_sprint_events_kind_check CHECK (kind IN (
        'in_scope', 'added', 'removed', 'completed', 'reopened', 'canceled',
        'moved_on', 'closed', 'estimated'));
  END IF;
END $sprint_event_kinds$;

-- Whether the project had estimates on at any time while the sprint ran.
ALTER TABLE tracker_sprints
  ADD COLUMN IF NOT EXISTS estimates_used BOOLEAN NOT NULL DEFAULT false;
UPDATE tracker_sprints AS s SET estimates_used = true
FROM tracker_projects AS p
WHERE p.id = s.project_id AND p.time_estimates_enabled
  AND s.started_at IS NOT NULL AND s.ended_at IS NULL AND NOT s.estimates_used;

-- The workspace's time zone as the sprint ended (#413), so that a later change
-- of the setting moves none of its burndown's days. Older sprints stay empty.
ALTER TABLE tracker_sprints ADD COLUMN IF NOT EXISTS time_zone TEXT;

-- Runs at commit, when all of the change is there. One lock per workspace, held
-- until the commit is done, orders changes that are saved at the same moment:
-- each later one reads what the earlier ones saved, in a statement of its own.
CREATE OR REPLACE FUNCTION log_sprint_estimate(task INTEGER) RETURNS void
LANGUAGE plpgsql AS $log_sprint_estimate$
DECLARE
  workspace INTEGER;
  estimate RECORD;
  running_sprint INTEGER;
  logged RECORD;
BEGIN
  SELECT c.workspace_id INTO workspace FROM cards AS c WHERE c.id = task;
  -- Gone for good, alone or with its workspace.
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(
    hashtextextended('sprint-estimates:' || workspace::text, 0));
  SELECT e.minutes, e.missing INTO estimate FROM card_estimate(task) AS e;
  UPDATE tracker_sprint_events
  SET estimate_minutes = estimate.minutes, estimate_missing = estimate.missing
  WHERE card_id = task AND kind IN ('in_scope', 'added')
    AND estimate_missing IS NULL;

  SELECT s.id INTO running_sprint
  FROM cards AS c JOIN tracker_sprints AS s ON s.id = c.sprint_id
  WHERE c.id = task AND s.started_at IS NOT NULL AND s.ended_at IS NULL;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT e.estimate_minutes AS minutes, e.estimate_missing AS missing
  INTO logged FROM tracker_sprint_events AS e
  WHERE e.card_id = task AND e.sprint_id = running_sprint
    AND e.estimate_missing IS NOT NULL
  ORDER BY e.id DESC LIMIT 1;
  IF logged.minutes IS NOT DISTINCT FROM estimate.minutes
     AND logged.missing IS NOT DISTINCT FROM estimate.missing THEN
    RETURN;
  END IF;
  INSERT INTO tracker_sprint_events
    (sprint_id, card_id, key_number, workspace_name, title, kind, actor_id,
     estimate_minutes, estimate_missing)
  SELECT running_sprint, c.id, c.key_number, w.name, c.title, 'estimated',
         NULLIF(current_setting('camel.actor_id', true), '')::integer,
         estimate.minutes, estimate.missing
  FROM cards AS c JOIN workspaces AS w ON w.id = c.workspace_id
  WHERE c.id = task;
END $log_sprint_estimate$;

-- A Subtask's change is one of its Task.
CREATE OR REPLACE FUNCTION log_item_estimate() RETURNS trigger
LANGUAGE plpgsql AS $log_item_estimate$
BEGIN
  PERFORM log_sprint_estimate(COALESCE(c.parent_id, c.id))
  FROM cards AS c
  WHERE c.id = CASE WHEN TG_OP = 'DELETE' THEN OLD.card_id ELSE NEW.card_id END;
  RETURN NULL;
END $log_item_estimate$;
CREATE OR REPLACE FUNCTION log_card_estimate() RETURNS trigger
LANGUAGE plpgsql AS $log_card_estimate$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM log_sprint_estimate(OLD.parent_id);
  ELSE
    PERFORM log_sprint_estimate(COALESCE(NEW.parent_id, NEW.id));
    -- A conversion also changes the total of the Task it left (#556).
    IF TG_OP = 'UPDATE' AND OLD.parent_id IS DISTINCT FROM NEW.parent_id THEN
      PERFORM log_sprint_estimate(OLD.parent_id);
    END IF;
  END IF;
  RETURN NULL;
END $log_card_estimate$;

DROP TRIGGER IF EXISTS card_time_estimates_log ON card_time_estimates;
CREATE CONSTRAINT TRIGGER card_time_estimates_log
  AFTER INSERT OR UPDATE OR DELETE ON card_time_estimates
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION log_item_estimate();
DROP TRIGGER IF EXISTS card_assignees_log_estimate ON card_assignees;
CREATE CONSTRAINT TRIGGER card_assignees_log_estimate
  AFTER INSERT OR DELETE ON card_assignees
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION log_item_estimate();
DROP TRIGGER IF EXISTS tracker_sprint_events_fill_estimate
  ON tracker_sprint_events;
CREATE CONSTRAINT TRIGGER tracker_sprint_events_fill_estimate
  AFTER INSERT ON tracker_sprint_events
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.kind IN ('in_scope', 'added'))
  EXECUTE FUNCTION log_item_estimate();
DROP TRIGGER IF EXISTS cards_log_estimate_insert ON cards;
CREATE CONSTRAINT TRIGGER cards_log_estimate_insert
  AFTER INSERT ON cards
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.parent_id IS NOT NULL)
  EXECUTE FUNCTION log_card_estimate();
DROP TRIGGER IF EXISTS cards_log_estimate_update ON cards;
CREATE CONSTRAINT TRIGGER cards_log_estimate_update
  AFTER UPDATE ON cards
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (
    NEW.time_source IS DISTINCT FROM OLD.time_source
    OR NEW.parent_id IS DISTINCT FROM OLD.parent_id
    OR (NEW.parent_id IS NOT NULL
        AND (NEW.status_id IS DISTINCT FROM OLD.status_id
             OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at)))
  EXECUTE FUNCTION log_card_estimate();
DROP TRIGGER IF EXISTS cards_log_estimate_delete ON cards;
CREATE CONSTRAINT TRIGGER cards_log_estimate_delete
  AFTER DELETE ON cards
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (OLD.parent_id IS NOT NULL)
  EXECUTE FUNCTION log_card_estimate();

-- Whoever a change is recorded for also made it in the sprint's log.
CREATE OR REPLACE FUNCTION card_events_name_actor() RETURNS trigger
LANGUAGE plpgsql AS $card_events_name_actor$
BEGIN
  PERFORM set_config('camel.actor_id', NEW.actor_id::text, true);
  RETURN NULL;
END $card_events_name_actor$;
DROP TRIGGER IF EXISTS card_events_name_actor ON card_events;
CREATE TRIGGER card_events_name_actor
  AFTER INSERT ON card_events
  FOR EACH ROW WHEN (NEW.actor_id IS NOT NULL)
  EXECUTE FUNCTION card_events_name_actor();

-- Past flow figures outlive a card (#555). A row is one period in which a card
-- did not count as a board Task (deleted, another type, off the board,
-- destroyed), with the timestamps it had when it left. `returned_at` stays NULL
-- while it still does not count.
CREATE TABLE IF NOT EXISTS card_flow_absences (
  id           SERIAL PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  -- No foreign key: the card may be deleted for good.
  card_id      INTEGER NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL,
  started_at   TIMESTAMPTZ,
  done_at      TIMESTAMPTZ,
  left_at      TIMESTAMPTZ NOT NULL,
  returned_at  TIMESTAMPTZ,
  -- A member reopened the Task later, so this completion no longer applies.
  reopened     BOOLEAN NOT NULL DEFAULT false
);
-- Keep the last known project after purge. Earlier periods remain unattributed.
ALTER TABLE card_flow_absences ADD COLUMN IF NOT EXISTS project_id INTEGER;
CREATE INDEX IF NOT EXISTS idx_card_flow_absences_workspace
  ON card_flow_absences (workspace_id);
CREATE INDEX IF NOT EXISTS idx_card_flow_absences_card
  ON card_flow_absences (card_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_card_flow_absences_open
  ON card_flow_absences (card_id) WHERE returned_at IS NULL;

CREATE OR REPLACE FUNCTION cards_record_flow_absence() RETURNS trigger
LANGUAGE plpgsql AS $cards_record_flow_absence$
DECLARE
  was_placed  BOOLEAN := OLD.item_type = 'task' AND OLD.column_id IS NOT NULL;
  was_live    BOOLEAN := was_placed AND OLD.deleted_at IS NULL;
  live        BOOLEAN := false;
  was_counted BOOLEAN;
  counted     BOOLEAN;
  gone_at     TIMESTAMPTZ := OLD.deleted_at;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    live := NEW.item_type = 'task' AND NEW.column_id IS NOT NULL
      AND NEW.deleted_at IS NULL;
    gone_at := COALESCE(OLD.deleted_at, NEW.deleted_at);
  END IF;
  -- Work of an archived project does not count (#564), also while that project
  -- is in Trash: archiving opened the period, and bringing it back closes it.
  was_counted := was_live AND NOT EXISTS (SELECT 1 FROM tracker_projects AS p
    WHERE p.id = OLD.project_id AND p.archived_at IS NOT NULL);
  counted := live AND NOT EXISTS (SELECT 1 FROM tracker_projects AS p
    WHERE p.id = NEW.project_id AND p.archived_at IS NOT NULL);

  -- It leaves, or a card deleted before this table existed changes or goes.
  -- Joined to the workspace, which may be going away with its cards.
  IF was_placed AND NOT counted THEN
    INSERT INTO card_flow_absences
      (workspace_id, project_id, card_id, created_at, started_at, done_at, left_at)
    SELECT w.id, OLD.project_id, OLD.id, OLD.created_at, OLD.started_at, OLD.done_at,
           COALESCE(gone_at, now())
    FROM workspaces AS w WHERE w.id = OLD.workspace_id
    ON CONFLICT (card_id) WHERE returned_at IS NULL DO NOTHING;
  END IF;

  IF counted AND NOT was_counted THEN
    UPDATE card_flow_absences SET returned_at = now()
    WHERE card_id = OLD.id AND returned_at IS NULL;
    -- Deleted before this table existed: the whole period is written now.
    IF NOT FOUND AND was_placed AND OLD.deleted_at IS NOT NULL THEN
      INSERT INTO card_flow_absences (workspace_id, project_id, card_id, created_at,
        started_at, done_at, left_at, returned_at)
      VALUES (OLD.workspace_id, OLD.project_id, OLD.id, OLD.created_at, OLD.started_at,
        OLD.done_at, OLD.deleted_at, now());
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- A Task for the first time: past weeks do not gain it. The period starts
    -- just before the card, to cover one that was created already done.
    IF OLD.item_type <> 'task' AND NEW.item_type = 'task' AND NOT EXISTS (
      SELECT 1 FROM card_flow_absences AS a WHERE a.card_id = OLD.id
    ) THEN
      INSERT INTO card_flow_absences
        (workspace_id, project_id, card_id, created_at, left_at, returned_at)
      VALUES (OLD.workspace_id, OLD.project_id, OLD.id, OLD.created_at,
        OLD.created_at - interval '1 second', now());
    END IF;

    IF was_live AND live AND OLD.done_at IS NOT NULL
       AND NEW.done_at IS NULL THEN
      UPDATE card_flow_absences SET reopened = true WHERE card_id = OLD.id;
    END IF;
  END IF;
  RETURN NULL;
END $cards_record_flow_absence$;
DROP TRIGGER IF EXISTS cards_record_flow_absence_update ON cards;
CREATE TRIGGER cards_record_flow_absence_update
  AFTER UPDATE OF item_type, column_id, deleted_at, done_at, project_id ON cards
  FOR EACH ROW WHEN (OLD.item_type = 'task' OR NEW.item_type = 'task')
  EXECUTE FUNCTION cards_record_flow_absence();
DROP TRIGGER IF EXISTS cards_record_flow_absence_delete ON cards;
CREATE TRIGGER cards_record_flow_absence_delete
  AFTER DELETE ON cards
  FOR EACH ROW WHEN (OLD.item_type = 'task')
  EXECUTE FUNCTION cards_record_flow_absence();

-- Trash (#557): what one transaction deleted is one group, which can be restored
-- together. The time of a deletion is not a safe key: two can share it. Rows
-- deleted before this have no group; `old_deleted_at` keeps their time through a
-- restore, to pair them with their activity entry.
ALTER TABLE cards ADD COLUMN IF NOT EXISTS delete_group UUID;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS old_deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_cards_deleted
  ON cards (workspace_id, deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_cards_old_deleted
  ON cards (workspace_id, old_deleted_at) WHERE old_deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_card_flow_absences_left
  ON card_flow_absences (workspace_id, left_at);

-- The sprint a deletion took a card out of, so a restore can say so.
ALTER TABLE cards ADD COLUMN IF NOT EXISTS left_sprint_id INTEGER;
-- Its order there, or in "No sprint", for a project restored whole (#564).
ALTER TABLE cards ADD COLUMN IF NOT EXISTS left_sprint_position DOUBLE PRECISION;

CREATE OR REPLACE FUNCTION cards_group_deletion() RETURNS trigger
LANGUAGE plpgsql AS $cards_group_deletion$
DECLARE
  -- One value for the transaction; '' once an earlier one has ended.
  made TEXT := NULLIF(current_setting('camel.delete_group', true), '');
BEGIN
  IF NEW.deleted_at IS NULL THEN
    IF OLD.delete_group IS NULL THEN
      NEW.old_deleted_at := OLD.deleted_at;
    END IF;
    NEW.delete_group := NULL;
    NEW.left_sprint_id := NULL;
    NEW.left_sprint_position := NULL;
  ELSIF OLD.deleted_at IS NULL THEN
    IF made IS NULL THEN
      made := gen_random_uuid()::text;
      PERFORM set_config('camel.delete_group', made, true);
    END IF;
    NEW.delete_group := made::uuid;
    -- Read from OLD: cards_leave_sprint empties NEW after this trigger.
    NEW.left_sprint_id := OLD.sprint_id;
    NEW.left_sprint_position := OLD.sprint_position;
  END IF;
  RETURN NEW;
END $cards_group_deletion$;
DROP TRIGGER IF EXISTS cards_group_deletion ON cards;
CREATE TRIGGER cards_group_deletion
  BEFORE UPDATE OF deleted_at ON cards
  FOR EACH ROW WHEN (OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
  EXECUTE FUNCTION cards_group_deletion();

-- Purge (#559): 30 days after its deletion a card loses its content for good.
-- The row stays without text, because figures, sprint results, activity and
-- key numbering refer to it. A purged card can never come back.
ALTER TABLE cards ADD COLUMN IF NOT EXISTS purged_at TIMESTAMPTZ;
DO $cards_purged_deleted$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'cards'::regclass AND conname = 'cards_purged_deleted'
  ) THEN
    ALTER TABLE cards ADD CONSTRAINT cards_purged_deleted
      CHECK (purged_at IS NULL OR deleted_at IS NOT NULL);
  END IF;
END $cards_purged_deleted$;
CREATE INDEX IF NOT EXISTS idx_cards_purge_due
  ON cards (deleted_at, id) WHERE deleted_at IS NOT NULL AND purged_at IS NULL;

-- The id of the attachment folder of this database, also kept in a file in that
-- folder. The purge removes files only while the two match, so that a wrong or
-- unmounted folder cannot pass for one whose files are gone.
CREATE TABLE IF NOT EXISTS attachment_store (
  only_one   BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (only_one),
  id         UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- #556: what a card was when its type changed, so that the entries written
-- before keep their source and history shape. `last_event_id` separates them:
-- ids order entries of one transaction, which share their time.
CREATE TABLE IF NOT EXISTS card_conversions (
  id            SERIAL PRIMARY KEY,
  card_id       INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  converted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_event_id INTEGER NOT NULL,
  was_placed    BOOLEAN NOT NULL,
  -- Without a column: entries up to here were already Board entries.
  board_until   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_card_conversions_card
  ON card_conversions (card_id, last_event_id, id);

CREATE OR REPLACE FUNCTION cards_record_conversion() RETURNS trigger
LANGUAGE plpgsql AS $cards_record_conversion$
BEGIN
  INSERT INTO card_conversions (card_id, last_event_id, was_placed, board_until)
  VALUES (
    OLD.id,
    COALESCE((SELECT max(id) FROM card_events WHERE card_id = OLD.id), 0),
    OLD.column_id IS NOT NULL,
    CASE WHEN OLD.column_id IS NULL THEN
      (SELECT max(left_at) FROM card_flow_absences WHERE card_id = OLD.id)
    END
  );
  RETURN NEW;
END $cards_record_conversion$;
-- BEFORE: the conversion's own flow absence is not there yet.
DROP TRIGGER IF EXISTS cards_record_conversion ON cards;
CREATE TRIGGER cards_record_conversion
  BEFORE UPDATE OF item_type ON cards
  FOR EACH ROW WHEN (OLD.item_type IS DISTINCT FROM NEW.item_type)
  EXECUTE FUNCTION cards_record_conversion();

-- Abort loudly (and roll the whole migration back) if duplicate keys exist,
-- instead of failing with a generic unique-index error.
DO $work_item_merge_dupe_check$
DECLARE
  dupe RECORD;
BEGIN
  SELECT workspace_id, key_number
  INTO dupe
  FROM cards
  WHERE key_number IS NOT NULL
  GROUP BY workspace_id, key_number
  HAVING count(*) > 1
  ORDER BY workspace_id, key_number
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'work-item-merge: duplicate card keys workspace=% key=%',
      dupe.workspace_id, dupe.key_number;
  END IF;
END $work_item_merge_dupe_check$;

-- Database-enforced identity: one key per workspace, soft-deleted rows
-- included. Rows with a NULL key_number are ignored by Postgres.
CREATE UNIQUE INDEX IF NOT EXISTS uq_cards_workspace_key
  ON cards (workspace_id, key_number);

-- Contract: drop the pre-merge tracker tables (merged into cards on
-- 2026-10-08) only when every legacy row was copied to a card in the same
-- workspace. Otherwise abort the whole migration and change nothing. No
-- CASCADE: an unexpected dependent must fail loudly. Fresh databases never
-- have these tables, so the block returns immediately.
-- Label and assignee junctions are not re-checked here: users may edit them
-- on the merged cards, and production parity (12/12 labels, 93/93 assignees)
-- was verified by hand on 2026-12-13 before this contract shipped.
DO $work_item_contract$
DECLARE
  has_marker BOOLEAN;
  has_rows BOOLEAN;
  has_events BOOLEAN := false;
  unmigrated BOOLEAN := false;
BEGIN
  IF to_regclass('tracker_items') IS NULL THEN
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = to_regclass('tracker_items')
      AND attname = 'migrated_to_id'
      AND NOT attisdropped
  ) INTO has_marker;
  EXECUTE 'SELECT EXISTS (SELECT 1 FROM tracker_items)' INTO has_rows;
  IF to_regclass('tracker_events') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM tracker_events)' INTO has_events;
  END IF;

  IF (has_rows OR has_events) AND NOT has_marker THEN
    -- Legacy rows exist but the merge never ran: nothing proves a copy.
    unmigrated := true;
  ELSIF has_rows OR has_events THEN
    -- Every item was copied to a card in the same workspace.
    EXECUTE $q$
      SELECT EXISTS (
        SELECT 1 FROM tracker_items AS ti
        WHERE ti.migrated_to_id IS NULL
           OR NOT EXISTS (
             SELECT 1 FROM cards AS c
             WHERE c.id = ti.migrated_to_id
               AND c.workspace_id = ti.workspace_id
           )
      )
    $q$ INTO unmigrated;
    -- Every legacy event (item and item-less) has its card_events copy, counted
    -- per identical event so duplicates need one copy each. Payloads must match
    -- exactly, except that the merge rewrote released[].itemId on deleted
    -- projects/phases: there everything outside `released` and the number of
    -- released entries must match. card_events is append-only, so later events
    -- only add copies and never make this check fail.
    IF NOT unmigrated AND has_events THEN
      EXECUTE $q$
        WITH legacy AS (
          SELECT e.workspace_id, e.event_type, e.actor_id, e.created_at,
                 ti.migrated_to_id AS card_id, e.payload
          FROM tracker_events AS e
          LEFT JOIN tracker_items AS ti ON ti.id = e.tracker_item_id
        ),
        copies AS (
          SELECT workspace_id, event_type, actor_id, created_at, card_id, payload
          FROM card_events
        ),
        keyed AS (
          SELECT 'legacy' AS side, workspace_id, event_type, actor_id,
                 created_at, card_id,
                 CASE
                   WHEN event_type IN ('tracker_project_deleted', 'tracker_phase_deleted')
                    AND jsonb_typeof(payload -> 'released') = 'array'
                   THEN jsonb_build_array(payload - 'released',
                                          jsonb_array_length(payload -> 'released'))
                   ELSE payload
                 END AS cmp_payload
          FROM legacy
          UNION ALL
          SELECT 'copy', workspace_id, event_type, actor_id, created_at, card_id,
                 CASE
                   WHEN event_type IN ('tracker_project_deleted', 'tracker_phase_deleted')
                    AND jsonb_typeof(payload -> 'released') = 'array'
                   THEN jsonb_build_array(payload - 'released',
                                          jsonb_array_length(payload -> 'released'))
                   ELSE payload
                 END
          FROM copies
        )
        SELECT EXISTS (
          SELECT 1
          FROM keyed
          GROUP BY workspace_id, event_type, actor_id, created_at, card_id, cmp_payload
          HAVING count(*) FILTER (WHERE side = 'legacy')
               > count(*) FILTER (WHERE side = 'copy')
        )
      $q$ INTO unmigrated;
    END IF;
  END IF;

  IF unmigrated THEN
    RAISE EXCEPTION 'work-item-contract: unmigrated tracker rows; restore the pre-merge backup or run the 2026-10 merge before upgrading';
  END IF;

  DROP TABLE IF EXISTS
    tracker_item_labels,
    tracker_item_assignees,
    tracker_events,
    tracker_items;
  DROP FUNCTION IF EXISTS work_item_merge_block_tracker_insert();
END $work_item_contract$;
CREATE TABLE IF NOT EXISTS ai_setups (
 id SERIAL PRIMARY KEY,
 workspace_id INTEGER NOT NULL,
 user_id INTEGER NOT NULL,
 name TEXT NOT NULL,
 days INTEGER NOT NULL CHECK (days BETWEEN 1 AND 90),
 scopes TEXT[] NOT NULL,
 digest TEXT NOT NULL UNIQUE,
 device_digest TEXT,
 match_code TEXT,
 approved BOOLEAN NOT NULL DEFAULT false,
 redeemed BOOLEAN NOT NULL DEFAULT false,
 expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '5 minutes',
 FOREIGN KEY(workspace_id,user_id) REFERENCES workspace_members(workspace_id,user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ai_setups_member ON ai_setups(workspace_id,user_id);
CREATE UNIQUE INDEX IF NOT EXISTS ai_setups_device ON ai_setups(device_digest) WHERE device_digest IS NOT NULL;
CREATE INDEX IF NOT EXISTS ai_setups_expiry ON ai_setups(expires_at);

CREATE TABLE IF NOT EXISTS ai_tokens (
 id SERIAL PRIMARY KEY,
 workspace_id INTEGER NOT NULL,
 user_id INTEGER NOT NULL,
 name TEXT NOT NULL,
 digest TEXT NOT NULL UNIQUE,
 scopes TEXT[] NOT NULL,
 expires_at TIMESTAMPTZ NOT NULL,
 FOREIGN KEY(workspace_id,user_id) REFERENCES workspace_members(workspace_id,user_id) ON DELETE CASCADE
);

-- Weekly working hours per member per workspace (#414). No row means capacity
-- is not configured, which is not the same as 0.
CREATE TABLE IF NOT EXISTS member_capacity (
  workspace_id   INTEGER NOT NULL,
  user_id        INTEGER NOT NULL,
  weekly_minutes INTEGER NOT NULL CHECK (weekly_minutes BETWEEN 0 AND 10080),
  PRIMARY KEY (workspace_id, user_id),
  FOREIGN KEY (workspace_id, user_id)
    REFERENCES workspace_members (workspace_id, user_id) ON DELETE CASCADE
);

-- Availability exceptions such as leave (#414): the hours a member has on each
-- working day of the range, 0 = away.
CREATE TABLE IF NOT EXISTS member_availability (
  id            SERIAL PRIMARY KEY,
  workspace_id  INTEGER NOT NULL,
  user_id       INTEGER NOT NULL,
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  daily_minutes INTEGER NOT NULL CHECK (daily_minutes BETWEEN 0 AND 1440),
  CONSTRAINT member_availability_span CHECK (end_date >= start_date),
  FOREIGN KEY (workspace_id, user_id)
    REFERENCES workspace_members (workspace_id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_member_availability_member
  ON member_availability (workspace_id, user_id);

-- Project baselines (#412): named snapshots of a project's Timeline. The
-- snapshot holds the phases and Tasks as they were, so no later change of a
-- phase, card or workspace can change it. saved_by_name is a copy on purpose:
-- a foreign key to users would have to change the row when the user goes.
CREATE TABLE IF NOT EXISTS tracker_baselines (
  id            SERIAL PRIMARY KEY,
  project_id    INTEGER NOT NULL REFERENCES tracker_projects(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  saved_by_name TEXT NOT NULL,
  snapshot      JSONB NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tracker_baselines_project_name
  ON tracker_baselines (project_id, lower(name));

-- The snapshot with the titles of purged Tasks (#559) and the names of the
-- phases of a purged project (#564) replaced, nothing else.
CREATE OR REPLACE FUNCTION tracker_baseline_purged(snapshot JSONB)
RETURNS JSONB LANGUAGE sql STABLE AS $tracker_baseline_purged$
  SELECT jsonb_set(jsonb_set(snapshot, '{tasks}', COALESCE((
    SELECT jsonb_agg(
      CASE WHEN EXISTS (
        SELECT 1 FROM cards AS c
        WHERE c.id = (t.task->>'id')::int AND c.purged_at IS NOT NULL
      ) THEN jsonb_set(t.task, '{title}', '"Deleted item"') ELSE t.task END
      ORDER BY t.n)
    FROM jsonb_array_elements(snapshot->'tasks') WITH ORDINALITY AS t(task, n)
  ), '[]'::jsonb)), '{phases}', COALESCE((
    SELECT jsonb_agg(
      CASE WHEN EXISTS (
        SELECT 1 FROM tracker_phases AS ph
        JOIN tracker_projects AS p ON p.id = ph.project_id
        WHERE ph.id = (t.phase->>'id')::int AND p.purged_at IS NOT NULL
      ) THEN jsonb_set(t.phase, '{name}', '"Deleted phase"') ELSE t.phase END
      ORDER BY t.n)
    FROM jsonb_array_elements(snapshot->'phases') WITH ORDINALITY AS t(phase, n)
  ), '[]'::jsonb))
$tracker_baseline_purged$;

-- A baseline is never updated, and it goes only when its project row does,
-- which is when a workspace is deleted. The one exception: the purge replaces
-- the titles of purged Tasks and the phase names of purged projects.
CREATE OR REPLACE FUNCTION tracker_baselines_keep() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.snapshot IS DISTINCT FROM OLD.snapshot
      AND NEW.snapshot = tracker_baseline_purged(OLD.snapshot)
      AND (to_jsonb(NEW) - 'snapshot') = (to_jsonb(OLD) - 'snapshot')
    THEN
      RETURN NEW;
    END IF;
  END IF;
  IF TG_OP = 'DELETE' AND NOT EXISTS (
    SELECT 1 FROM tracker_projects WHERE id = OLD.project_id
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'baseline % cannot change', OLD.id
    USING ERRCODE = 'restrict_violation';
END $$;
DROP TRIGGER IF EXISTS tracker_baselines_keep ON tracker_baselines;
CREATE TRIGGER tracker_baselines_keep
  BEFORE UPDATE OR DELETE ON tracker_baselines
  FOR EACH ROW EXECUTE FUNCTION tracker_baselines_keep();

-- A live, placed card's column belongs to its effective workflow (#472): the
-- own columns of its project (of its Task's project for a Subtask) when that
-- project has live ones, else the workspace's. Agent boards are not checked. The
-- rows are read again, because a deferred trigger's NEW can be out of date.
CREATE OR REPLACE FUNCTION check_card_workflow(
  card INTEGER, may_stay_retired BOOLEAN
) RETURNS void
LANGUAGE plpgsql AS $check_card_workflow$
DECLARE
  placed RECORD;
  target RECORD;
  project INTEGER;
  owner INTEGER;
BEGIN
  SELECT c.column_id, c.project_id, c.parent_id, c.workspace_id INTO placed
  FROM cards AS c
  WHERE c.id = card AND c.deleted_at IS NULL AND c.column_id IS NOT NULL;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  -- board_id comes from agent-schema.sql, so it is read through jsonb.
  SELECT col.project_id, col.retired_at, to_jsonb(col) ->> 'board_id' AS board
  INTO target FROM columns AS col WHERE col.id = placed.column_id;
  IF target.board IS NOT NULL THEN
    RETURN;
  END IF;
  -- Most workspaces have no project columns: nothing more to read or lock.
  IF target.project_id IS NULL AND target.retired_at IS NULL AND NOT EXISTS (
    SELECT 1 FROM columns AS col
    WHERE col.workspace_id = placed.workspace_id AND col.project_id IS NOT NULL
  ) THEN
    RETURN;
  END IF;
  project := placed.project_id;
  IF placed.parent_id IS NOT NULL THEN
    -- The lock keeps the Task in its project until this transaction ends.
    SELECT p.project_id INTO project
    FROM cards AS p WHERE p.id = placed.parent_id FOR SHARE;
  END IF;
  SELECT col.project_id INTO owner FROM columns AS col
  WHERE col.project_id = project AND col.retired_at IS NULL LIMIT 1;
  IF (target.retired_at IS NOT NULL AND NOT may_stay_retired)
     OR target.project_id IS DISTINCT FROM owner THEN
    RAISE EXCEPTION 'column % is not in the workflow of card %',
      placed.column_id, card
      USING ERRCODE = 'check_violation', CONSTRAINT = 'cards_column_workflow';
  END IF;
END $check_card_workflow$;

CREATE OR REPLACE FUNCTION cards_check_workflow() RETURNS trigger
LANGUAGE plpgsql AS $cards_check_workflow$
DECLARE
  -- A conversion (#556), the only write that changes a type, leaves the card
  -- on its column, also on a retired one.
  converts_in_place BOOLEAN := false;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    converts_in_place := OLD.item_type IS DISTINCT FROM NEW.item_type
      AND OLD.column_id IS NOT DISTINCT FROM NEW.column_id
      AND OLD.deleted_at IS NULL;
  END IF;
  PERFORM check_card_workflow(NEW.id, converts_in_place);
  RETURN NULL;
END $cards_check_workflow$;
DROP TRIGGER IF EXISTS cards_check_workflow ON cards;
CREATE CONSTRAINT TRIGGER cards_check_workflow
  AFTER INSERT OR UPDATE OF
    column_id, project_id, parent_id, item_type, deleted_at
  ON cards
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.column_id IS NOT NULL AND NEW.deleted_at IS NULL)
  EXECUTE FUNCTION cards_check_workflow();

-- A Task that changes project takes its Subtasks to another workflow, although
-- their rows are not written.
CREATE OR REPLACE FUNCTION cards_check_subtask_workflow() RETURNS trigger
LANGUAGE plpgsql AS $cards_check_subtask_workflow$
BEGIN
  PERFORM check_card_workflow(sub.id, false)
  FROM cards AS sub WHERE sub.parent_id = NEW.id AND sub.deleted_at IS NULL;
  RETURN NULL;
END $cards_check_subtask_workflow$;
DROP TRIGGER IF EXISTS cards_check_subtask_workflow ON cards;
CREATE CONSTRAINT TRIGGER cards_check_subtask_workflow
  AFTER UPDATE OF project_id ON cards
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (
    NEW.item_type = 'task' AND NEW.project_id IS DISTINCT FROM OLD.project_id
  )
  EXECUTE FUNCTION cards_check_subtask_workflow();

-- Archived projects (#564): the work of one is read only until it is brought
-- back. The database refuses every other write, whichever route, sync or tool
-- sends it; lib/work-item-refusal.ts answers it. A deleted project is not
-- protected, so that it can be moved to Trash and back while it is marked
-- deleted. Cascades (a user, label or workspace goes) run inside another
-- trigger, and pass.
CREATE OR REPLACE FUNCTION project_is_archived(project INTEGER)
RETURNS boolean LANGUAGE sql STABLE AS $project_is_archived$
  SELECT EXISTS (SELECT 1 FROM tracker_projects AS p
    WHERE p.id = project AND p.archived_at IS NOT NULL AND p.deleted_at IS NULL)
$project_is_archived$;

-- A change of a workspace column takes the hidden cards in it along: such a
-- transaction sets `camel.archived_write` for itself.
CREATE OR REPLACE FUNCTION refuse_archived(project INTEGER) RETURNS void
LANGUAGE plpgsql AS $refuse_archived$
BEGIN
  IF project IS NOT NULL AND project_is_archived(project)
     AND COALESCE(current_setting('camel.archived_write', true), '') <> 'on' THEN
    RAISE EXCEPTION 'project % is archived', project
      USING ERRCODE = 'check_violation', CONSTRAINT = 'project_archived';
  END IF;
END $refuse_archived$;

-- A Subtask is in the project of its Task.
CREATE OR REPLACE FUNCTION cards_check_archived() RETURNS trigger
LANGUAGE plpgsql AS $cards_check_archived$
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    -- The purge blanks deleted cards, and a full column or the Epics of a project
    -- are spaced out again.
    IF (OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NOT NULL)
       OR (NEW.position IS DISTINCT FROM OLD.position
           AND to_jsonb(NEW) - 'position' = to_jsonb(OLD) - 'position')
       OR (NEW.epic_position IS DISTINCT FROM OLD.epic_position
           AND to_jsonb(NEW) - 'epic_position' = to_jsonb(OLD) - 'epic_position') THEN
      RETURN NEW;
    END IF;
    PERFORM refuse_archived(COALESCE(OLD.project_id,
      (SELECT t.project_id FROM cards AS t WHERE t.id = OLD.parent_id)));
    IF NEW.project_id IS NOT DISTINCT FROM OLD.project_id
       AND NEW.parent_id IS NOT DISTINCT FROM OLD.parent_id THEN
      RETURN NEW;
    END IF;
  END IF;
  PERFORM refuse_archived(COALESCE(NEW.project_id,
    (SELECT t.project_id FROM cards AS t WHERE t.id = NEW.parent_id)));
  RETURN NEW;
END $cards_check_archived$;
DROP TRIGGER IF EXISTS cards_check_archived ON cards;

-- Backfill archived items too, before restoring the write guard.
UPDATE cards SET end_date = COALESCE(end_date, due_date),
                 due_date = COALESCE(due_date, end_date)
WHERE (end_date IS NULL) <> (due_date IS NULL);

-- Keep legacy writers compatible until the contract release (#663).
CREATE OR REPLACE FUNCTION cards_sync_dates() RETURNS trigger
LANGUAGE plpgsql AS $sync_dates$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.end_date := COALESCE(NEW.end_date, NEW.due_date);
  ELSIF NEW.end_date IS NOT DISTINCT FROM OLD.end_date THEN
    NEW.end_date := NEW.due_date;
  END IF;
  NEW.due_date := NEW.end_date;
  RETURN NEW;
END $sync_dates$;
DROP TRIGGER IF EXISTS cards_sync_dates ON cards;
CREATE TRIGGER cards_sync_dates
  BEFORE INSERT OR UPDATE OF due_date, end_date ON cards
  FOR EACH ROW EXECUTE FUNCTION cards_sync_dates();

UPDATE cards SET done_at = completed_at
WHERE done_at IS NULL AND completed_at IS NOT NULL;

CREATE OR REPLACE FUNCTION cards_sync_completion() RETURNS trigger
LANGUAGE plpgsql AS $sync_completion$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.done_at := COALESCE(NEW.done_at, NEW.completed_at);
  ELSIF NEW.done_at IS NOT DISTINCT FROM OLD.done_at
        AND NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN
    NEW.done_at := NEW.completed_at;
  END IF;
  NEW.completed_at := NEW.done_at;
  RETURN NEW;
END $sync_completion$;
DROP TRIGGER IF EXISTS cards_sync_completion ON cards;
CREATE TRIGGER cards_sync_completion
  BEFORE INSERT OR UPDATE OF done_at, completed_at ON cards
  FOR EACH ROW EXECUTE FUNCTION cards_sync_completion();

UPDATE cards SET updated_at = COALESCE(done_at, started_at, created_at)
WHERE updated_at IS NULL;
ALTER TABLE cards ALTER COLUMN updated_at SET NOT NULL;

-- Run after cards_sync_completion. Derived times follow reopenings.
-- Explicit activity survives until a newer Board transition.
CREATE OR REPLACE FUNCTION cards_update_activity_time() RETURNS trigger
LANGUAGE plpgsql AS $activity_time$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.updated_at := COALESCE(NEW.updated_at, NEW.done_at, NEW.started_at, NEW.created_at);
  ELSIF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at
      AND (NEW.done_at, NEW.started_at) IS DISTINCT FROM (OLD.done_at, OLD.started_at) THEN
    IF OLD.updated_at = COALESCE(OLD.done_at, OLD.started_at, OLD.created_at) THEN
      NEW.updated_at := COALESCE(NEW.done_at, NEW.started_at, NEW.created_at);
    ELSIF NEW.column_id IS NOT NULL THEN
      NEW.updated_at := GREATEST(OLD.updated_at, COALESCE(NEW.done_at, NEW.started_at));
    END IF;
  END IF;
  RETURN NEW;
END $activity_time$;
DROP TRIGGER IF EXISTS cards_update_activity_time ON cards;
CREATE TRIGGER cards_update_activity_time
  BEFORE INSERT OR UPDATE OF started_at, done_at, completed_at ON cards
  FOR EACH ROW EXECUTE FUNCTION cards_update_activity_time();

CREATE TRIGGER cards_check_archived
  BEFORE INSERT OR UPDATE ON cards
  FOR EACH ROW EXECUTE FUNCTION cards_check_archived();

-- Place Epics that have no order yet, by key within their project (#633). It
-- follows the archive check above, which lets an `epic_position`-only write pass.
UPDATE cards AS e SET epic_position = r.slot * 1024
FROM (
  SELECT id, row_number() OVER (
    PARTITION BY project_id ORDER BY key_number, id) AS slot
  FROM cards WHERE item_type = 'epic'
) AS r
WHERE e.id = r.id AND e.epic_position IS NULL;

-- What belongs to a card. The parts of a deleted card are left to the purge.
CREATE OR REPLACE FUNCTION card_part_check_archived() RETURNS trigger
LANGUAGE plpgsql AS $card_part_check_archived$
DECLARE
  part RECORD := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
BEGIN
  IF pg_trigger_depth() = 1 THEN
    PERFORM refuse_archived(COALESCE(c.project_id, t.project_id))
    FROM cards AS c LEFT JOIN cards AS t ON t.id = c.parent_id
    WHERE c.id = part.card_id AND c.deleted_at IS NULL;
  END IF;
  RETURN part;
END $card_part_check_archived$;

-- What belongs to a project.
CREATE OR REPLACE FUNCTION project_part_check_archived() RETURNS trigger
LANGUAGE plpgsql AS $project_part_check_archived$
DECLARE
  part RECORD := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN part; END IF;
  -- The purge removes the links of deleted cards.
  IF TG_TABLE_NAME = 'tracker_dependencies' AND TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM cards AS c WHERE c.deleted_at IS NOT NULL
        AND c.id IN (OLD.predecessor_id, OLD.successor_id)) THEN
      RETURN part;
    END IF;
  -- A column lets go of an assignee who leaves the workspace.
  ELSIF TG_TABLE_NAME = 'columns' AND TG_OP = 'UPDATE' THEN
    IF NEW.signable_assignee_id IS NULL AND to_jsonb(NEW) - 'signable_assignee_id'
        = to_jsonb(OLD) - 'signable_assignee_id' THEN
      RETURN part;
    END IF;
  END IF;
  PERFORM refuse_archived(part.project_id);
  RETURN part;
END $project_part_check_archived$;

DO $check_archived_triggers$
DECLARE
  target TEXT;
BEGIN
  FOREACH target IN ARRAY ARRAY['card_comments', 'card_checklist_items',
      'card_labels', 'attachments', 'card_time_estimates',
      'card_estimate_requests'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS check_archived ON %I', target);
    EXECUTE format('CREATE TRIGGER check_archived
      BEFORE INSERT OR UPDATE OR DELETE ON %I
      FOR EACH ROW EXECUTE FUNCTION card_part_check_archived()', target);
  END LOOP;
  FOREACH target IN ARRAY ARRAY['tracker_phases', 'tracker_sprints',
      'tracker_project_managers', 'tracker_milestones',
      'tracker_dependencies'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS check_archived ON %I', target);
    EXECUTE format('CREATE TRIGGER check_archived
      BEFORE INSERT OR UPDATE OR DELETE ON %I
      FOR EACH ROW EXECUTE FUNCTION project_part_check_archived()', target);
  END LOOP;
END $check_archived_triggers$;
-- A person who leaves the workspace is taken off its cards; a member who takes
-- somebody off one also writes the card.
DROP TRIGGER IF EXISTS check_archived ON card_assignees;
CREATE TRIGGER check_archived BEFORE INSERT ON card_assignees
  FOR EACH ROW EXECUTE FUNCTION card_part_check_archived();
-- tracker_baselines_keep refuses every other change.
DROP TRIGGER IF EXISTS check_archived ON tracker_baselines;
CREATE TRIGGER check_archived BEFORE INSERT ON tracker_baselines
  FOR EACH ROW EXECUTE FUNCTION project_part_check_archived();
DROP TRIGGER IF EXISTS check_archived_insert ON columns;
CREATE TRIGGER check_archived_insert BEFORE INSERT ON columns
  FOR EACH ROW WHEN (NEW.project_id IS NOT NULL)
  EXECUTE FUNCTION project_part_check_archived();
DROP TRIGGER IF EXISTS check_archived_update ON columns;
CREATE TRIGGER check_archived_update BEFORE UPDATE ON columns
  FOR EACH ROW WHEN (NEW.project_id IS NOT NULL)
  EXECUTE FUNCTION project_part_check_archived();

-- The project row itself: archiving, bringing back, deleting and restoring
-- change one of the two dates, and pass.
CREATE OR REPLACE FUNCTION tracker_projects_check_archived() RETURNS trigger
LANGUAGE plpgsql AS $tracker_projects_check_archived$
BEGIN
  IF pg_trigger_depth() = 1 THEN
    RAISE EXCEPTION 'project % is archived', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'project_archived';
  END IF;
  RETURN NEW;
END $tracker_projects_check_archived$;
DROP TRIGGER IF EXISTS tracker_projects_check_archived ON tracker_projects;
CREATE TRIGGER tracker_projects_check_archived
  BEFORE UPDATE ON tracker_projects
  FOR EACH ROW WHEN (
    OLD.archived_at IS NOT NULL AND NEW.archived_at IS NOT NULL
    AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NULL
  )
  EXECUTE FUNCTION tracker_projects_check_archived();

-- #664: snapshot Board feed visibility before merging the task verbs.
-- Keep this after the legacy copy check, which compares the original names.
ALTER TABLE card_events ADD COLUMN IF NOT EXISTS board_visible boolean NOT NULL DEFAULT true;
UPDATE card_events
SET board_visible = false,
    event_type = CASE event_type
      WHEN 'tracker_item_created' THEN 'create'
      WHEN 'tracker_item_updated' THEN 'update'
      WHEN 'tracker_item_deleted' THEN 'delete'
    END
WHERE event_type IN ('tracker_item_created', 'tracker_item_updated', 'tracker_item_deleted');

-- Phases become Epics (#633): the Epic made from each Phase, with what an Epic
-- has no field for. A Phase with a row here is never migrated again, so later
-- edits of it do not reach the Epic. #637 removes the Phases.
CREATE TABLE IF NOT EXISTS tracker_phase_epics (
  phase_id            INTEGER PRIMARY KEY REFERENCES tracker_phases(id) ON DELETE CASCADE,
  epic_id             INTEGER NOT NULL UNIQUE REFERENCES cards(id) ON DELETE CASCADE,
  subtitle            TEXT NOT NULL DEFAULT '',
  source_milestone_id INTEGER REFERENCES tracker_milestones(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A purge (#559, #564) of the card or of the Phase's project removes text for
-- good, also this copy. The card may have been converted or moved since.
CREATE OR REPLACE FUNCTION purge_phase_subtitle() RETURNS trigger
LANGUAGE plpgsql AS $purge_phase_subtitle$
BEGIN
  IF TG_TABLE_NAME = 'cards' THEN
    UPDATE tracker_phase_epics SET subtitle = '' WHERE epic_id = NEW.id;
  ELSE
    UPDATE tracker_phase_epics AS m SET subtitle = ''
    FROM tracker_phases AS ph
    WHERE ph.id = m.phase_id AND ph.project_id = NEW.id;
  END IF;
  RETURN NULL;
END $purge_phase_subtitle$;
DROP TRIGGER IF EXISTS purge_phase_subtitle ON cards;
CREATE TRIGGER purge_phase_subtitle
  AFTER UPDATE OF purged_at ON cards
  FOR EACH ROW WHEN (NEW.purged_at IS NOT NULL)
  EXECUTE FUNCTION purge_phase_subtitle();
DROP TRIGGER IF EXISTS purge_phase_subtitle ON tracker_projects;
CREATE TRIGGER purge_phase_subtitle
  AFTER UPDATE OF purged_at ON tracker_projects
  FOR EACH ROW WHEN (NEW.purged_at IS NOT NULL)
  EXECUTE FUNCTION purge_phase_subtitle();

DO $phases_to_epics$
DECLARE
  conflicts TEXT;
  phase RECORD;
  new_key INTEGER;
  new_epic INTEGER;
  made INTEGER[] := '{}';
  linked INTEGER;
  kept INTEGER;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM tracker_phases AS ph WHERE NOT EXISTS (
      SELECT 1 FROM tracker_phase_epics AS m WHERE m.phase_id = ph.id)
  ) THEN
    RETURN;
  END IF;

  -- A live Task keeps the Epic somebody gave it, so stop instead of choosing.
  -- One in Trash often cannot be edited: it is left as it is and counted below.
  -- So is a live one in a deleted Phase.
  SELECT string_agg(COALESCE(w.name || ' #' || c.key_number, 'card ' || c.id),
                    ', ' ORDER BY c.workspace_id, c.key_number, c.id)
  INTO conflicts
  FROM cards AS c
  JOIN tracker_phases AS ph ON ph.id = c.phase_id
  JOIN workspaces AS w ON w.id = c.workspace_id
  WHERE c.deleted_at IS NULL AND ph.deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM tracker_phase_epics AS m WHERE m.phase_id = ph.id)
    AND (c.project_id IS DISTINCT FROM ph.project_id
         OR (c.epic_id IS NOT NULL AND NOT EXISTS (
           SELECT 1 FROM tracker_phase_epics AS m WHERE m.epic_id = c.epic_id)));
  IF conflicts IS NOT NULL THEN
    RAISE EXCEPTION 'phase-epics: these Tasks have an Epic of their own, or a Phase of another project: %. Clear their Epic or Phase and run the migration again.',
      conflicts;
  END IF;

  -- An Epic cannot be Done in this state either, and restoring such a Subtask
  -- from Trash is refused.
  SELECT string_agg(COALESCE(w.name || ' #' || c.key_number, 'card ' || c.id),
                    ', ' ORDER BY c.workspace_id, c.key_number, c.id)
  INTO conflicts
  FROM cards AS c
  JOIN tracker_phases AS ph ON ph.id = c.phase_id
  JOIN workspaces AS w ON w.id = c.workspace_id
  JOIN tracker_vocabularies AS st ON st.id = c.status_id
  WHERE c.deleted_at IS NULL AND ph.deleted_at IS NULL AND c.epic_id IS NULL
    AND ph.completed_on IS NOT NULL AND st.category = 'canceled'
    AND NOT EXISTS (SELECT 1 FROM tracker_phase_epics AS m WHERE m.phase_id = ph.id)
    AND EXISTS (
      SELECT 1 FROM cards AS sub
      LEFT JOIN tracker_vocabularies AS sub_st ON sub_st.id = sub.status_id
      WHERE sub.parent_id = c.id AND sub.deleted_at IS NULL
        AND COALESCE(sub_st.category, '') NOT IN ('completed', 'canceled'));
  IF conflicts IS NOT NULL THEN
    RAISE EXCEPTION 'phase-epics: these canceled Tasks of a completed Phase have open Subtasks: %. Finish or cancel the Subtasks and run the migration again.',
      conflicts;
  END IF;

  PERFORM set_config('camel.archived_write', 'on', true);
  FOR phase IN
    SELECT ph.*, pr.workspace_id, pr.purged_at,
           COALESCE(ph.deleted_at, pr.deleted_at) AS gone_at,
           -- Restoring a project brings back what has its group.
           CASE
             WHEN COALESCE(ph.deleted_at, pr.deleted_at) IS NULL THEN NULL
             WHEN ph.deleted_at IS DISTINCT FROM pr.deleted_at
                  AND ph.deleted_at IS NOT NULL THEN gen_random_uuid()
             ELSE pr.delete_group
           END AS gone_with
    FROM tracker_phases AS ph
    JOIN tracker_projects AS pr ON pr.id = ph.project_id
    WHERE NOT EXISTS (SELECT 1 FROM tracker_phase_epics AS m WHERE m.phase_id = ph.id)
    ORDER BY pr.workspace_id, ph.project_id, ph.position, ph.id
  LOOP
    UPDATE workspaces SET tracker_key_counter = tracker_key_counter + 1
    WHERE id = phase.workspace_id RETURNING tracker_key_counter INTO new_key;
    INSERT INTO cards (
      item_type, workspace_id, project_id, key_number, title, status_id,
      start_date, end_date, completed_on, completion_reason, position,
      epic_position, created_at, updated_at, deleted_at, delete_group, purged_at
    ) VALUES (
      'epic', phase.workspace_id, phase.project_id, new_key, phase.name,
      (SELECT st.id FROM tracker_vocabularies AS st
       WHERE st.workspace_id = phase.workspace_id AND st.kind = 'status'
         AND st.slot = CASE WHEN phase.completed_on IS NULL
                            THEN 'backlog' ELSE 'done' END),
      phase.start_date, phase.end_date, phase.completed_on,
      CASE WHEN phase.completed_on IS NOT NULL THEN phase.completion_reason END,
      0,
      (SELECT COALESCE(max(e.epic_position), 0) + 1024 FROM cards AS e
       WHERE e.project_id = phase.project_id AND e.item_type = 'epic'),
      phase.created_at, phase.updated_at,
      phase.gone_at, phase.gone_with, phase.purged_at
    ) RETURNING id INTO new_epic;
    INSERT INTO tracker_phase_epics (phase_id, epic_id, subtitle, source_milestone_id)
    VALUES (phase.id, new_epic, phase.subtitle, phase.source_milestone_id);
    made := made || new_epic;
  END LOOP;

  -- The trigger keeps open Tasks out of Done Epics and all Tasks out of deleted
  -- ones, but these Tasks were in such Phases. Its other rules are met here.
  ALTER TABLE cards DISABLE TRIGGER cards_check_epic;
  UPDATE cards AS c SET epic_id = e.id
  FROM tracker_phase_epics AS m JOIN cards AS e ON e.id = m.epic_id
  WHERE m.epic_id = ANY(made) AND c.phase_id = m.phase_id
    AND c.epic_id IS NULL AND c.project_id = e.project_id
    AND (c.deleted_at IS NOT NULL OR e.deleted_at IS NULL)
    -- In Trash, the case refused above: without an Epic it can be restored.
    AND NOT (c.deleted_at IS NOT NULL AND e.completed_on IS NOT NULL
      AND EXISTS (SELECT 1 FROM tracker_vocabularies AS st
                  WHERE st.id = c.status_id AND st.category = 'canceled')
      AND EXISTS (
        SELECT 1 FROM cards AS sub
        LEFT JOIN tracker_vocabularies AS sub_st ON sub_st.id = sub.status_id
        WHERE sub.parent_id = c.id
          AND COALESCE(sub_st.category, '') NOT IN ('completed', 'canceled')));
  GET DIAGNOSTICS linked = ROW_COUNT;
  ALTER TABLE cards ENABLE TRIGGER cards_check_epic;
  PERFORM set_config('camel.archived_write', '', true);

  SELECT count(*) INTO kept
  FROM cards AS c JOIN tracker_phase_epics AS m ON m.phase_id = c.phase_id
  WHERE m.epic_id = ANY(made) AND c.epic_id IS DISTINCT FROM m.epic_id;
  RAISE NOTICE 'phase-epics: created % Epics, linked % Tasks, left % Tasks as they were',
    cardinality(made), linked, kept;
END $phases_to_epics$;
