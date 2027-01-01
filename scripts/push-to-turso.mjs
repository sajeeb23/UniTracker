import { DatabaseSync } from "node:sqlite";
import { createClient } from "@libsql/client";

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!url || !authToken) {
  console.error("Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN before running this script.");
  process.exit(1);
}

const local = new DatabaseSync("data/unitracker.db");
const remote = createClient({ url, authToken });

const TABLES = [
  "users",
  "semesters",
  "courses",
  "routine_slots",
  "assessments",
  "attendance_logs",
  "manual_notices",
  "result_semesters",
  "transcript_snapshots",
  "course_records",
  "batch_groups",
  "batch_memberships",
  "shared_batch_items",
  "notification_logs",
  "push_subscriptions",
];

// Ensure schema exists on remote first by hitting the table list or creating tables
for (const table of TABLES) {
  const rows = local.prepare(`SELECT * FROM ${table}`).all();
  if (!rows.length) continue;
  const cols = Object.keys(rows[0]);
  const placeholders = cols.map(() => "?").join(", ");
  const sql = `INSERT OR REPLACE INTO ${table} (${cols.join(", ")}) VALUES (${placeholders})`;
  for (const row of rows) {
    await remote.execute({ sql, args: cols.map((c) => row[c] ?? null) });
  }
  console.log(`Synced ${rows.length} row(s) -> ${table}`);
}

console.log("Done! Your local UniTracker data is now in Turso.");
