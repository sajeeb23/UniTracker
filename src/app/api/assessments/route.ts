import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/context";
import { activeCourse } from "@/lib/active";
import { getDb, newId } from "@/lib/db";

export async function GET(req: Request) {
  const userId = getCurrentUserId();
  const courseId = new URL(req.url).searchParams.get("course_id");
  const db = getDb();

  const rows = courseId
    ? (db
        .prepare(
          `SELECT a.*, c.code AS course_code FROM assessments a
           JOIN courses c ON c.id = a.course_id
           WHERE a.user_id = ? AND a.course_id = ?
           ORDER BY a.due_at IS NULL, a.due_at ASC, a.created_at DESC`
        )
        .all(userId, courseId) as Record<string, unknown>[])
    : (db
        .prepare(
          `SELECT a.*, c.code AS course_code FROM assessments a
           JOIN courses c ON c.id = a.course_id
           WHERE a.user_id = ? AND ${activeCourse("c")}
           ORDER BY a.due_at IS NULL, a.due_at ASC, a.created_at DESC`
        )
        .all(userId) as Record<string, unknown>[]);

  return NextResponse.json(rows.map((r) => ({ ...r, is_final: Boolean(r.is_final) })));
}

export async function POST(req: Request) {
  const userId = getCurrentUserId();
  const db = getDb();
  const body = (await req.json()) as Record<string, unknown>;

  const courseId = String(body.course_id || "");
  const category = String(body.category || "").trim();
  const title = String(body.title || "").trim();
  const maxScore = Number(body.max_score);
  const weight = Number(body.weight);

  if (!courseId || !category || !title || Number.isNaN(maxScore) || maxScore <= 0 || Number.isNaN(weight) || weight < 0) {
    return NextResponse.json(
      { error: "course_id, category, title, positive max_score, and non-negative weight are required" },
      { status: 400 }
    );
  }
  const course = db.prepare("SELECT id FROM courses WHERE id = ? AND user_id = ?").get(courseId, userId);
  if (!course) return NextResponse.json({ error: "Course not found" }, { status: 404 });

  const rawScore =
    body.raw_score === null || body.raw_score === undefined || body.raw_score === "" ? null : Number(body.raw_score);
  const status =
    typeof body.status === "string" && ["upcoming", "draft_ready", "submitted", "verified", "graded", "missed"].includes(body.status)
      ? body.status
      : rawScore !== null
      ? "graded"
      : "upcoming";

  const id = newId();
  db.prepare(
    `INSERT INTO assessments (id, user_id, course_id, category, title, max_score, raw_score, weight, is_final, due_at, status, draft_url, submission_url, post_mortem_tag, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    courseId,
    category,
    title,
    maxScore,
    rawScore,
    weight,
    body.is_final ? 1 : 0,
    body.due_at ? String(body.due_at) : null,
    status,
    body.draft_url ? String(body.draft_url) : null,
    body.submission_url ? String(body.submission_url) : null,
    body.post_mortem_tag ? String(body.post_mortem_tag) : null,
    body.notes ? String(body.notes) : null
  );

  const created = db
    .prepare(`SELECT a.*, c.code AS course_code FROM assessments a JOIN courses c ON c.id = a.course_id WHERE a.id = ? AND a.user_id = ?`)
    .get(id, userId) as Record<string, unknown>;
  return NextResponse.json({ ...created, is_final: Boolean(created.is_final) }, { status: 201 });
}
