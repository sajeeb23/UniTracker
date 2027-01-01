import fs from "node:fs";
import path from "node:path";
import { createClient, type Client, type InValue } from "@libsql/client";

const DB_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DB_DIR, "unitracker.db");

export interface DbStatement {
  all(...args: InValue[]): Promise<Record<string, unknown>[]>;
  get(...args: InValue[]): Promise<Record<string, unknown> | undefined>;
  run(...args: InValue[]): Promise<{ changes: number }>;
}

export interface DbAdapter {
  prepare(sql: string): DbStatement;
  exec(sql: string): Promise<void>;
}

declare global {
  // eslint-disable-next-line no-var
  var __unitrackerLibsql: Promise<DbAdapter> | undefined;
}

const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT,
  student_id TEXT,
  full_name TEXT,
  programme TEXT,
  batch TEXT,
  section TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Dhaka',
  default_ca_weight REAL NOT NULL DEFAULT 60,
  default_final_weight REAL NOT NULL DEFAULT 40,
  default_target_grade TEXT,
  grade_scale_json TEXT NOT NULL DEFAULT '[]',
  default_categories_json TEXT NOT NULL DEFAULT '[]',
  post_mortem_tags_json TEXT NOT NULL DEFAULT '[]',
  reminder_rules_json TEXT NOT NULL DEFAULT '[]',
  snooze_cap INTEGER NOT NULL DEFAULT 2,
  is_configured INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS semesters (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  start_date TEXT,
  end_date TEXT,
  target_gpa REAL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','planned','archived')),
  is_archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_semesters_user ON semesters(user_id, is_archived);

CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  semester_id TEXT NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  credit_hours REAL NOT NULL CHECK (credit_hours > 0),
  type TEXT NOT NULL DEFAULT 'theory' CHECK (type IN ('theory','lab','project','thesis','supple','retake')),
  instructor TEXT,
  classroom_url TEXT,
  target_grade TEXT,
  target_ca_score REAL,
  ca_weight REAL,
  final_weight REAL,
  categories_json TEXT,
  planned_classes INTEGER NOT NULL DEFAULT 0,
  max_absences INTEGER NOT NULL DEFAULT 0,
  is_cleared INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_courses_user_sem ON courses(user_id, semester_id, is_archived);

CREATE TABLE IF NOT EXISTS routine_slots (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'online' CHECK (mode IN ('online','physical')),
  room_or_platform TEXT,
  meet_url TEXT,
  backup_url TEXT,
  verified_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_routine_user_day ON routine_slots(user_id, day_of_week, is_active);

CREATE TABLE IF NOT EXISTS assessments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  max_score REAL NOT NULL CHECK (max_score > 0),
  raw_score REAL,
  weight REAL NOT NULL CHECK (weight >= 0),
  is_final INTEGER NOT NULL DEFAULT 0,
  due_at TEXT,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming','draft_ready','submitted','verified','graded','missed')),
  draft_url TEXT,
  submission_url TEXT,
  post_mortem_tag TEXT,
  notes TEXT,
  source_notice_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_assessments_user_course ON assessments(user_id, course_id);

CREATE TABLE IF NOT EXISTS attendance_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  slot_id TEXT NOT NULL REFERENCES routine_slots(id) ON DELETE CASCADE,
  class_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('attended','missed','pending')),
  reason TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, slot_id, class_date)
);
CREATE INDEX IF NOT EXISTS idx_attendance_user_course ON attendance_logs(user_id, course_id);

CREATE TABLE IF NOT EXISTS manual_notices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id TEXT REFERENCES courses(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'whatsapp' CHECK (source IN ('classroom','whatsapp','messenger','verbal','other')),
  raw_text TEXT NOT NULL,
  parsed_title TEXT,
  parsed_category TEXT,
  parsed_due_at TEXT,
  parsed_weight REAL,
  parsed_link TEXT,
  status TEXT NOT NULL DEFAULT 'needs_confirmation' CHECK (status IN ('needs_confirmation','confirmed','dismissed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notices_user_status ON manual_notices(user_id, status);

CREATE TABLE IF NOT EXISTS result_semesters (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  UNIQUE (user_id, name)
);

CREATE TABLE IF NOT EXISTS transcript_snapshots (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_storage_key TEXT,
  original_filename TEXT,
  is_draft INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 0,
  computed_cgpa REAL,
  computed_credits REAL,
  is_manual_override INTEGER NOT NULL DEFAULT 0,
  manual_cgpa REAL,
  manual_credits REAL,
  manual_override_reason TEXT,
  diff_summary_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending_review',
  imported_at TEXT NOT NULL DEFAULT (datetime('now')),
  committed_at TEXT
);

CREATE TABLE IF NOT EXISTS course_records (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  snapshot_id TEXT NOT NULL REFERENCES transcript_snapshots(id) ON DELETE CASCADE,
  semester_label TEXT NOT NULL,
  course_code TEXT NOT NULL,
  course_title TEXT NOT NULL,
  credit_hours REAL,
  raw_marker TEXT,
  letter_grade TEXT,
  grade_point REAL,
  flags_json TEXT NOT NULL DEFAULT '[]',
  is_manual_override INTEGER NOT NULL DEFAULT 0,
  override_reason TEXT,
  is_duplicate_suppressed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS batch_groups (
  id TEXT PRIMARY KEY,
  join_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS batch_memberships (
  id TEXT PRIMARY KEY,
  batch_group_id TEXT NOT NULL REFERENCES batch_groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE (batch_group_id, user_id)
);

CREATE TABLE IF NOT EXISTS shared_batch_items (
  id TEXT PRIMARY KEY,
  batch_group_id TEXT NOT NULL REFERENCES batch_groups(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL,
  title TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  submitted_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notification_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  deep_link TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL DEFAULT 'scheduled',
  scheduled_for TEXT NOT NULL,
  snooze_count INTEGER NOT NULL DEFAULT 0,
  max_snoozes INTEGER NOT NULL DEFAULT 2,
  action_taken TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notif_user_state ON notification_logs(user_id, state, scheduled_for);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL DEFAULT 'web',
  label TEXT,
  subscription_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

function wrapClient(client: Client): DbAdapter {
  return {
    prepare(sql: string): DbStatement {
      return {
        async all(...args: InValue[]) {
          const res = await client.execute({ sql, args });
          return res.rows.map((r) => ({ ...r }) as Record<string, unknown>);
        },
        async get(...args: InValue[]) {
          const res = await client.execute({ sql, args });
          const row = res.rows[0];
          return row ? ({ ...row } as Record<string, unknown>) : undefined;
        },
        async run(...args: InValue[]) {
          const res = await client.execute({ sql, args });
          return { changes: Number(res.rowsAffected ?? 0) };
        },
      };
    },
    async exec(sql: string) {
      await client.executeMultiple(sql);
    },
  };
}

async function initDb(): Promise<DbAdapter> {
  const tursoUrl = process.env.TURSO_DATABASE_URL;
  let client: Client;
  if (tursoUrl) {
    client = createClient({
      url: tursoUrl,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
  } else {
    fs.mkdirSync(DB_DIR, { recursive: true });
    client = createClient({
      url: `file:${DB_PATH}`,
    });
  }

  await client.executeMultiple(SCHEMA_SQL);

  const migrations = [
    "ALTER TABLE users ADD COLUMN retake_rule TEXT NOT NULL DEFAULT 'best_grade'",
    "ALTER TABLE users ADD COLUMN supple_grade_cap REAL",
    "ALTER TABLE users ADD COLUMN university_name TEXT",
    "ALTER TABLE users ADD COLUMN target_cgpa REAL",
    "ALTER TABLE users ADD COLUMN target_total_credits REAL",
    "ALTER TABLE courses ADD COLUMN manual_grade_letter TEXT",
    "ALTER TABLE courses ADD COLUMN manual_grade_point REAL",
    "ALTER TABLE transcript_snapshots ADD COLUMN draft_disclaimer_text TEXT",
    "ALTER TABLE transcript_snapshots ADD COLUMN parser_warnings_json TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE transcript_snapshots ADD COLUMN previous_snapshot_id TEXT",
    "ALTER TABLE course_records ADD COLUMN logical_course_key TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE course_records ADD COLUMN attempt_tag TEXT NOT NULL DEFAULT 'regular'",
    "ALTER TABLE course_records ADD COLUMN taken_with_batch TEXT",
    "ALTER TABLE course_records ADD COLUMN gp_x_ch REAL",
    "ALTER TABLE course_records ADD COLUMN is_included_in_cgpa INTEGER NOT NULL DEFAULT 1",
  ];
  for (const sql of migrations) {
    try {
      await client.execute(sql);
    } catch {
      // Column already exists
    }
  }

  return wrapClient(client);
}

export async function getDb(): Promise<DbAdapter> {
  if (!global.__unitrackerLibsql) {
    global.__unitrackerLibsql = initDb().catch((err) => {
      global.__unitrackerLibsql = undefined;
      throw err;
    });
  }
  return global.__unitrackerLibsql;
}

export function newId(): string {
  return crypto.randomUUID();
}
