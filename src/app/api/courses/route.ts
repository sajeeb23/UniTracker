import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/context";
import { activeCourse } from "@/lib/active";
import { getDb, newId } from "@/lib/db";

function mapCourse(r: Record<string, unknown>) {
  return {
    ...r,
    categories: r.categories_json ? JSON.parse(String(r.categories_json)) : null,
    is_cleared: Boolean(r.is_cleared),
    is_archived: Boolean(r.is_archived),
  };
}

export async function GET(req: Request) {
  const userId = getCurrentUserId();
  const semesterId = new URL(req.url).searchParams.get("semester_id");
  const db = getDb();

  const rows = semesterId
    ? (db
        .prepare(`SELECT * FROM courses WHERE user_id = ? AND semester_id = ? AND ${activeCourse("courses")} ORDER BY code ASC`)
        .all(userId, semesterId) as Record<string, unknown>[])
    : (db
        .prepare(`SELECT * FROM courses WHERE user_id = ? AND ${activeCourse("courses")} ORDER BY code ASC`)
        .all(userId) as Record<string, unknown>[]);

  return NextResponse.json(rows.map(mapCourse));
}

export async function POST(req: Request) {
  const userId = getCurrentUserId();
  const db = getDb();
  const body = (await req.json()) as Record<string, unknown>;

  const semesterId = String(body.semester_id || "");
  const code = String(body.code || "").trim();
  const title = String(body.title || "").trim();
  const creditHours = Number(body.credit_hours);

  if (!semesterId || !code || !title || Number.isNaN(creditHours) || creditHours <= 0) {
    return NextResponse.json(
      { error: "semester_id, code, title, and positive credit_hours are required" },
      { status: 400 }
    );
  }
  const sem = db.prepare("SELECT id FROM semesters WHERE id = ? AND user_id = ?").get(semesterId, userId);
  if (!sem) return NextResponse.json({ error: "Semester not found" }, { status: 404 });

  const type = ["theory", "lab", "project", "thesis", "supple", "retake"].includes(String(body.type))
    ? String(body.type)
    : "theory";

  const id = newId();
  db.prepare(
    `INSERT INTO courses (
      id, user_id, semester_id, code, title, credit_hours, type,
      instructor, classroom_url, target_grade, target_ca_score,
      ca_weight, final_weight, categories_json, planned_classes, max_absences
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    semesterId,
    code,
    title,
    creditHours,
    type,
    body.instructor ? String(body.instructor).trim() : null,
    body.classroom_url ? String(body.classroom_url).trim() : null,
    body.target_grade ? String(body.target_grade).trim() : null,
    body.target_ca_score === null || body.target_ca_score === undefined || body.target_ca_score === ""
      ? null
      : Number(body.target_ca_score),
    body.ca_weight === null || body.ca_weight === undefined || body.ca_weight === ""
      ? null
      : Number(body.ca_weight),
    body.final_weight === null || body.final_weight === undefined || body.final_weight === ""
      ? null
      : Number(body.final_weight),
    Array.isArray(body.categories) ? JSON.stringify(body.categories) : null,
    Number(body.planned_classes || 0),
    Number(body.max_absences || 0)
  );

  const created = db.prepare("SELECT * FROM courses WHERE id = ? AND user_id = ?").get(id, userId) as Record<string, unknown>;
  return NextResponse.json(mapCourse(created), { status: 201 });
}
