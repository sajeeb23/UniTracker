import { NextResponse } from "next/server";
import { getCurrentUserId, getUserSettings } from "@/lib/context";
import { getDb } from "@/lib/db";
import { computeCgpaFromRecords } from "@/lib/pdf-parser";

function mapRecord(rec: Record<string, unknown>) {
  return {
    ...rec,
    flags: rec.flags_json ? JSON.parse(String(rec.flags_json)) : [],
    is_manual_override: Boolean(rec.is_manual_override),
    is_duplicate_suppressed: Boolean(rec.is_duplicate_suppressed),
    is_included_in_cgpa: Boolean(rec.is_included_in_cgpa),
  };
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = getCurrentUserId();
  const db = getDb();
  const snap = db
    .prepare("SELECT * FROM transcript_snapshots WHERE id = ? AND user_id = ?")
    .get(id, userId) as Record<string, unknown> | undefined;
  if (!snap) return NextResponse.json({ error: "Snapshot not found" }, { status: 404 });

  const records = db
    .prepare("SELECT * FROM course_records WHERE snapshot_id = ? AND user_id = ?")
    .all(id, userId) as Record<string, unknown>[];

  return NextResponse.json({
    ...snap,
    is_draft: Boolean(snap.is_draft),
    is_active: Boolean(snap.is_active),
    is_manual_override: Boolean(snap.is_manual_override),
    diff_summary_json: snap.diff_summary_json ? JSON.parse(String(snap.diff_summary_json)) : {},
    parser_warnings_json: snap.parser_warnings_json ? JSON.parse(String(snap.parser_warnings_json)) : [],
    records: records.map(mapRecord),
  });
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = getCurrentUserId();
  const settings = getUserSettings(userId);
  const db = getDb();

  const snap = db
    .prepare("SELECT * FROM transcript_snapshots WHERE id = ? AND user_id = ?")
    .get(id, userId) as Record<string, unknown> | undefined;
  if (!snap) return NextResponse.json({ error: "Snapshot not found" }, { status: 404 });

  const body = (await req.json()) as {
    action?: "commit" | "update_record";
    overwrite_manual_overrides?: boolean;
    record_id?: string;
    credit_hours?: number | null;
    letter_grade?: string | null;
    grade_point?: number | null;
    attempt_tag?: string;
    is_duplicate_suppressed?: boolean;
    override_reason?: string | null;
  };

  if (body.action === "update_record" && body.record_id) {
    const rec = db
      .prepare("SELECT id FROM course_records WHERE id = ? AND snapshot_id = ? AND user_id = ?")
      .get(body.record_id, id, userId);
    if (!rec) return NextResponse.json({ error: "Record not found" }, { status: 404 });

    const suppressed = body.is_duplicate_suppressed ? 1 : 0;
    db.prepare(
      `UPDATE course_records
       SET credit_hours = COALESCE(?, credit_hours),
           letter_grade = COALESCE(?, letter_grade),
           grade_point = COALESCE(?, grade_point),
           attempt_tag = COALESCE(?, attempt_tag),
           is_duplicate_suppressed = ?,
           is_included_in_cgpa = ?,
           is_manual_override = 1,
           override_reason = COALESCE(?, override_reason)
       WHERE id = ? AND snapshot_id = ? AND user_id = ?`
    ).run(
      body.credit_hours ?? null,
      body.letter_grade ?? null,
      body.grade_point ?? null,
      body.attempt_tag ?? null,
      suppressed,
      suppressed ? 0 : 1,
      body.override_reason ?? null,
      body.record_id,
      id,
      userId
    );
  } else if (body.action === "commit") {
    const prevSnap = db
      .prepare("SELECT * FROM transcript_snapshots WHERE user_id = ? AND is_active = 1 AND id != ?")
      .get(userId, id) as Record<string, unknown> | undefined;

    if (prevSnap) {
      if (!body.overwrite_manual_overrides) {
        // Preserve row-level manual overrides
        const prevOverrides = db
          .prepare("SELECT * FROM course_records WHERE snapshot_id = ? AND user_id = ? AND is_manual_override = 1")
          .all(String(prevSnap.id), userId) as Record<string, unknown>[];
        for (const ov of prevOverrides) {
          db.prepare(
            `UPDATE course_records
             SET credit_hours = ?, letter_grade = ?, grade_point = ?, attempt_tag = ?,
                 is_manual_override = 1, override_reason = ?
             WHERE snapshot_id = ? AND user_id = ? AND logical_course_key = ? AND is_manual_override = 0`
          ).run(
            ov.credit_hours as number | null,
            ov.letter_grade as string | null,
            ov.grade_point as number | null,
            String(ov.attempt_tag),
            ov.override_reason as string | null,
            id,
            userId,
            String(ov.logical_course_key)
          );
        }

        // Preserve snapshot-level manual CGPA override
        if (prevSnap.is_manual_override) {
          db.prepare(
            `UPDATE transcript_snapshots
             SET is_manual_override = 1, manual_cgpa = ?, manual_credits = ?, manual_override_reason = ?
             WHERE id = ? AND user_id = ?`
          ).run(
            prevSnap.manual_cgpa as number | null,
            prevSnap.manual_credits as number | null,
            prevSnap.manual_override_reason as string | null,
            id,
            userId
          );
        }
      }

      db.prepare("UPDATE transcript_snapshots SET is_active = 0, status = 'superseded' WHERE id = ? AND user_id = ?").run(
        String(prevSnap.id),
        userId
      );
    }

    db.prepare(
      "UPDATE transcript_snapshots SET is_active = 1, status = 'committed', committed_at = datetime('now') WHERE id = ? AND user_id = ?"
    ).run(id, userId);
  }

  // Recompute CGPA live for this snapshot
  const allRows = db
    .prepare("SELECT * FROM course_records WHERE snapshot_id = ? AND user_id = ?")
    .all(id, userId) as Array<{
    course_code: string;
    credit_hours: number | null;
    grade_point: number | null;
    attempt_tag: string;
    is_duplicate_suppressed: number;
    is_included_in_cgpa: number;
  }>;
  const { cgpa, credits } = computeCgpaFromRecords(
    allRows,
    settings.retake_rule,
    settings.supple_grade_cap
  );
  db.prepare("UPDATE transcript_snapshots SET computed_cgpa = ?, computed_credits = ? WHERE id = ? AND user_id = ?").run(
    cgpa,
    credits,
    id,
    userId
  );

  return GET(req, ctx);
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = getCurrentUserId();
  const db = getDb();
  db.prepare("DELETE FROM transcript_snapshots WHERE id = ? AND user_id = ?").run(id, userId);
  return NextResponse.json({ deleted: true });
}
