import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/context";
import { activeCourse } from "@/lib/active";
import { getDb, newId } from "@/lib/db";

export async function GET() {
  const userId = getCurrentUserId();
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT rs.*, c.code AS course_code, c.title AS course_title, c.type AS course_type
       FROM routine_slots rs
       JOIN courses c ON c.id = rs.course_id
       WHERE rs.user_id = ? AND rs.is_active = 1 AND ${activeCourse("c")}
       ORDER BY rs.day_of_week ASC, rs.start_time ASC`
    )
    .all(userId) as Record<string, unknown>[];
  return NextResponse.json(rows.map((r) => ({ ...r, is_active: Boolean(r.is_active) })));
}

export async function POST(req: Request) {
  const userId = getCurrentUserId();
  const db = getDb();
  const body = (await req.json()) as Record<string, unknown>;

  const courseId = String(body.course_id || "");
  const dayOfWeek = Number(body.day_of_week);
  const startTime = String(body.start_time || "");
  const endTime = String(body.end_time || "");

  if (!courseId || Number.isNaN(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6 || !startTime || !endTime) {
    return NextResponse.json({ error: "course_id, day_of_week (0-6), start_time, and end_time are required" }, { status: 400 });
  }
  if (endTime <= startTime) {
    return NextResponse.json({ error: "end_time must be after start_time" }, { status: 400 });
  }
  const course = db.prepare("SELECT id FROM courses WHERE id = ? AND user_id = ?").get(courseId, userId);
  if (!course) return NextResponse.json({ error: "Course not found" }, { status: 404 });

  const mode = body.mode === "physical" ? "physical" : "online";
  const id = newId();
  const meetUrl = body.meet_url ? String(body.meet_url).trim() : null;
  db.prepare(
    `INSERT INTO routine_slots (id, user_id, course_id, day_of_week, start_time, end_time, mode, room_or_platform, meet_url, backup_url, verified_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    courseId,
    dayOfWeek,
    startTime,
    endTime,
    mode,
    body.room_or_platform ? String(body.room_or_platform).trim() : null,
    meetUrl,
    body.backup_url ? String(body.backup_url).trim() : null,
    meetUrl ? new Date().toISOString() : null
  );

  const created = db
    .prepare(
      `SELECT rs.*, c.code AS course_code, c.title AS course_title, c.type AS course_type
       FROM routine_slots rs JOIN courses c ON c.id = rs.course_id
       WHERE rs.id = ? AND rs.user_id = ?`
    )
    .get(id, userId) as Record<string, unknown>;
  return NextResponse.json({ ...created, is_active: Boolean(created.is_active) }, { status: 201 });
}
