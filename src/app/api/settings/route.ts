import { NextResponse } from "next/server";
import { getCurrentUserId, getUserSettings } from "@/lib/context";
import { getDb } from "@/lib/db";
import { syncCgpa } from "@/lib/results";

export async function GET() {
  const userId = await getCurrentUserId();
  return NextResponse.json(await getUserSettings(userId));
}

export async function PATCH(req: Request) {
  const userId = await getCurrentUserId();
  const db = await getDb();
  const body = (await req.json()) as Record<string, unknown>;

  const updates: string[] = [];
  const values: (string | number | null)[] = [];

  const textFields = [
    "email",
    "student_id",
    "full_name",
    "university_name",
    "programme",
    "batch",
    "section",
    "timezone",
    "default_target_grade",
  ];
  for (const field of textFields) {
    if (field in body) {
      updates.push(`${field} = ?`);
      values.push(body[field] === null || body[field] === "" ? null : String(body[field]));
    }
  }

  if (typeof body.default_ca_weight === "number") {
    updates.push("default_ca_weight = ?");
    values.push(body.default_ca_weight);
  }
  if (typeof body.default_final_weight === "number") {
    updates.push("default_final_weight = ?");
    values.push(body.default_final_weight);
  }
  if (typeof body.snooze_cap === "number") {
    updates.push("snooze_cap = ?");
    values.push(Math.max(0, Math.min(5, Math.round(body.snooze_cap))));
  }
  if (body.retake_rule === "best_grade" || body.retake_rule === "latest_attempt") {
    updates.push("retake_rule = ?");
    values.push(body.retake_rule);
  }
  if ("supple_grade_cap" in body) {
    updates.push("supple_grade_cap = ?");
    values.push(
      body.supple_grade_cap === null || body.supple_grade_cap === ""
        ? null
        : Number(body.supple_grade_cap)
    );
  }
  for (const field of ["target_cgpa", "target_total_credits"]) {
    if (field in body) {
      updates.push(`${field} = ?`);
      values.push(body[field] === null || body[field] === "" ? null : Number(body[field]));
    }
  }
  if (Array.isArray(body.grade_scale)) {
    updates.push("grade_scale_json = ?");
    values.push(JSON.stringify(body.grade_scale));
  }
  if (Array.isArray(body.default_categories)) {
    updates.push("default_categories_json = ?");
    values.push(JSON.stringify(body.default_categories));
  }
  if (Array.isArray(body.post_mortem_tags)) {
    updates.push("post_mortem_tags_json = ?");
    values.push(JSON.stringify(body.post_mortem_tags));
  }
  if (Array.isArray(body.reminder_rules)) {
    updates.push("reminder_rules_json = ?");
    values.push(JSON.stringify(body.reminder_rules));
  }
  if (typeof body.is_configured === "boolean") {
    updates.push("is_configured = ?");
    values.push(body.is_configured ? 1 : 0);
  }

  if (updates.length > 0) {
    updates.push("updated_at = datetime('now')");
    values.push(userId);
    await db.prepare(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`).run(...values);
  }

  await syncCgpa(userId); // retake or supple rules may have changed
  return NextResponse.json(await getUserSettings(userId));
}
