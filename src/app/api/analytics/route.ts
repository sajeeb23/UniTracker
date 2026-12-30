import { NextResponse } from "next/server";
import { getCurrentUserId, getUserSettings } from "@/lib/context";
import { getDb } from "@/lib/db";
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
    .prepare("SELECT * FROM courses WHERE user_id = ? AND is_archived = 0")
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
  for (const r of attRows) {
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

  // Also compute historical SGPA per semester from active committed transcript snapshot
  const activeSnap = db
    .prepare("SELECT * FROM transcript_snapshots WHERE user_id = ? AND is_active = 1")
    .get(userId) as Record<string, unknown> | undefined;

  let transcriptSemesters: Array<{
    source: string;
    label: string;
    total_credits: number;
    sgpa: number | null;
    course_count: number;
  }> = [];

  if (activeSnap) {
    const recs = db
      .prepare(
        `SELECT semester_label, credit_hours, grade_point, is_duplicate_suppressed, is_included_in_cgpa
         FROM course_records WHERE user_id = ? AND snapshot_id = ?`
      )
      .all(userId, String(activeSnap.id)) as Array<{
      semester_label: string;
      credit_hours: number | null;
      grade_point: number | null;
      is_duplicate_suppressed: number;
      is_included_in_cgpa: number;
    }>;

    const semBuckets = new Map<string, { ch: number; pts: number; count: number }>();
    for (const r of recs) {
      if (r.is_duplicate_suppressed || !r.is_included_in_cgpa || !r.credit_hours || r.grade_point === null) {
        continue;
      }
      const b = semBuckets.get(r.semester_label) ?? { ch: 0, pts: 0, count: 0 };
      b.ch += r.credit_hours;
      b.pts += r.credit_hours * r.grade_point;
      b.count += 1;
      semBuckets.set(r.semester_label, b);
    }
    transcriptSemesters = Array.from(semBuckets.entries()).map(([label, b]) => ({
      source: "transcript",
      label,
      total_credits: Math.round(b.ch * 100) / 100,
      sgpa: b.ch > 0 ? Math.round((b.pts / b.ch) * 100) / 100 : null,
      course_count: b.count,
    }));
  }

  return NextResponse.json({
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
