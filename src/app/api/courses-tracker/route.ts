import { NextResponse } from "next/server";
import { getCurrentUserId, getUserSettings } from "@/lib/context";
import { activeCourse } from "@/lib/active";
import { getDb } from "@/lib/db";
import {
  computeCategoryProgress,
  computeCourseMarksSummary,
  findGradeForPercentage,
} from "@/lib/grading";
import type { Assessment, AttendanceStatus, Course, CourseTrackerItem, Semester } from "@/lib/types";

export async function GET(req: Request) {
  const userId = getCurrentUserId();
  const semesterId = new URL(req.url).searchParams.get("semester_id");
  const settings = getUserSettings(userId);
  const db = getDb();

  const semesters = db
    .prepare("SELECT * FROM semesters WHERE user_id = ? AND is_archived = 0 ORDER BY created_at DESC")
    .all(userId) as unknown as Semester[];
  const semMap = new Map(semesters.map((s) => [s.id, s.name]));

  const rawCourses = semesterId
    ? (db
        .prepare(`SELECT * FROM courses WHERE user_id = ? AND semester_id = ? AND ${activeCourse("courses")} ORDER BY code ASC`)
        .all(userId, semesterId) as Record<string, unknown>[])
    : (db
        .prepare(`SELECT * FROM courses WHERE user_id = ? AND ${activeCourse("courses")} ORDER BY code ASC`)
        .all(userId) as Record<string, unknown>[]);

  const courses: Course[] = rawCourses.map((r) => ({
    ...(r as unknown as Course),
    categories: r.categories_json ? JSON.parse(String(r.categories_json)) : null,
    is_cleared: Boolean(r.is_cleared),
    is_archived: Boolean(r.is_archived),
  }));

  const rawAssessments = db
    .prepare("SELECT * FROM assessments WHERE user_id = ?")
    .all(userId) as Record<string, unknown>[];
  const assessments: Assessment[] = rawAssessments.map((r) => ({
    ...(r as unknown as Assessment),
    is_final: Boolean(r.is_final),
  }));

  const attRows = db
    .prepare("SELECT course_id, status FROM attendance_logs WHERE user_id = ?")
    .all(userId) as Array<{ course_id: string; status: AttendanceStatus }>;

  const slotCounts = db
    .prepare("SELECT course_id, COUNT(*) AS c FROM routine_slots WHERE user_id = ? AND is_active = 1 GROUP BY course_id")
    .all(userId) as Array<{ course_id: string; c: number }>;
  const slotMap = new Map(slotCounts.map((s) => [s.course_id, Number(s.c)]));

  const items: CourseTrackerItem[] = courses.map((course) => {
    const cAssess = assessments.filter((a) => a.course_id === course.id);
    const cAtt = attRows.filter((r) => r.course_id === course.id);
    const summary = computeCourseMarksSummary(course, cAssess, cAtt, settings);
    const cats = course.categories ?? settings.default_categories ?? [];
    const catProgress = computeCategoryProgress(cAssess, cats);

    const gradedAssess = cAssess.filter((a) => a.raw_score !== null && a.raw_score !== undefined).length;
    const upcomingAssess = cAssess.filter((a) => !["submitted", "verified", "graded", "missed"].includes(a.status)).length;

    let projectedLetter: string | null = null;
    let projectedGp: number | null = null;
    if (settings.grade_scale.length > 0 && summary.graded_ca_weight > 0) {
      const totalWt = summary.ca_weight + summary.final_weight;
      const pct =
        summary.final_earned !== null
          ? ((summary.earned_ca + summary.final_earned) / Math.max(totalWt, 1)) * 100
          : (summary.earned_ca / Math.max(summary.graded_ca_weight, 1)) * 100;
      const grade = findGradeForPercentage(settings.grade_scale, pct);
      projectedLetter = grade?.letter ?? null;
      projectedGp = grade?.gp ?? null;
    }

    return {
      ...summary,
      instructor: course.instructor,
      classroom_url: course.classroom_url,
      semester_id: course.semester_id,
      semester_name: semMap.get(course.semester_id) || "—",
      categories_progress: catProgress,
      total_assessments: cAssess.length,
      graded_assessments: gradedAssess,
      upcoming_assessments: upcomingAssess,
      slot_count: slotMap.get(course.id) ?? 0,
      projected_letter: projectedLetter,
      projected_gp: projectedGp,
      manual_grade_letter: course.manual_grade_letter ?? null,
      manual_grade_point: course.manual_grade_point ?? null,
    };
  });

  return NextResponse.json({
    semesters,
    settings,
    courses: items,
  });
}
