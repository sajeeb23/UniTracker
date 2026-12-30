import { NextResponse } from "next/server";
import { getCurrentUserId, getUserSettings } from "@/lib/context";
import { getDb, newId } from "@/lib/db";

export async function GET() {
  const userId = getCurrentUserId();
  const settings = getUserSettings(userId);
  const db = getDb();
  const manualRows = db.prepare("SELECT credit_hours, manual_grade_point FROM courses WHERE user_id = ? AND is_archived = 0 AND manual_grade_point IS NOT NULL").all(userId) as Array<{credit_hours:number;manual_grade_point:number}>;
  if (manualRows.length) {
    const credits = manualRows.reduce((sum, row) => sum + Number(row.credit_hours), 0);
    const points = manualRows.reduce((sum, row) => sum + Number(row.credit_hours) * Number(row.manual_grade_point), 0);
    return NextResponse.json({ has_snapshot: false, effective_cgpa: credits ? Math.round(points / credits * 100) / 100 : null, effective_credits: credits, computed_cgpa: credits ? Math.round(points / credits * 100) / 100 : null, computed_credits: credits, is_manual_override: false, manual_cgpa: null, manual_credits: null, manual_override_reason: null, is_draft: false, retake_rule: settings.retake_rule, supple_grade_cap: settings.supple_grade_cap, source: "manual_courses", graded_courses: manualRows.length });
  }
  const snap = db
    .prepare("SELECT * FROM transcript_snapshots WHERE user_id = ? AND is_active = 1")
    .get(userId) as Record<string, unknown> | undefined;

  if (!snap) {
    return NextResponse.json({
      has_snapshot: false,
      effective_cgpa: null,
      effective_credits: null,
      computed_cgpa: null,
      computed_credits: null,
      is_manual_override: false,
      manual_cgpa: null,
      manual_credits: null,
      manual_override_reason: null,
      is_draft: false,
      retake_rule: settings.retake_rule,
      supple_grade_cap: settings.supple_grade_cap,
    });
  }

  const isManual = Boolean(snap.is_manual_override);
  return NextResponse.json({
    has_snapshot: true,
    snapshot_id: String(snap.id),
    effective_cgpa: isManual && snap.manual_cgpa !== null ? Number(snap.manual_cgpa) : snap.computed_cgpa,
    effective_credits:
      isManual && snap.manual_credits !== null ? Number(snap.manual_credits) : snap.computed_credits,
    computed_cgpa: snap.computed_cgpa,
    computed_credits: snap.computed_credits,
    is_manual_override: isManual,
    manual_cgpa: snap.manual_cgpa,
    manual_credits: snap.manual_credits,
    manual_override_reason: snap.manual_override_reason,
    is_draft: Boolean(snap.is_draft),
    retake_rule: settings.retake_rule,
    supple_grade_cap: settings.supple_grade_cap,
  });
}

export async function PUT(req: Request) {
  const userId = getCurrentUserId();
  const db = getDb();
  const body = (await req.json()) as {
    manual_cgpa?: number;
    manual_credits?: number | null;
    reason?: string;
  };
  if (typeof body.manual_cgpa !== "number" || body.manual_cgpa < 0 || body.manual_cgpa > 4.0) {
    return NextResponse.json({ error: "manual_cgpa must be between 0 and 4.00" }, { status: 400 });
  }
  const reason = (body.reason || "").trim();
  if (!reason) {
    return NextResponse.json({ error: "Provide a reason for the manual override" }, { status: 400 });
  }

  let snap = db
    .prepare("SELECT id FROM transcript_snapshots WHERE user_id = ? AND is_active = 1")
    .get(userId) as { id: string } | undefined;

  if (!snap) {
    const id = newId();
    db.prepare(
      `INSERT INTO transcript_snapshots (id, user_id, original_filename, is_active, status, committed_at)
       VALUES (?, ?, 'Manual CGPA Entry', 1, 'committed', datetime('now'))`
    ).run(id, userId);
    snap = { id };
  }

  db.prepare(
    `UPDATE transcript_snapshots
     SET is_manual_override = 1, manual_cgpa = ?, manual_credits = ?, manual_override_reason = ?
     WHERE id = ? AND user_id = ?`
  ).run(body.manual_cgpa, body.manual_credits ?? null, reason, snap.id, userId);

  return GET();
}

export async function DELETE() {
  const userId = getCurrentUserId();
  const db = getDb();
  db.prepare(
    `UPDATE transcript_snapshots
     SET is_manual_override = 0, manual_cgpa = NULL, manual_credits = NULL, manual_override_reason = NULL
     WHERE user_id = ? AND is_active = 1`
  ).run(userId);
  return GET();
}
