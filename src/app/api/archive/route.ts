import { NextResponse } from "next/server";
import { getCurrentUserId, getUserSettings } from "@/lib/context";
import { getDb, newId } from "@/lib/db";
import { activeSnapshotId, FAILED, getResults, gradeOptions, syncCgpa } from "@/lib/results";

export const dynamic = "force-dynamic";

export async function GET() {
  const userId = await getCurrentUserId();
  const db = await getDb();

  const semesters = await db
    .prepare("SELECT * FROM semesters WHERE user_id = ? AND is_archived = 1 ORDER BY updated_at DESC")
    .all(userId) as Record<string, unknown>[];

  const courses = await db
    .prepare(
      `SELECT c.*, s.name AS semester_name
       FROM courses c
       JOIN semesters s ON s.id = c.semester_id
       WHERE c.user_id = ? AND c.is_archived = 1
       ORDER BY c.updated_at DESC`
    )
    .all(userId) as Record<string, unknown>[];

  return NextResponse.json({
    semesters: semesters.map((s) => ({ ...s, is_archived: Boolean(s.is_archived) })),
    courses: courses.map((c) => ({
      ...c,
      is_cleared: Boolean(c.is_cleared),
      is_archived: Boolean(c.is_archived),
    })),
  });
}

export async function POST(req: Request) {
  const userId = await getCurrentUserId();
  const db = await getDb();
  const body = (await req.json()) as {
    semester_id?: string;
    items?: Array<{ course_id: string; letter_grade: string }>;
  };

  const items = Array.isArray(body.items) ? body.items : [];
  if (items.length === 0 && !body.semester_id) {
    return NextResponse.json({ error: "Select at least one course or semester to archive" }, { status: 400 });
  }

  const grades = gradeOptions((await getUserSettings(userId)).grade_scale);
  const snapshotId = await activeSnapshotId(userId);
  let archivedCount = 0;

  for (const item of items) {
    const course = await db
      .prepare(
        `SELECT c.id, c.code, c.title, c.credit_hours, c.type, s.name AS semester_name
         FROM courses c
         JOIN semesters s ON s.id = c.semester_id
         WHERE c.id = ? AND c.user_id = ?`
      )
      .get(item.course_id, userId) as
      | { id: string; code: string; title: string; credit_hours: number; type: string; semester_name: string }
      | undefined;

    if (!course) continue;

    const grade = grades.find((g) => g.letter === item.letter_grade);
    if (!grade) {
      return NextResponse.json(
        { error: `Please choose a valid grade for ${course.code}` },
        { status: 400 }
      );
    }

    const gp = grade.letter === FAILED ? null : grade.gp;
    const gpXCh = gp === null ? null : Math.round(gp * Number(course.credit_hours) * 100) / 100;
    const code = course.code.trim().toUpperCase().slice(0, 32);
    const attempt = course.type === "supple" || course.type === "retake" ? course.type : "regular";

    const existingRecord = await db
      .prepare(
        `SELECT id FROM course_records
         WHERE user_id = ? AND snapshot_id = ? AND semester_label = ? AND course_code = ?`
      )
      .get(userId, snapshotId, course.semester_name, code) as { id: string } | undefined;

    if (existingRecord) {
      await db.prepare(
        `UPDATE course_records
         SET course_title = ?, credit_hours = ?, letter_grade = ?, grade_point = ?, gp_x_ch = ?,
             attempt_tag = ?, is_included_in_cgpa = 1, is_duplicate_suppressed = 0, is_manual_override = 1
         WHERE id = ? AND user_id = ?`
      ).run(course.title, course.credit_hours, grade.letter, gp, gpXCh, attempt, existingRecord.id, userId);
    } else {
      await db.prepare(
        `INSERT INTO course_records (
           id, user_id, snapshot_id, logical_course_key, semester_label, course_code,
           course_title, credit_hours, letter_grade, grade_point, gp_x_ch, attempt_tag,
           is_included_in_cgpa, is_manual_override
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`
      ).run(
        newId(),
        userId,
        snapshotId,
        `${code}::${course.semester_name}`,
        course.semester_name,
        code,
        course.title,
        course.credit_hours,
        grade.letter,
        gp,
        gpXCh,
        attempt
      );
    }

    await db.prepare(
      `UPDATE courses
       SET is_archived = 1, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    ).run(course.id, userId);

    archivedCount += 1;
  }

  if (body.semester_id) {
    await db.prepare(
      `UPDATE semesters
       SET is_archived = 1, status = 'completed', updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    ).run(body.semester_id, userId);
  }

  await syncCgpa(userId);
  const results = await getResults(userId);

  return NextResponse.json({
    archived_count: archivedCount,
    cgpa: results.cgpa,
    credits: results.credits,
    results,
  });
}

export async function PATCH(req: Request) {
  const userId = await getCurrentUserId();
  const db = await getDb();
  const body = (await req.json()) as { type?: "course" | "semester"; id?: string };

  if (!body.id || !body.type) {
    return NextResponse.json({ error: "type and id are required" }, { status: 400 });
  }

  if (body.type === "semester") {
    await db.prepare(
      `UPDATE semesters SET is_archived = 0, status = 'active', updated_at = datetime('now') WHERE id = ? AND user_id = ?`
    ).run(body.id, userId);
    await db.prepare(
      `UPDATE courses SET is_archived = 0, updated_at = datetime('now') WHERE semester_id = ? AND user_id = ?`
    ).run(body.id, userId);
  } else {
    await db.prepare(
      `UPDATE courses SET is_archived = 0, updated_at = datetime('now') WHERE id = ? AND user_id = ?`
    ).run(body.id, userId);
  }

  return NextResponse.json({ restored: true });
}
