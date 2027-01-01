import { NextResponse } from "next/server";
import { getCurrentUserId, getUserSettings } from "@/lib/context";
import { getDb } from "@/lib/db";
import { syncCgpa } from "@/lib/results";
import { computeCourseMarksSummary, findNextClass, getTodayInTimezone } from "@/lib/grading";
import type {
  Assessment,
  AttendanceStatus,
  Course,
  DashboardResponse,
  ManualNotice,
  RoutineSlot,
  Semester,
} from "@/lib/types";

export async function GET(req: Request) {
  const userId = await getCurrentUserId();
  const db = await getDb();
  const settings = await getUserSettings(userId);
  const { date: todayDate, weekday: todayWeekday } = getTodayInTimezone(settings.timezone);
  const reqDate = new URL(req.url).searchParams.get("date");
  const isValidDate = reqDate && /^\d{4}-\d{2}-\d{2}$/.test(reqDate);
  const selectedDate = isValidDate ? reqDate : todayDate;
  const selectedWeekday = isValidDate ? new Date(`${reqDate}T00:00:00Z`).getUTCDay() : todayWeekday;

  const semesters = await db
    .prepare(
      `SELECT * FROM semesters WHERE user_id = ? AND is_archived = 0
       ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'planned' THEN 1 ELSE 2 END, created_at DESC`
    )
    .all(userId) as unknown as Semester[];

  const activeSemester = semesters.find((s) => s.status === "active") ?? semesters[0] ?? null;

  const rawCourses = await db
    .prepare("SELECT * FROM courses WHERE user_id = ? AND is_archived = 0 ORDER BY code ASC")
    .all(userId) as Record<string, unknown>[];

  const courses: Course[] = rawCourses.map((r) => ({
    ...(r as unknown as Course),
    categories: r.categories_json ? JSON.parse(String(r.categories_json)) : null,
    is_cleared: Boolean(r.is_cleared),
    is_archived: Boolean(r.is_archived),
  }));

  const rawAssessments = await db
    .prepare(
      `SELECT a.*, c.code AS course_code FROM assessments a
       JOIN courses c ON c.id = a.course_id
       WHERE a.user_id = ? ORDER BY a.due_at IS NULL, a.due_at ASC`
    )
    .all(userId) as Record<string, unknown>[];

  const assessments: Assessment[] = rawAssessments.map((r) => ({
    ...(r as unknown as Assessment),
    is_final: Boolean(r.is_final),
  }));

  const attendanceRows = await db
    .prepare("SELECT course_id, slot_id, class_date, status FROM attendance_logs WHERE user_id = ?")
    .all(userId) as Array<{
    course_id: string;
    slot_id: string;
    class_date: string;
    status: AttendanceStatus;
  }>;

  const attByCourse = new Map<string, Array<{ status: AttendanceStatus }>>();
  const todayAttBySlot = new Map<string, AttendanceStatus>();
  let totalAttended = 0;
  let totalMissed = 0;
  for (const row of attendanceRows) {
    const arr = attByCourse.get(row.course_id) ?? [];
    arr.push({ status: row.status });
    attByCourse.set(row.course_id, arr);
    if (row.status === "attended") totalAttended += 1;
    if (row.status === "missed") totalMissed += 1;
    if (row.class_date === selectedDate) {
      todayAttBySlot.set(row.slot_id, row.status);
    }
  }

  const assessmentsByCourse = new Map<string, Assessment[]>();
  for (const a of assessments) {
    const arr = assessmentsByCourse.get(a.course_id) ?? [];
    arr.push(a);
    assessmentsByCourse.set(a.course_id, arr);
  }

  const summaries = courses.map((c) =>
    computeCourseMarksSummary(
      c,
      assessmentsByCourse.get(c.id) ?? [],
      attByCourse.get(c.id) ?? [],
      settings
    )
  );
  const summaryByCourse = new Map(summaries.map((s) => [s.course_id, s]));

  const recoveryCourses = summaries.filter((s) => s.is_recovery);
  const marksTable = summaries.filter((s) => {
    if (s.is_recovery) return false;
    if (!activeSemester) return true;
    const raw = courses.find((c) => c.id === s.course_id);
    return raw?.semester_id === activeSemester.id;
  });

  const allSlotsRaw = await db
    .prepare(
      `SELECT rs.*, c.code AS course_code, c.title AS course_title, c.type AS course_type
       FROM routine_slots rs
       JOIN courses c ON c.id = rs.course_id
       WHERE rs.user_id = ? AND rs.is_active = 1
       ORDER BY rs.day_of_week ASC, rs.start_time ASC`
    )
    .all(userId) as unknown as RoutineSlot[];

  const allSlots: RoutineSlot[] = allSlotsRaw.map((s) => ({
    ...s,
    is_active: Boolean(s.is_active),
    today_attendance: todayAttBySlot.get(s.id) ?? null,
    safe_skips_left: summaryByCourse.get(s.course_id)?.safe_skips_left ?? 0,
  }));

  const todaySlots = allSlots.filter((s) => Number(s.day_of_week) === selectedWeekday);
  const nextClass = findNextClass(allSlots, todayDate, todayWeekday, settings.timezone);

  const nowIso = new Date().toISOString();
  const incomplete = assessments.filter(
    (a) => !["submitted", "verified", "graded"].includes(a.status)
  );
  const overdueCount = incomplete.filter((a) => a.due_at && a.due_at < nowIso).length;
  const nextDeadlines = incomplete
    .sort((a, b) => {
      if (!a.due_at && !b.due_at) return 0;
      if (!a.due_at) return 1;
      if (!b.due_at) return -1;
      return a.due_at.localeCompare(b.due_at);
    })
    .slice(0, 5);

  const pendingNotices = await db
    .prepare(
      `SELECT mn.*, c.code AS course_code FROM manual_notices mn
       LEFT JOIN courses c ON c.id = mn.course_id
       WHERE mn.user_id = ? AND mn.status = 'needs_confirmation'
       ORDER BY mn.created_at DESC LIMIT 8`
    )
    .all(userId) as unknown as ManualNotice[];

  // Real attendance overview
  const totalHeld = totalAttended + totalMissed;
  const overallPct = totalHeld > 0 ? Math.round((totalAttended / totalHeld) * 1000) / 10 : 100;
  const atRiskCourses = marksTable.filter(
    (c) => c.status_tone === "danger" || (c.max_absences > 0 && c.safe_skips_left <= 0)
  ).length;

  // Real academic performance + CGPA + target planner
  const gradedSummaries = marksTable.filter((c) => c.graded_ca_weight > 0);
  const avgCaPct =
    gradedSummaries.length > 0
      ? Math.round(
          (gradedSummaries.reduce((acc, c) => acc + c.earned_ca / Math.max(c.graded_ca_weight, 0.0001), 0) /
            gradedSummaries.length) *
            1000
        ) / 10
      : null;

  await syncCgpa(userId);
  const snap = await db
    .prepare("SELECT * FROM transcript_snapshots WHERE user_id = ? AND is_active = 1")
    .get(userId) as Record<string, unknown> | undefined;
  const isManualOverride = Boolean(snap?.is_manual_override);
  const effectiveCgpa = snap
    ? isManualOverride && snap.manual_cgpa !== null
      ? Number(snap.manual_cgpa)
      : snap.computed_cgpa !== null
      ? Number(snap.computed_cgpa)
      : null
    : null;
  const effectiveCredits = snap
    ? isManualOverride && snap.manual_credits !== null
      ? Number(snap.manual_credits)
      : snap.computed_credits !== null
      ? Number(snap.computed_credits)
      : null
    : null;

  const activeCredits = Math.round(marksTable.reduce((sum, c) => sum + c.credit_hours, 0) * 100) / 100;

  let requiredGpaRemaining: number | null = null;
  if (
    settings.target_cgpa !== null &&
    settings.target_total_credits !== null &&
    effectiveCgpa !== null &&
    effectiveCredits !== null &&
    settings.target_total_credits > effectiveCredits
  ) {
    const remaining = settings.target_total_credits - effectiveCredits;
    requiredGpaRemaining =
      Math.round(
        ((settings.target_cgpa * settings.target_total_credits - effectiveCgpa * effectiveCredits) / remaining) * 100
      ) / 100;
  }

  const unreadAlerts =
    ((
      await db
        .prepare(
          "SELECT COUNT(*) AS c FROM notification_logs WHERE user_id = ? AND state IN ('scheduled','snoozed')"
        )
        .get(userId) as { c: number }
    )?.c || 0) + pendingNotices.length;

  const response: DashboardResponse = {
    needs_onboarding: courses.length === 0,
    today_date: selectedDate,
    today_weekday: selectedWeekday,
    timezone: settings.timezone,
    settings,
    active_semester: activeSemester ? { ...activeSemester, is_archived: Boolean(activeSemester.is_archived) } : null,
    today_slots: todaySlots,
    next_class: nextClass,
    marks_table: marksTable,
    recovery_courses: recoveryCourses,
    next_deadlines: nextDeadlines,
    pending_notices: pendingNotices,
    attendance_overview: {
      total_attended: totalAttended,
      total_missed: totalMissed,
      total_held: totalHeld,
      overall_pct: overallPct,
      at_risk_courses: atRiskCourses,
    },
    academic_performance: {
      avg_ca_pct: avgCaPct,
      effective_cgpa: effectiveCgpa,
      effective_credits: effectiveCredits,
      is_manual_override: isManualOverride,
      active_credits: activeCredits,
      target_cgpa: settings.target_cgpa,
      required_gpa_remaining: requiredGpaRemaining,
    },
    counts: {
      semesters: semesters.length,
      courses: courses.length,
      slots: allSlots.length,
      overdue: overdueCount,
      unread_alerts: unreadAlerts,
    },
  };

  return NextResponse.json(response);
}
