import { NextResponse } from "next/server";
import { getCurrentUserId, getUserSettings } from "@/lib/context";
import { activeCourse } from "@/lib/active";
import { getDb } from "@/lib/db";
import { getResults } from "@/lib/results";
import { computeCourseMarksSummary, findGradeForPercentage } from "@/lib/grading";
import type { Assessment, AttendanceStatus, Course, Semester } from "@/lib/types";

export async function GET() {
  const userId = getCurrentUserId();
  const settings = getUserSettings(userId);
  const db = getDb();

  const semesters = db
    .prepare("SELECT * FROM semesters WHERE user_id = ? AND is_archived = 0 ORDER BY created_at ASC")
    .all(userId) as unknown as Semester[];

  const rawCourses = db
    .prepare(`SELECT * FROM courses WHERE user_id = ? AND ${activeCourse("courses")}`)
    .all(userId) as Record<string, unknown>[];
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
    .prepare("SELECT course_id, class_date, status FROM attendance_logs WHERE user_id = ? ORDER BY class_date ASC")
    .all(userId) as Array<{ course_id: string; class_date: string; status: AttendanceStatus }>;

  const coursePerformance = courses.map((c) => {
    const cAssess = assessments.filter((a) => a.course_id === c.id);
    const cAtt = attRows.filter((r) => r.course_id === c.id);
    const s = computeCourseMarksSummary(c, cAssess, cAtt, settings);
    const caPct =
      s.graded_ca_weight > 0
        ? Math.round((s.earned_ca / s.graded_ca_weight) * 1000) / 10
        : null;
    const totalWt = s.ca_weight + s.final_weight;
    const finalPct =
      s.final_earned !== null
        ? ((s.earned_ca + s.final_earned) / Math.max(totalWt, 1)) * 100
        : caPct;
    const projGrade = finalPct !== null ? findGradeForPercentage(settings.grade_scale, finalPct) : null;

    return {
      course_id: s.course_id,
      semester_id: c.semester_id,
      code: s.code,
      title: s.title,
      type: s.type,
      credit_hours: s.credit_hours,
      is_recovery: s.is_recovery,
      ca_pct: caPct,
      earned_ca: s.earned_ca,
      ca_weight: s.ca_weight,
      graded_ca_weight: s.graded_ca_weight,
      final_weight: s.final_weight,
      attendance_pct: s.attendance_pct,
      attended: s.attended,
      missed: s.missed,
      safe_skips_left: s.safe_skips_left,
      max_absences: s.max_absences,
      status_tone: s.status_tone,
      final_status: s.final_status,
      projected_letter: projGrade?.letter ?? null,
      projected_gp: c.manual_grade_point !== null && c.manual_grade_point !== undefined ? Number(c.manual_grade_point) : projGrade?.gp ?? null,
      manual_grade_letter: c.manual_grade_letter ?? null,
      manual_grade_point: c.manual_grade_point ?? null,
    };
  });

  // Weak subjects detector (real criteria only)
  const weakSubjects = coursePerformance
    .filter(
      (c) =>
        !c.is_recovery &&
        (c.status_tone === "danger" ||
          (c.ca_pct !== null && c.ca_pct < 65) ||
          (c.attended + c.missed > 0 && c.attendance_pct < 75) ||
          (c.max_absences > 0 && c.safe_skips_left <= 0))
    )
    .map((c) => {
      const reasons: string[] = [];
      if (c.ca_pct !== null && c.ca_pct < 65) reasons.push(`Internal pace ${c.ca_pct}%`);
      if (c.attended + c.missed > 0 && c.attendance_pct < 75) reasons.push(`Attendance ${c.attendance_pct}%`);
      if (c.max_absences > 0 && c.safe_skips_left <= 0) reasons.push(`Safe skips: ${c.safe_skips_left}`);
      if (c.final_status === "unreachable") reasons.push("Target grade mathematically unreachable");
      return { ...c, reasons };
    });

  // Attendance trend grouped by date (chronological)
  const byDate = new Map<string, { date: string; attended: number; missed: number }>();
  const activeCourseIds = new Set(courses.map((c) => c.id));
  for (const r of attRows.filter((row) => activeCourseIds.has(row.course_id))) {
    if (r.status === "pending") continue;
    const item = byDate.get(r.class_date) ?? { date: r.class_date, attended: 0, missed: 0 };
    if (r.status === "attended") item.attended += 1;
    if (r.status === "missed") item.missed += 1;
    byDate.set(r.class_date, item);
  }
  const attendanceTrend = Array.from(byDate.values()).slice(-14).map((d) => ({
    ...d,
    rate: Math.round((d.attended / Math.max(d.attended + d.missed, 1)) * 100),
  }));

  // Semester comparison SGPA (from live projected/scored courses per semester)
  const liveSemComparison = semesters.map((sem) => {
    const semCourses = coursePerformance.filter((c) => c.semester_id === sem.id && !c.is_recovery);
    const totalCredits = semCourses.reduce((a, c) => a + c.credit_hours, 0);
    const graded = semCourses.filter((c) => c.manual_grade_point !== null && c.manual_grade_point !== undefined);
    const gradedCredits = graded.reduce((a, c) => a + c.credit_hours, 0);
    const sgpa =
      gradedCredits > 0
        ? Math.round((graded.reduce((a, c) => a + (c.manual_grade_point ?? 0) * c.credit_hours, 0) / gradedCredits) * 100) /
          100
        : null;
    return {
      source: "live",
      semester_id: sem.id,
      label: sem.name,
      status: sem.status,
      target_gpa: sem.target_gpa,
      total_credits: Math.round(totalCredits * 100) / 100,
      sgpa,
      course_count: semCourses.length,
      graded_course_count: graded.length,
    };
  });

  // Semester GPA from the results typed on the Results page
  const transcriptSemesters = getResults(userId)
    .semesters.filter((s) => s.sgpa !== null)
    .map((s) => ({ source: "transcript", label: s.name, total_credits: s.credits, sgpa: s.sgpa, course_count: s.courses.length }));

  // CT / assignment / lab report items (everything except finals), by status
  const activeIds = new Set(courses.map((c) => c.id));
  const taskStatus: Record<string, number> = {};
  for (const a of assessments) {
    if (a.is_final || !activeIds.has(a.course_id)) continue;
    taskStatus[a.status] = (taskStatus[a.status] ?? 0) + 1;
  }

  return NextResponse.json({
    task_status: taskStatus,
    a_plus_min: settings.grade_scale.find((g) => g.letter === "A+")?.min_mark ?? 80,
    course_performance: coursePerformance,
    weak_subjects: weakSubjects,
    attendance_trend: attendanceTrend,
    semester_comparison: liveSemComparison,
    transcript_semesters: transcriptSemesters,
    settings: {
      target_cgpa: settings.target_cgpa,
      target_total_credits: settings.target_total_credits,
      retake_rule: settings.retake_rule,
      supple_grade_cap: settings.supple_grade_cap,
    },
  });
}
