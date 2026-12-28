"""Initial PostgreSQL 16 schema with strict tenant isolation & RLS.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-29
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op

revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


SCHEMA_SQL = """
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE user_role AS ENUM ('student', 'admin');
CREATE TYPE batch_member_role AS ENUM ('member', 'moderator', 'owner');
CREATE TYPE shared_item_type AS ENUM ('routine_slot', 'meet_link', 'notice');

CREATE TYPE transcript_source_type AS ENUM ('pdf_upload', 'manual_entry');
CREATE TYPE snapshot_status AS ENUM (
    'uploaded',
    'parsing',
    'parsed_pending_review',
    'committed',
    'superseded',
    'failed'
);
CREATE TYPE attempt_tag AS ENUM (
    'regular',
    'supple',
    'retake',
    'clear_supple',
    'improvement',
    'incomplete',
    'exempt'
);

CREATE TYPE semester_status AS ENUM ('planned', 'active', 'completed', 'archived');
CREATE TYPE course_type AS ENUM ('theory', 'lab', 'supple', 'retake', 'thesis');
CREATE TYPE course_lane AS ENUM ('active', 'recovery');

CREATE TYPE assessment_category AS ENUM (
    'attendance', 'ct', 'quiz', 'assignment', 'lab_performance',
    'lab_report', 'viva', 'midterm', 'final', 'other'
);
CREATE TYPE assessment_status AS ENUM (
    'upcoming', 'in_progress', 'draft_ready', 'submitted',
    'verified', 'graded', 'missed', 'waived'
);
CREATE TYPE post_mortem_tag AS ENUM (
    'workload_office', 'unclear_rubric', 'concept_gap',
    'tech_issue', 'time_management', 'other'
);

CREATE TYPE attendance_status AS ENUM ('pending', 'attended', 'missed', 'late', 'cancelled');

CREATE TYPE notice_source_type AS ENUM ('whatsapp', 'messenger', 'classroom', 'email', 'verbal', 'manual');
CREATE TYPE notice_verification_status AS ENUM ('pending_review', 'needs_clarification', 'confirmed', 'dismissed');

CREATE TYPE reminder_entity_type AS ENUM ('routine_slot', 'assessment', 'attendance_gate', 'manual_notice');
CREATE TYPE reminder_stage AS ENUM (
    'class_t_minus_15m', 'class_live', 'class_snooze',
    'due_t_minus_72h', 'due_t_minus_24h', 'due_t_minus_6h', 'due_t_minus_2h', 'due_overdue',
    'attendance_end_plus_5m', 'attendance_nag', 'custom'
);
CREATE TYPE notification_state AS ENUM (
    'scheduled', 'sent', 'delivered', 'snoozed', 'acknowledged',
    'action_taken', 'expired', 'failed', 'cancelled'
);
CREATE TYPE notification_channel AS ENUM ('web_push', 'fcm_android', 'local_alarm', 'in_app');
CREATE TYPE device_platform AS ENUM ('android', 'web', 'ios');

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE users (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email               CITEXT NOT NULL UNIQUE,
    password_hash       TEXT,
    role                user_role NOT NULL DEFAULT 'student',
    student_id          VARCHAR(64) NOT NULL,
    full_name           VARCHAR(150) NOT NULL,
    programme           VARCHAR(120) NOT NULL DEFAULT '',
    batch               VARCHAR(60) NOT NULL DEFAULT '',
    section             VARCHAR(40) NOT NULL DEFAULT '',
    timezone            VARCHAR(64) NOT NULL DEFAULT 'Asia/Dhaka',
    grading_policy_json JSONB NOT NULL DEFAULT '{
        "retake_rule": "best_grade",
        "supple_grade_cap": null,
        "default_ca_weight": 60,
        "default_final_weight": 40,
        "default_target_ca": 55,
        "default_max_absence_pct": 25,
        "scale": [
            {"letter": "A+", "min_mark": 80, "gp": 4.00},
            {"letter": "A",  "min_mark": 75, "gp": 3.75},
            {"letter": "A-", "min_mark": 70, "gp": 3.50},
            {"letter": "B+", "min_mark": 65, "gp": 3.25},
            {"letter": "B",  "min_mark": 60, "gp": 3.00},
            {"letter": "B-", "min_mark": 55, "gp": 2.75},
            {"letter": "C+", "min_mark": 50, "gp": 2.50},
            {"letter": "C",  "min_mark": 45, "gp": 2.25},
            {"letter": "D",  "min_mark": 40, "gp": 2.00},
            {"letter": "F",  "min_mark": 0,  "gp": 0.00}
        ]
    }'::jsonb,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE oauth_accounts (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider                VARCHAR(40) NOT NULL,
    provider_account_id     VARCHAR(255) NOT NULL,
    email                   CITEXT,
    encrypted_access_token  BYTEA,
    encrypted_refresh_token BYTEA,
    scopes                  TEXT[] NOT NULL DEFAULT '{}',
    token_expires_at        TIMESTAMPTZ,
    sync_status             VARCHAR(40) NOT NULL DEFAULT 'connected',
    last_error              TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (provider, provider_account_id),
    UNIQUE (user_id, provider)
);

CREATE TABLE refresh_tokens (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash      TEXT NOT NULL UNIQUE,
    device_label    VARCHAR(120),
    expires_at      TIMESTAMPTZ NOT NULL,
    revoked_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE batch_groups (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    join_code       CITEXT NOT NULL UNIQUE,
    name            VARCHAR(150) NOT NULL,
    programme       VARCHAR(120) NOT NULL,
    batch           VARCHAR(60) NOT NULL,
    section         VARCHAR(40) NOT NULL,
    created_by      UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE batch_memberships (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_group_id      UUID NOT NULL REFERENCES batch_groups(id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role                batch_member_role NOT NULL DEFAULT 'member',
    pull_shared_routine BOOLEAN NOT NULL DEFAULT TRUE,
    pull_shared_links   BOOLEAN NOT NULL DEFAULT TRUE,
    pull_shared_notices BOOLEAN NOT NULL DEFAULT TRUE,
    joined_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (batch_group_id, user_id)
);

CREATE TABLE shared_batch_items (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_group_id      UUID NOT NULL REFERENCES batch_groups(id) ON DELETE CASCADE,
    item_type           shared_item_type NOT NULL,
    course_code         VARCHAR(32),
    title               VARCHAR(200) NOT NULL,
    payload_json        JSONB NOT NULL,
    verified_by         UUID REFERENCES users(id) ON DELETE SET NULL,
    verified_at         TIMESTAMPTZ,
    submitted_by        UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE transcript_snapshots (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source_type             transcript_source_type NOT NULL DEFAULT 'pdf_upload',
    status                  snapshot_status NOT NULL DEFAULT 'uploaded',
    is_active               BOOLEAN NOT NULL DEFAULT FALSE,
    file_storage_key        TEXT,
    file_sha256             CHAR(64),
    original_filename       VARCHAR(255),
    page_count              INT,
    is_draft                BOOLEAN NOT NULL DEFAULT FALSE,
    draft_disclaimer_text   TEXT,
    computed_cgpa           NUMERIC(4, 2),
    computed_credits        NUMERIC(6, 2),
    is_manual_override      BOOLEAN NOT NULL DEFAULT FALSE,
    manual_cgpa             NUMERIC(4, 2) CHECK (manual_cgpa IS NULL OR (manual_cgpa >= 0 AND manual_cgpa <= 4.00)),
    manual_credits          NUMERIC(6, 2) CHECK (manual_credits IS NULL OR manual_credits >= 0),
    manual_override_reason  TEXT,
    manual_override_at      TIMESTAMPTZ,
    previous_snapshot_id    UUID REFERENCES transcript_snapshots(id) ON DELETE SET NULL,
    diff_summary_json       JSONB NOT NULL DEFAULT '{}'::jsonb,
    parser_warnings_json    JSONB NOT NULL DEFAULT '[]'::jsonb,
    imported_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    committed_at            TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_private_pdf_key CHECK (
        file_storage_key IS NULL OR
        file_storage_key LIKE ('users/' || user_id::text || '/imports/%')
    )
);

CREATE UNIQUE INDEX uq_one_active_snapshot_per_user
    ON transcript_snapshots (user_id)
    WHERE is_active = TRUE;

CREATE TABLE course_records (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    snapshot_id             UUID NOT NULL REFERENCES transcript_snapshots(id) ON DELETE CASCADE,
    logical_course_key      VARCHAR(80) NOT NULL,
    semester_label          VARCHAR(64) NOT NULL,
    course_code             VARCHAR(32) NOT NULL,
    course_title            VARCHAR(200) NOT NULL,
    credit_hours            NUMERIC(4, 2),
    raw_status_marker       VARCHAR(40),
    attempt_tag             attempt_tag NOT NULL DEFAULT 'regular',
    taken_with_batch        VARCHAR(40),
    letter_grade            VARCHAR(10),
    grade_point             NUMERIC(4, 2),
    gp_x_ch                 NUMERIC(6, 2),
    is_manual_override      BOOLEAN NOT NULL DEFAULT FALSE,
    manual_override_reason  TEXT,
    override_source_id      UUID REFERENCES course_records(id) ON DELETE SET NULL,
    flags_json              JSONB NOT NULL DEFAULT '[]'::jsonb,
    raw_row_json            JSONB NOT NULL DEFAULT '{}'::jsonb,
    source_page             INT,
    source_row_index        INT,
    parse_confidence        NUMERIC(3, 2) CHECK (parse_confidence IS NULL OR (parse_confidence >= 0 AND parse_confidence <= 1)),
    is_duplicate_suppressed BOOLEAN NOT NULL DEFAULT FALSE,
    is_included_in_cgpa     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_course_records_user_snapshot ON course_records (user_id, snapshot_id);
CREATE INDEX idx_course_records_logical_key ON course_records (user_id, logical_course_key);

CREATE TABLE semesters (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label           VARCHAR(64) NOT NULL,
    status          semester_status NOT NULL DEFAULT 'planned',
    target_gpa      NUMERIC(3, 2) CHECK (target_gpa IS NULL OR (target_gpa >= 0 AND target_gpa <= 4.00)),
    credit_cap      NUMERIC(4, 1) CHECK (credit_cap IS NULL OR credit_cap > 0),
    start_date      DATE,
    end_date        DATE,
    sort_order      INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, label)
);

CREATE TABLE courses (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    semester_id             UUID NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
    code                    VARCHAR(32) NOT NULL,
    title                   VARCHAR(200) NOT NULL,
    credit_hours            NUMERIC(4, 2) NOT NULL CHECK (credit_hours > 0),
    type                    course_type NOT NULL DEFAULT 'theory',
    lane                    course_lane NOT NULL DEFAULT 'active',
    instructor_name         VARCHAR(150),
    target_ca_score         NUMERIC(5, 2) NOT NULL DEFAULT 55.00,
    weights_json            JSONB NOT NULL DEFAULT '{
        "ca_total": 60,
        "final_total": 40,
        "breakdown": {"attendance": 10, "ct": 20, "quiz": 10, "assignment": 20},
        "ct_best_n": null
    }'::jsonb,
    planned_total_classes   INT NOT NULL DEFAULT 14 CHECK (planned_total_classes > 0),
    max_absences_allowed    INT NOT NULL DEFAULT 3 CHECK (max_absences_allowed >= 0),
    classroom_course_id     VARCHAR(128),
    classroom_url           TEXT,
    source_record_id        UUID REFERENCES course_records(id) ON DELETE SET NULL,
    is_cleared              BOOLEAN NOT NULL DEFAULT FALSE,
    is_archived             BOOLEAN NOT NULL DEFAULT FALSE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, semester_id, code, type)
);

CREATE INDEX idx_courses_user_lane ON courses (user_id, lane, is_archived);

CREATE TABLE routine_slots (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id           UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    day_of_week         SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    start_time          TIME NOT NULL,
    end_time            TIME NOT NULL,
    is_lab              BOOLEAN NOT NULL DEFAULT FALSE,
    delivery_mode       VARCHAR(20) NOT NULL DEFAULT 'online',
    room_location       VARCHAR(120),
    instructor_name     VARCHAR(150),
    meet_url            TEXT,
    backup_url          TEXT,
    verified_at         TIMESTAMPTZ,
    shared_item_id      UUID REFERENCES shared_batch_items(id) ON DELETE SET NULL,
    effective_from      DATE,
    effective_until     DATE,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_slot_time_order CHECK (end_time > start_time)
);

CREATE INDEX idx_routine_slots_user_day ON routine_slots (user_id, day_of_week) WHERE is_active = TRUE;

CREATE TABLE manual_notices (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source_type             notice_source_type NOT NULL DEFAULT 'whatsapp',
    raw_text                TEXT NOT NULL,
    parsed_json             JSONB NOT NULL DEFAULT '{}'::jsonb,
    parser_engine           VARCHAR(40),
    parser_confidence       NUMERIC(3, 2) CHECK (parser_confidence IS NULL OR (parser_confidence >= 0 AND parser_confidence <= 1)),
    verification_status     notice_verification_status NOT NULL DEFAULT 'pending_review',
    matched_course_id       UUID REFERENCES courses(id) ON DELETE SET NULL,
    confirmed_assessment_id UUID,
    shared_item_id          UUID REFERENCES shared_batch_items(id) ON DELETE SET NULL,
    reviewed_at             TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_manual_notices_user_status ON manual_notices (user_id, verification_status);

CREATE TABLE assessments (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id               UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    category                assessment_category NOT NULL,
    title                   VARCHAR(200) NOT NULL,
    description             TEXT,
    raw_score               NUMERIC(6, 2) CHECK (raw_score IS NULL OR raw_score >= 0),
    max_score               NUMERIC(6, 2) NOT NULL CHECK (max_score > 0),
    weight                  NUMERIC(5, 2) NOT NULL CHECK (weight >= 0),
    status                  assessment_status NOT NULL DEFAULT 'upcoming',
    due_at                  TIMESTAMPTZ,
    draft_url               TEXT,
    draft_checked_at        TIMESTAMPTZ,
    submission_url          TEXT,
    submitted_at            TIMESTAMPTZ,
    verified_at             TIMESTAMPTZ,
    post_mortem_tag         post_mortem_tag,
    post_mortem_note        TEXT,
    classroom_coursework_id VARCHAR(128),
    classroom_url           TEXT,
    source_notice_id        UUID REFERENCES manual_notices(id) ON DELETE SET NULL,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, classroom_coursework_id)
);

CREATE INDEX idx_assessments_user_due ON assessments (user_id, due_at)
    WHERE status NOT IN ('submitted', 'verified', 'graded', 'waived');
CREATE INDEX idx_assessments_course ON assessments (user_id, course_id);

ALTER TABLE manual_notices
    ADD CONSTRAINT fk_manual_notices_confirmed_assessment
    FOREIGN KEY (confirmed_assessment_id) REFERENCES assessments(id) ON DELETE SET NULL;

CREATE TABLE attendance_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id       UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    slot_id         UUID NOT NULL REFERENCES routine_slots(id) ON DELETE CASCADE,
    class_date      DATE NOT NULL,
    status          attendance_status NOT NULL DEFAULT 'pending',
    reason          TEXT,
    prompted_at     TIMESTAMPTZ,
    logged_at       TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, slot_id, class_date)
);

CREATE INDEX idx_attendance_user_course_status ON attendance_logs (user_id, course_id, status);

CREATE TABLE reminder_rules (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    entity_type         reminder_entity_type NOT NULL,
    stage               reminder_stage NOT NULL,
    offset_minutes      INT NOT NULL,
    repeat_interval_min INT,
    max_repeats         INT NOT NULL DEFAULT 1,
    max_snoozes         INT NOT NULL DEFAULT 2,
    snooze_duration_min INT NOT NULL DEFAULT 5,
    channels            notification_channel[] NOT NULL DEFAULT '{fcm_android,web_push,in_app}',
    priority            VARCHAR(16) NOT NULL DEFAULT 'high',
    is_enabled          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, entity_type, stage)
);

CREATE TABLE device_tokens (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform        device_platform NOT NULL,
    device_name     VARCHAR(120),
    fcm_token       TEXT,
    web_push_sub    JSONB,
    app_version     VARCHAR(40),
    last_seen_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_device_credential CHECK (fcm_token IS NOT NULL OR web_push_sub IS NOT NULL)
);

CREATE UNIQUE INDEX uq_device_fcm_token ON device_tokens (fcm_token) WHERE fcm_token IS NOT NULL;

CREATE TABLE notification_logs (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    entity_type         reminder_entity_type NOT NULL,
    entity_id           UUID NOT NULL,
    stage               reminder_stage NOT NULL,
    channel             notification_channel NOT NULL,
    idempotency_key     VARCHAR(180) NOT NULL UNIQUE,
    state               notification_state NOT NULL DEFAULT 'scheduled',
    scheduled_for       TIMESTAMPTZ NOT NULL,
    sent_at             TIMESTAMPTZ,
    delivered_at        TIMESTAMPTZ,
    acknowledged_at     TIMESTAMPTZ,
    action_taken_at     TIMESTAMPTZ,
    action_taken_value  VARCHAR(60),
    snooze_count        SMALLINT NOT NULL DEFAULT 0,
    max_snoozes         SMALLINT NOT NULL DEFAULT 2,
    repeat_attempt      SMALLINT NOT NULL DEFAULT 1,
    payload_json        JSONB NOT NULL DEFAULT '{}'::jsonb,
    error_message       TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_snooze_cap CHECK (snooze_count <= max_snoozes)
);

CREATE INDEX idx_notification_logs_due ON notification_logs (scheduled_for, state)
    WHERE state IN ('scheduled', 'snoozed');
CREATE INDEX idx_notification_logs_user_entity ON notification_logs (user_id, entity_type, entity_id);

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'users', 'oauth_accounts', 'batch_groups', 'shared_batch_items',
        'transcript_snapshots', 'course_records', 'semesters', 'courses',
        'routine_slots', 'assessments', 'attendance_logs', 'manual_notices',
        'reminder_rules', 'device_tokens', 'notification_logs'
    ]
    LOOP
        EXECUTE format(
            'CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
            tbl, tbl
        );
    END LOOP;
END $$;

-- Row-Level Security on all user-owned domain tables.
-- (refresh_tokens is queried pre-auth by SHA-256 token hash only.)
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'oauth_accounts', 'transcript_snapshots', 'course_records',
        'semesters', 'courses', 'routine_slots', 'assessments',
        'attendance_logs', 'manual_notices', 'reminder_rules',
        'device_tokens', 'notification_logs'
    ]
    LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
        EXECUTE format(
            'CREATE POLICY tenant_isolation_%s ON %I
             USING (user_id = NULLIF(current_setting(''app.current_user_id'', true), '''')::uuid)
             WITH CHECK (user_id = NULLIF(current_setting(''app.current_user_id'', true), '''')::uuid)',
            tbl, tbl
        );
    END LOOP;
END $$;
"""


def upgrade() -> None:
    op.execute(SCHEMA_SQL)


def downgrade() -> None:
    op.execute(
        """
        DROP TABLE IF EXISTS notification_logs, device_tokens, reminder_rules,
            attendance_logs, assessments, manual_notices, routine_slots,
            courses, semesters, course_records, transcript_snapshots,
            shared_batch_items, batch_memberships, batch_groups,
            refresh_tokens, oauth_accounts, users CASCADE;
        DROP FUNCTION IF EXISTS set_updated_at();
        DROP TYPE IF EXISTS device_platform, notification_channel, notification_state,
            reminder_stage, reminder_entity_type, notice_verification_status,
            notice_source_type, attendance_status, post_mortem_tag,
            assessment_status, assessment_category, course_lane, course_type,
            semester_status, attempt_tag, snapshot_status, transcript_source_type,
            shared_item_type, batch_member_role, user_role;
        """
    )
