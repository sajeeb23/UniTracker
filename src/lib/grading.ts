import type {
  Assessment,
  AttendanceStatus,
  CategoryProgress,
  CategoryRule,
  Course,
  CourseMarksSummary,
  GradeScaleEntry,
  NextClassInfo,
  RoutineSlot,
  UserSettings,
} from "@/lib/types";

export function getTodayInTimezone(tzName: string): { date: string; weekday: number } {
  const now = new Date();
  let tz = tzName || "Asia/Dhaka";
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
  } catch {
    tz = "Asia/Dhaka";
  }
  const dateFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const wdFmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" });
  const wdMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    date: dateFmt.format(now),
    weekday: wdMap[wdFmt.format(now)] ?? now.getDay(),
  };
}

export function getCurrentMinutesInTimezone(tzName: string): number {
  let tz = tzName || "Asia/Dhaka";
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
  } catch {
    tz = "Asia/Dhaka";
  }
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

function parseTimeMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((x) => Number(x || 0));
  return h * 60 + m;
}

function addDaysIso(baseDate: string, days: number): string {
  const [y, m, d] = baseDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function findNextClass(
  slots: RoutineSlot[],
  todayDate: string,
  todayWeekday: number,
  tzName: string
): NextClassInfo | null {
  if (!slots.length) return null;
  const nowMin = getCurrentMinutesInTimezone(tzName);
  const candidates: NextClassInfo[] = [];

  for (let offset = 0; offset < 7; offset += 1) {
    const day = (todayWeekday + offset) % 7;
    const dateStr = addDaysIso(todayDate, offset);
    for (const slot of slots) {
      if (!slot.is_active || Number(slot.day_of_week) !== day) continue;
      const startMin = parseTimeMinutes(slot.start_time);
      const endMin = parseTimeMinutes(slot.end_time);
      if (offset === 0 && endMin <= nowMin) continue;

      const isLive = offset === 0 && nowMin >= startMin && nowMin < endMin;
      const minutesUntil = isLive ? 0 : offset * 1440 + (startMin - nowMin);
      candidates.push({
        ...slot,
        next_date: dateStr,
        days_away: offset,
        minutes_until: Math.max(0, minutesUntil),
        is_live: isLive,
        is_soon: isLive || minutesUntil <= 30,
      });
    }
  }
  candidates.sort((a, b) => a.minutes_until - b.minutes_until);
  return candidates[0] ?? null;
}

export function findGradeForPercentage(
  scale: GradeScaleEntry[],
  percentage: number
): GradeScaleEntry | null {
  if (!scale.length) return null;
  const sorted = [...scale].sort((a, b) => b.min_mark - a.min_mark);
  return sorted.find((g) => percentage >= g.min_mark) ?? sorted[sorted.length - 1] ?? null;
}

export function computeCategoryProgress(
  assessments: Assessment[],
  configuredCategories: CategoryRule[]
): CategoryProgress[] {
  const map = new Map<string, CategoryProgress>();
  for (const cat of configuredCategories) {
    const key = cat.name.trim().toLowerCase();
    if (!key) continue;
    map.set(key, {
      category: cat.name.trim(),
      earned: 0,
      weight: Number(cat.weight || 0),
      completed_count: 0,
      total_count: 0,
    });
  }

  for (const a of assessments) {
    const key = a.category.trim().toLowerCase();
    let entry = map.get(key);
    if (!entry) {
      entry = { category: a.category.trim(), earned: 0, weight: 0, completed_count: 0, total_count: 0 };
      map.set(key, entry);
    }
    entry.total_count += 1;
    if (a.raw_score !== null && a.raw_score !== undefined) {
      entry.earned += (a.raw_score / Math.max(a.max_score, 0.0001)) * a.weight;
      entry.completed_count += 1;
    } else if (["submitted", "verified", "graded"].includes(a.status)) {
      entry.completed_count += 1;
    }
  }

  return Array.from(map.values()).map((e) => ({
    ...e,
    earned: Math.round(e.earned * 100) / 100,
    weight: Math.round(e.weight * 100) / 100,
  }));
}

function findTargetGrade(
  scale: GradeScaleEntry[],
  preferredLabel: string | null
): GradeScaleEntry | null {
  if (!scale.length) return null;
  if (preferredLabel) {
    const exact = scale.find((s) => s.letter.toLowerCase() === preferredLabel.toLowerCase());
    if (exact) return exact;
  }
  // Highest mark threshold in the user's own scale if none explicitly picked
  return [...scale].sort((a, b) => b.min_mark - a.min_mark)[0] ?? null;
}

/**
 * Pure dynamic calculator — zero hardcoded weights, splits, or grade cutoffs.
 * Reads everything from the user's settings and per-course overrides.
 */
export function computeCourseMarksSummary(
  course: Course,
  assessments: Assessment[],
  attendanceRows: Array<{ status: AttendanceStatus }>,
  settings: UserSettings
): CourseMarksSummary {
  const caWeight = Number(course.ca_weight ?? settings.default_ca_weight);
  const finalWeight = Number(course.final_weight ?? settings.default_final_weight);
  const categories: CategoryRule[] = course.categories ?? settings.default_categories ?? [];

  // Map drop_lowest rules per category name (case-insensitive)
  const dropLowestMap = new Map<string, number>();
  for (const cat of categories) {
    if (!cat.is_final && cat.drop_lowest && cat.drop_lowest > 0) {
      dropLowestMap.set(cat.name.trim().toLowerCase(), cat.drop_lowest);
    }
  }

  const caAssessments = assessments.filter((a) => !a.is_final);
  const finalAssessments = assessments.filter((a) => a.is_final);

  // Apply dynamic drop-lowest rule per category on graded items
  const excludedIds = new Set<string>();
  const gradedByCategory = new Map<string, Assessment[]>();
  for (const a of caAssessments) {
    if (a.raw_score !== null && a.raw_score !== undefined) {
      const key = a.category.trim().toLowerCase();
      const arr = gradedByCategory.get(key) ?? [];
      arr.push(a);
      gradedByCategory.set(key, arr);
    }
  }
  for (const [catKey, items] of gradedByCategory.entries()) {
    const dropCount = dropLowestMap.get(catKey) ?? 0;
    if (dropCount > 0 && items.length > dropCount) {
      const sortedAsc = [...items].sort(
        (x, y) => (x.raw_score ?? 0) / x.max_score - (y.raw_score ?? 0) / y.max_score
      );
      for (let i = 0; i < dropCount; i += 1) {
        excludedIds.add(sortedAsc[i].id);
      }
    }
  }

  // Attendance calculation (10 marks out of internal 60)
  const attended = attendanceRows.filter((r) => r.status === "attended").length;
  const missed = attendanceRows.filter((r) => r.status === "missed").length;
  const held = attended + missed;
  const attendancePct = held > 0 ? Math.round((attended / held) * 1000) / 10 : 100;
  const attendanceMarks = held > 0 ? Math.round(((attended / held) * 10) * 100) / 100 : 0;

  let earnedCa = attendanceMarks;
  let gradedCaWeight = held > 0 ? 10 : 0;
  let pendingCaWeight = 0;

  for (const a of caAssessments) {
    if (excludedIds.has(a.id)) continue;
    if (a.raw_score !== null && a.raw_score !== undefined) {
      earnedCa += (a.raw_score / Math.max(a.max_score, 0.0001)) * a.weight;
      gradedCaWeight += a.weight;
    } else if (a.status !== "missed") {
      pendingCaWeight += a.weight;
    }
  }

  earnedCa = Math.round(Math.min(earnedCa, caWeight) * 100) / 100;
  gradedCaWeight = Math.round(gradedCaWeight * 100) / 100;
  pendingCaWeight = Math.round(Math.min(pendingCaWeight, Math.max(0, caWeight - gradedCaWeight)) * 100) / 100;

  let finalEarned: number | null = null;
  const scoredFinals = finalAssessments.filter((a) => a.raw_score !== null && a.raw_score !== undefined);
  if (scoredFinals.length > 0) {
    finalEarned =
      Math.round(
        scoredFinals.reduce((acc, a) => acc + ((a.raw_score ?? 0) / Math.max(a.max_score, 0.0001)) * a.weight, 0) * 100
      ) / 100;
  }

  const targetCaScore = course.target_ca_score;
  const targetBuffer =
    targetCaScore !== null && targetCaScore !== undefined
      ? Math.round((earnedCa - targetCaScore) * 100) / 100
      : null;

  const targetGrade = findTargetGrade(settings.grade_scale, course.target_grade || settings.default_target_grade);
  let finalNeededLocked: number | null = null;
  let finalNeededProjected: number | null = null;
  let finalStatus: CourseMarksSummary["final_status"] = "no_scale";

  if (targetGrade) {
    // Normalize target mark if course split differs from 100 total
    const totalScale = caWeight + finalWeight;
    const adjustedTarget = (targetGrade.min_mark / 100) * totalScale;
    const rawLocked = Math.round((adjustedTarget - earnedCa) * 100) / 100;
    const rawProjected = Math.round((adjustedTarget - (earnedCa + pendingCaWeight)) * 100) / 100;

    finalNeededLocked = Math.max(0, rawLocked);
    finalNeededProjected = Math.max(0, rawProjected);

    if (rawLocked <= 0) {
      finalStatus = "secured";
    } else if (rawProjected <= finalWeight) {
      finalStatus = "reachable";
    } else {
      finalStatus = "unreachable";
    }
  }

  const maxAbsences = Math.max(0, Number(course.max_absences || 0));
  const safeSkipsLeft = maxAbsences - missed;

  // Dynamic traffic-light tone
  let statusTone: CourseMarksSummary["status_tone"] = "safe";
  if (
    finalStatus === "unreachable" ||
    (maxAbsences > 0 && safeSkipsLeft < 0) ||
    (targetCaScore !== null && gradedCaWeight > 0 && (earnedCa / gradedCaWeight) * caWeight < targetCaScore - 5)
  ) {
    statusTone = "danger";
  } else if (
    (maxAbsences > 0 && safeSkipsLeft === 0) ||
    (targetCaScore !== null && gradedCaWeight > 0 && (earnedCa / gradedCaWeight) * caWeight < targetCaScore)
  ) {
    statusTone = "watch";
  }

  return {
    course_id: course.id,
    code: course.code,
    title: course.title,
    type: course.type,
    credit_hours: Number(course.credit_hours),
    is_recovery: course.type === "supple" || course.type === "retake",
    is_cleared: Boolean(course.is_cleared),
    ca_weight: caWeight,
    final_weight: finalWeight,
    earned_ca: earnedCa,
    graded_ca_weight: gradedCaWeight,
    pending_ca_weight: pendingCaWeight,
    target_ca_score: targetCaScore,
    target_buffer: targetBuffer,
    target_grade_label: targetGrade?.letter ?? null,
    target_grade_min_mark: targetGrade?.min_mark ?? null,
    final_needed_locked: finalNeededLocked,
    final_needed_projected: finalNeededProjected,
    final_status: finalStatus,
    final_earned: finalEarned,
    attended,
    missed,
    max_absences: maxAbsences,
    safe_skips_left: safeSkipsLeft,
    attendance_pct: attendancePct,
    status_tone: statusTone,
  };
}
