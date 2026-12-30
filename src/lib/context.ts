import { getDb } from "@/lib/db";
import type { CategoryRule, GradeScaleEntry, ReminderRuleConfig, UserSettings } from "@/lib/types";

/**
 * Auth-ready workspace resolver.
 * Login system is intentionally removed while building — every table is still strictly
 * scoped by `user_id`. When you add auth later, replace this single function to return
 * the authenticated session's user ID.
 */
export const LOCAL_WORKSPACE_USER_ID = "local-workspace";

export function getCurrentUserId(): string {
  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM users WHERE id = ?")
    .get(LOCAL_WORKSPACE_USER_ID) as { id: string } | undefined;

  if (!existing) {
    db.prepare(
      `INSERT INTO users (id, timezone, default_ca_weight, default_final_weight, grade_scale_json, default_categories_json, post_mortem_tags_json, reminder_rules_json, snooze_cap, is_configured)
       VALUES (?, 'Asia/Dhaka', 60, 40, '[]', '[]', '[]', '[]', 2, 0)`
    ).run(LOCAL_WORKSPACE_USER_ID);
  }
  return LOCAL_WORKSPACE_USER_ID;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getUserSettings(userId: string): UserSettings {
  const db = getDb();
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as Record<string, unknown>;
  return {
    id: String(row.id),
    email: (row.email as string) || null,
    student_id: (row.student_id as string) || null,
    full_name: (row.full_name as string) || null,
    university_name: (row.university_name as string) || null,
    programme: (row.programme as string) || null,
    batch: (row.batch as string) || null,
    section: (row.section as string) || null,
    timezone: String(row.timezone || "Asia/Dhaka"),
    target_cgpa:
      row.target_cgpa === null || row.target_cgpa === undefined ? null : Number(row.target_cgpa),
    target_total_credits:
      row.target_total_credits === null || row.target_total_credits === undefined
        ? null
        : Number(row.target_total_credits),
    default_ca_weight: Number(row.default_ca_weight ?? 60),
    default_final_weight: Number(row.default_final_weight ?? 40),
    default_target_grade: (row.default_target_grade as string) || null,
    grade_scale: safeJsonParse<GradeScaleEntry[]>(row.grade_scale_json as string, []),
    default_categories: safeJsonParse<CategoryRule[]>(row.default_categories_json as string, []),
    post_mortem_tags: safeJsonParse<string[]>(row.post_mortem_tags_json as string, []),
    reminder_rules: safeJsonParse<ReminderRuleConfig[]>(row.reminder_rules_json as string, []),
    snooze_cap: Number(row.snooze_cap ?? 2),
    retake_rule: row.retake_rule === "latest_attempt" ? "latest_attempt" : "best_grade",
    supple_grade_cap:
      row.supple_grade_cap === null || row.supple_grade_cap === undefined
        ? null
        : Number(row.supple_grade_cap),
    is_configured: Boolean(row.is_configured),
  };
}
