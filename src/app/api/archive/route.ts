import { NextResponse } from "next/server";
import { getCurrentUserId, getUserSettings } from "@/lib/context";
import { getDb } from "@/lib/db";
import { activeCourse } from "@/lib/active";
import { computeCourseMarksSummary } from "@/lib/grading";
import type { Assessment, AttendanceStatus, Course, Semester } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Read-only history: archived semesters and archived courses with their marks and attendance. */
export async function GET() {
  const userId = getCurrentUserId();
  const settings = getUserSettings(userId);
  const db = getDb();

  const semesters = db
    .prepare("SELECT * FROM semesters WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId) as unknown as Semester[];
  const rows = db
    .prepare(`SELECT * FROM courses WHERE user_id = ? AND NOT (${activeCourse("courses")}) ORDER BY code ASC`)
    .all(userId) as Record<string, unknown>[];
  const assessments = db
    .prepare("SELECT * FROM assessments WHERE user_id = ? ORDER BY created_at ASC")
    .all(userId) as unknown as Assessment[];
  const attendance = db
    .prepare("SELECT course_id, status FROM attendance_logs WHERE user_id = ?")
    .all(userId) as Array<{ course_id: string; status: AttendanceStatus }>;

  const courses = rows.map((row) => {
    const course = {
      ...(row as unknown as Course),
      categories: row.categories_json ? JSON.parse(String(row.categories_json)) : null,
    };
    const items = assessments.filter((a) => a.course_id === course.id).map((a) => ({ ...a, is_final: Boolean(a.is_final) }));
    const s = computeCourseMarksSummary(course, items, attendance.filter((a) => a.course_id === course.id), settings);
    return {
      id: course.id,
      semester_id: course.semester_id,
      code: course.code,
      title: course.title,
      credit_hours: course.credit_hours,
      earned_ca: s.earned_ca,
      ca_weight: s.ca_weight,
      attended: s.attended,
      missed: s.missed,
      assessments: items.map((a) => ({ id: a.id, title: a.title, category: a.category, raw_score: a.raw_score, max_score: a.max_score })),
    };
  });

  return NextResponse.json({
    semesters: semesters
      .map((s) => ({
        id: s.id,
        name: s.name,
        status: s.status,
        is_archived: Boolean(s.is_archived),
        courses: courses.filter((c) => c.semester_id === s.id),
      }))
      .filter((s) => s.is_archived || s.courses.length > 0),
  });
}
