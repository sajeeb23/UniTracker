import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getCurrentUserId, getUserSettings } from "@/lib/context";
import { getDb, newId } from "@/lib/db";
import {
  computeCgpaFromRecords,
  computeDiff,
  extractTextFromPdfBuffer,
  parseTranscriptText,
} from "@/lib/pdf-parser";

function mapSnapshot(row: Record<string, unknown>) {
  return {
    ...row,
    is_draft: Boolean(row.is_draft),
    is_active: Boolean(row.is_active),
    is_manual_override: Boolean(row.is_manual_override),
    diff_summary_json: row.diff_summary_json ? JSON.parse(String(row.diff_summary_json)) : {},
    parser_warnings_json: row.parser_warnings_json ? JSON.parse(String(row.parser_warnings_json)) : [],
  };
}

export async function GET() {
  const userId = getCurrentUserId();
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM transcript_snapshots WHERE user_id = ? ORDER BY imported_at DESC")
    .all(userId) as Record<string, unknown>[];
  return NextResponse.json(rows.map(mapSnapshot));
}

export async function POST(req: Request) {
  const userId = getCurrentUserId();
  const settings = getUserSettings(userId);
  const db = getDb();

  const contentType = req.headers.get("content-type") || "";
  const snapshotId = newId();
  let originalFilename = "pasted-transcript.txt";
  let storageKey: string | null = null;
  let rawText = "";

  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const manualText = formData.get("raw_text");

    if (file && file.size > 0) {
      const arrayBuf = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      originalFilename = file.name.slice(0, 200);

      // Private per-user path: data/users/{user_id}/imports/{snapshot_id}.pdf
      const relKey = `users/${userId}/imports/${snapshotId}.pdf`;
      const absDir = path.join(process.cwd(), "data", "users", userId, "imports");
      fs.mkdirSync(absDir, { recursive: true });
      fs.writeFileSync(path.join(absDir, `${snapshotId}.pdf`), buffer);
      storageKey = relKey;

      rawText = extractTextFromPdfBuffer(buffer);
    }
    if ((!rawText || rawText.trim().length < 10) && typeof manualText === "string" && manualText.trim()) {
      rawText = manualText.trim();
    }
  } else {
    const body = (await req.json()) as { raw_text?: string; filename?: string };
    rawText = (body.raw_text || "").trim();
    if (body.filename) originalFilename = body.filename.slice(0, 200);
  }

  if (!rawText) {
    return NextResponse.json(
      { error: "Could not extract text from PDF. If it is scanned, paste the transcript text directly." },
      { status: 400 }
    );
  }

  const parsed = parseTranscriptText(rawText, settings.grade_scale);
  const prevSnap = db
    .prepare("SELECT * FROM transcript_snapshots WHERE user_id = ? AND is_active = 1")
    .get(userId) as Record<string, unknown> | undefined;

  const { cgpa, credits } = computeCgpaFromRecords(
    parsed.rows,
    settings.retake_rule,
    settings.supple_grade_cap
  );

  let diffSummary = {};
  if (prevSnap) {
    const prevRows = db
      .prepare("SELECT * FROM course_records WHERE user_id = ? AND snapshot_id = ?")
      .all(userId, String(prevSnap.id)) as Array<{
      logical_course_key: string;
      course_code: string;
      semester_label: string;
      letter_grade: string | null;
      attempt_tag: string;
      is_manual_override: number;
      is_duplicate_suppressed: number;
    }>;
    diffSummary = computeDiff(
      parsed.rows,
      prevRows,
      cgpa,
      prevSnap.computed_cgpa === null ? null : Number(prevSnap.computed_cgpa)
    );
  }

  db.prepare(
    `INSERT INTO transcript_snapshots (
      id, user_id, file_storage_key, original_filename, is_draft, draft_disclaimer_text,
      is_active, computed_cgpa, computed_credits, previous_snapshot_id,
      diff_summary_json, parser_warnings_json, status
    ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 'pending_review')`
  ).run(
    snapshotId,
    userId,
    storageKey,
    originalFilename,
    parsed.is_draft ? 1 : 0,
    parsed.draft_disclaimer_text,
    cgpa,
    credits,
    prevSnap ? String(prevSnap.id) : null,
    JSON.stringify(diffSummary),
    JSON.stringify(parsed.warnings)
  );

  const insertRec = db.prepare(
    `INSERT INTO course_records (
      id, user_id, snapshot_id, logical_course_key, semester_label, course_code,
      course_title, credit_hours, raw_marker, attempt_tag, taken_with_batch,
      letter_grade, grade_point, gp_x_ch, flags_json, is_duplicate_suppressed, is_included_in_cgpa
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const r of parsed.rows) {
    insertRec.run(
      newId(),
      userId,
      snapshotId,
      r.logical_course_key,
      r.semester_label,
      r.course_code,
      r.course_title,
      r.credit_hours,
      r.raw_marker,
      r.attempt_tag,
      r.taken_with_batch,
      r.letter_grade,
      r.grade_point,
      r.gp_x_ch,
      JSON.stringify(r.flags),
      r.is_duplicate_suppressed ? 1 : 0,
      r.is_included_in_cgpa ? 1 : 0
    );
  }

  const created = db
    .prepare("SELECT * FROM transcript_snapshots WHERE id = ? AND user_id = ?")
    .get(snapshotId, userId) as Record<string, unknown>;
  const records = db
    .prepare("SELECT * FROM course_records WHERE snapshot_id = ? AND user_id = ?")
    .all(snapshotId, userId) as Record<string, unknown>[];

  return NextResponse.json(
    {
      ...mapSnapshot(created),
      records: records.map((rec) => ({
        ...rec,
        flags: rec.flags_json ? JSON.parse(String(rec.flags_json)) : [],
        is_manual_override: Boolean(rec.is_manual_override),
        is_duplicate_suppressed: Boolean(rec.is_duplicate_suppressed),
        is_included_in_cgpa: Boolean(rec.is_included_in_cgpa),
      })),
    },
    { status: 201 }
  );
}
