"use client";

import type {
  CourseMetrics,
  DashboardPayload,
  ManualNoticeItem,
  UserProfile,
} from "@unitracker/shared";

const DEMO_FLAG_KEY = "ut_demo_mode";

export function isDemoMode(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(DEMO_FLAG_KEY) === "1";
}

export function enableDemoMode(): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(DEMO_FLAG_KEY, "1");
}

export function disableDemoMode(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(DEMO_FLAG_KEY);
}

const DEMO_USER: UserProfile = {
  id: "00000000-0000-0000-0000-000000000001",
  email: "demo@unitracker.local",
  role: "student",
  student_id: "251-112-DEMO",
  full_name: "Demo Student",
  programme: "B.Sc. in CSE",
  batch: "36th",
  section: "EVE",
  timezone: "Asia/Dhaka",
  grading_policy_json: {
    retake_rule: "best_grade",
    supple_grade_cap: null,
    default_ca_weight: 60,
    default_final_weight: 40,
    default_target_ca: 55,
  },
};

const DEMO_SEMESTERS = [
  { id: "sem-31", label: "3.1", status: "active", target_gpa: 3.85, credit_cap: 15 },
  { id: "sem-32", label: "3.2", status: "planned", target_gpa: 3.85, credit_cap: 15 },
];

const DEMO_METRICS: CourseMetrics[] = [
  {
    course_id: "c-algo",
    code: "CSE-3101",
    title: "Design & Analysis of Algorithms",
    type: "theory",
    lane: "active",
    credit_hours: 3,
    ca_weight: 60,
    final_weight: 40,
    target_ca_score: 55,
    earned_ca: 48.5,
    graded_ca_weight: 50,
    pending_ca_weight: 10,
    projected_ca_pace: 58.2,
    final_earned: null,
    buffer_vs_target: -6.5,
    final_floor_a_plus: {
      target_total: 80,
      locked_needed: 31.5,
      locked_raw_needed: 31.5,
      locked_status: "reachable",
      projected_needed: 21.5,
      projected_raw_needed: 21.5,
      projected_status: "reachable",
      final_weight: 40,
    },
    final_floor_a: {
      target_total: 75,
      locked_needed: 26.5,
      locked_raw_needed: 26.5,
      locked_status: "reachable",
      projected_needed: 16.5,
      projected_raw_needed: 16.5,
      projected_status: "reachable",
      final_weight: 40,
    },
    attendance: {
      attended: 10,
      missed: 1,
      pending_logs: 0,
      held_classes: 11,
      planned_total: 14,
      attendance_pct: 90.9,
      max_absences_allowed: 3,
      safe_skips_remaining: 2,
    },
    missed_t24_draft_check: false,
    traffic_light: "safe",
    is_at_risk: false,
    risk_reasons: [],
  },
  {
    course_id: "c-dbms",
    code: "CSE-3103",
    title: "Database Management Systems",
    type: "theory",
    lane: "active",
    credit_hours: 3,
    ca_weight: 60,
    final_weight: 40,
    target_ca_score: 55,
    earned_ca: 31.0,
    graded_ca_weight: 40,
    pending_ca_weight: 20,
    projected_ca_pace: 46.5,
    final_earned: null,
    buffer_vs_target: -24.0,
    final_floor_a_plus: {
      target_total: 80,
      locked_needed: 49.0,
      locked_raw_needed: 49.0,
      locked_status: "unreachable",
      projected_needed: 29.0,
      projected_raw_needed: 29.0,
      projected_status: "reachable",
      final_weight: 40,
    },
    final_floor_a: {
      target_total: 75,
      locked_needed: 44.0,
      locked_raw_needed: 44.0,
      locked_status: "unreachable",
      projected_needed: 24.0,
      projected_raw_needed: 24.0,
      projected_status: "reachable",
      final_weight: 40,
    },
    attendance: {
      attended: 8,
      missed: 3,
      pending_logs: 1,
      held_classes: 11,
      planned_total: 14,
      attendance_pct: 72.7,
      max_absences_allowed: 3,
      safe_skips_remaining: 0,
    },
    missed_t24_draft_check: true,
    traffic_light: "danger",
    is_at_risk: true,
    risk_reasons: ["Missed T-24h draft check", "0 safe skips remaining"],
  },
  {
    course_id: "c-oslab",
    code: "CSE-3104",
    title: "Operating Systems Lab",
    type: "lab",
    lane: "active",
    credit_hours: 1.5,
    ca_weight: 60,
    final_weight: 40,
    target_ca_score: 52,
    earned_ca: 42.0,
    graded_ca_weight: 45,
    pending_ca_weight: 15,
    projected_ca_pace: 56.0,
    final_earned: null,
    buffer_vs_target: -10.0,
    final_floor_a_plus: {
      target_total: 80,
      locked_needed: 38.0,
      locked_raw_needed: 38.0,
      locked_status: "reachable",
      projected_needed: 23.0,
      projected_raw_needed: 23.0,
      projected_status: "reachable",
      final_weight: 40,
    },
    final_floor_a: {
      target_total: 75,
      locked_needed: 33.0,
      locked_raw_needed: 33.0,
      locked_status: "reachable",
      projected_needed: 18.0,
      projected_raw_needed: 18.0,
      projected_status: "reachable",
      final_weight: 40,
    },
    attendance: {
      attended: 9,
      missed: 0,
      pending_logs: 0,
      held_classes: 9,
      planned_total: 12,
      attendance_pct: 100.0,
      max_absences_allowed: 2,
      safe_skips_remaining: 2,
    },
    missed_t24_draft_check: false,
    traffic_light: "watch",
    is_at_risk: false,
    risk_reasons: ["1 unverified notice(s)"],
  },
];

const DEMO_RECOVERY: CourseMetrics[] = [
  {
    ...DEMO_METRICS[0],
    course_id: "c-supple",
    code: "MATH-2103",
    title: "Linear Algebra (Supple)",
    type: "supple",
    lane: "recovery",
    earned_ca: 0,
    is_cleared: false,
    traffic_light: "watch",
    is_at_risk: false,
    risk_reasons: ["Supple clearance pending"],
  },
];

let demoNotices: ManualNoticeItem[] = [
  {
    id: "n-1",
    source_type: "whatsapp",
    raw_text: "CSE-3104 Lab Report 4 due Friday 9:00 PM, 10 marks. Upload PDF on Classroom.",
    parsed_json: {
      course: "CSE-3104",
      type: "lab_report",
      title: "Lab Report 4",
      date: new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10),
      time: "21:00",
      due_at: new Date(Date.now() + 2 * 86400_000).toISOString(),
      marks: 10,
      link: "https://classroom.google.com",
    },
    parser_engine: "regex_fallback",
    parser_confidence: 0.9,
    verification_status: "pending_review",
    matched_course_id: "c-oslab",
    created_at: new Date().toISOString(),
  },
];

let demoPendingAtt = [
  {
    log_id: "att-1",
    slot_id: "slot-1",
    course_code: "CSE-3103",
    class_date: new Date().toISOString().slice(0, 10),
    start_time: "18:30",
    end_time: "20:00",
  },
];

let demoOverride = {
  is_manual_override: true,
  manual_cgpa: 3.68,
  manual_credits: 72,
  manual_override_reason: "Matches dept portal before draft PDF update",
};

const DEMO_SLOTS = [
  {
    id: "slot-1",
    course_id: "c-algo",
    course_code: "CSE-3101",
    course_title: "Design & Analysis of Algorithms",
    day_of_week: 2,
    start_time: "18:30:00",
    end_time: "20:00:00",
    is_lab: false,
    delivery_mode: "online",
    room_location: null,
    meet_url: "https://meet.google.com/abc-defg-hij",
    backup_url: "https://meet.google.com/xyz-uvwx-rst",
    verified_at: new Date().toISOString(),
    is_active: true,
  },
  {
    id: "slot-2",
    course_id: "c-oslab",
    course_code: "CSE-3104",
    course_title: "Operating Systems Lab",
    day_of_week: 5,
    start_time: "09:00:00",
    end_time: "12:00:00",
    is_lab: true,
    delivery_mode: "physical",
    room_location: "Lab 402, Academic Building B",
    meet_url: null,
    backup_url: null,
    verified_at: new Date().toISOString(),
    is_active: true,
  },
];

const DEMO_ASSESSMENTS = [
  {
    id: "a-1",
    course_id: "c-algo",
    category: "ct",
    title: "CT-1: Divide & Conquer",
    raw_score: 18,
    max_score: 20,
    weight: 10,
    status: "graded",
    due_at: null,
    draft_url: null,
    draft_checked_at: null,
    post_mortem_tag: "time_management",
  },
  {
    id: "a-2",
    course_id: "c-dbms",
    category: "assignment",
    title: "Normalization & ER Diagram Assignment",
    raw_score: null,
    max_score: 20,
    weight: 15,
    status: "upcoming",
    due_at: new Date(Date.now() + 9 * 3600_000).toISOString(),
    draft_url: null,
    draft_checked_at: null,
    post_mortem_tag: null,
  },
  {
    id: "a-3",
    course_id: "c-algo",
    category: "quiz",
    title: "Quiz-2: Greedy Algorithms",
    raw_score: null,
    max_score: 10,
    weight: 10,
    status: "upcoming",
    due_at: new Date(Date.now() - 3 * 3600_000).toISOString(),
    draft_url: null,
    draft_checked_at: null,
    post_mortem_tag: null,
  },
];

const DEMO_SNAPSHOT = {
  id: "snap-1",
  original_filename: "Draft_Academic_Record_36th_CSE.pdf",
  status: "parsed_pending_review",
  is_active: true,
  is_draft: true,
  draft_disclaimer_text: "DRAFT ACADEMIC RECORD — Unverified copy for student reference only.",
  computed_cgpa: 3.61,
  computed_credits: 72,
  manual_cgpa: demoOverride.manual_cgpa,
  is_manual_override: demoOverride.is_manual_override,
  imported_at: new Date().toISOString(),
  page_count: 2,
  diff_summary_json: {
    new_courses_count: 4,
    changed_grades_count: 1,
    cleared_supples_count: 1,
    preserved_manual_overrides_count: 1,
    cgpa_delta: 0.09,
  },
  records: [
    {
      id: "r-1",
      semester_label: "2.2",
      course_code: "CSE-2201",
      course_title: "Data Structures",
      credit_hours: 3,
      raw_status_marker: "clear(S)",
      attempt_tag: "clear_supple",
      letter_grade: "B+",
      grade_point: 3.25,
      flags_json: ["marker_clear_supple"],
      is_manual_override: false,
      is_duplicate_suppressed: false,
    },
    {
      id: "r-2",
      semester_label: "2.2",
      course_code: "MATH-2103",
      course_title: "Linear Algebra",
      credit_hours: 3,
      raw_status_marker: "F*(S)",
      attempt_tag: "supple",
      letter_grade: "F",
      grade_point: 0,
      flags_json: ["marker_supple"],
      is_manual_override: false,
      is_duplicate_suppressed: false,
    },
    {
      id: "r-3",
      semester_label: "3.1",
      course_code: "CSE-3102",
      course_title: "Algorithms Lab",
      credit_hours: null,
      raw_status_marker: null,
      attempt_tag: "regular",
      letter_grade: "A",
      grade_point: 3.75,
      flags_json: ["missing_ch", "shifted_columns"],
      is_manual_override: false,
      is_duplicate_suppressed: false,
    },
    {
      id: "r-4",
      semester_label: "3.1",
      course_code: "CSE-3101",
      course_title: "Design & Analysis of Algorithms",
      credit_hours: 3,
      raw_status_marker: null,
      attempt_tag: "regular",
      letter_grade: "A+",
      grade_point: 4.0,
      flags_json: ["duplicate_row"],
      is_manual_override: false,
      is_duplicate_suppressed: true,
    },
    {
      id: "r-5",
      semester_label: "3.1",
      course_code: "CSE-3101",
      course_title: "Design & Analysis of Algorithms",
      credit_hours: 3,
      raw_status_marker: null,
      attempt_tag: "regular",
      letter_grade: "A+",
      grade_point: 4.0,
      flags_json: ["duplicate_row"],
      is_manual_override: true,
      is_duplicate_suppressed: false,
    },
  ],
};

export function handleDemoRequest<T>(method: string, path: string, body?: unknown): T {
  const cleanPath = path.split("?")[0];

  if (cleanPath === "/me") return DEMO_USER as T;
  if (cleanPath === "/dashboard") {
    const payload: DashboardPayload = {
      server_time: new Date().toISOString(),
      timezone: "Asia/Dhaka",
      hero_class: {
        slot_id: "slot-1",
        course_id: "c-algo",
        course_code: "CSE-3101",
        course_title: "Design & Analysis of Algorithms",
        instructor_name: "Dr. Rahman",
        is_lab: false,
        delivery_mode: "online",
        badge: "Theory (Online)",
        room_location: null,
        meet_url: "https://meet.google.com/abc-defg-hij",
        backup_url: "https://meet.google.com/xyz-uvwx-rst",
        verified_at: new Date().toISOString(),
        link_stale: false,
        class_date: new Date().toISOString().slice(0, 10),
        start_time: "18:30",
        end_time: "20:00",
        start_utc: new Date(Date.now() + 12 * 60_000).toISOString(),
        end_utc: new Date(Date.now() + 102 * 60_000).toISOString(),
        minutes_until_start: 12,
        is_live: false,
        is_urgent: true,
      },
      command_grid: DEMO_METRICS,
      recovery_queue: DEMO_RECOVERY,
      action_queue: {
        overdue: [
          {
            id: "a-3",
            course_id: "c-algo",
            course_code: "CSE-3101",
            category: "quiz",
            title: "Quiz-2: Greedy Algorithms",
            weight: 10,
            status: "upcoming",
            due_at: new Date(Date.now() - 3 * 3600_000).toISOString(),
            draft_url: null,
            draft_checked_at: null,
            classroom_url: null,
          },
        ],
        due_48h: [
          {
            id: "a-2",
            course_id: "c-dbms",
            course_code: "CSE-3103",
            category: "assignment",
            title: "Normalization & ER Diagram Assignment",
            weight: 15,
            status: "upcoming",
            due_at: new Date(Date.now() + 9 * 3600_000).toISOString(),
            draft_url: null,
            draft_checked_at: null,
            classroom_url: null,
          },
        ],
        unverified_notices: demoNotices,
      },
      pending_attendance_count: demoPendingAtt.length,
      at_risk_count: 1,
      cgpa_summary: {
        snapshot_id: "snap-1",
        effective_cgpa: demoOverride.is_manual_override ? demoOverride.manual_cgpa : 3.61,
        effective_credits: demoOverride.manual_credits,
        computed_cgpa: 3.61,
        is_manual_override: demoOverride.is_manual_override,
        manual_override_reason: demoOverride.manual_override_reason,
        is_draft: true,
      },
    };
    return payload as T;
  }

  if (cleanPath === "/semesters") return DEMO_SEMESTERS as T;
  if (cleanPath === "/courses") {
    return [...DEMO_METRICS, ...DEMO_RECOVERY].map((m) => ({
      id: m.course_id,
      semester_id: "sem-31",
      code: m.code,
      title: m.title,
      credit_hours: m.credit_hours,
      type: m.type,
      lane: m.lane,
      is_cleared: Boolean(m.is_cleared),
      classroom_url: "https://classroom.google.com",
      metrics: m,
    })) as T;
  }
  if (cleanPath.startsWith("/courses/")) {
    const id = cleanPath.split("/")[2];
    const found = [...DEMO_METRICS, ...DEMO_RECOVERY].find((m) => m.course_id === id) || DEMO_METRICS[0];
    return {
      id: found.course_id,
      code: found.code,
      title: found.title,
      credit_hours: found.credit_hours,
      classroom_url: "https://classroom.google.com",
      metrics: found,
    } as T;
  }
  if (cleanPath === "/assessments") {
    const q = path.includes("course_id=") ? path.split("course_id=")[1].split("&")[0] : null;
    return (q ? DEMO_ASSESSMENTS.filter((a) => a.course_id === q) : DEMO_ASSESSMENTS) as T;
  }
  if (cleanPath === "/routine-slots") return DEMO_SLOTS as T;
  if (cleanPath === "/attendance/pending") return demoPendingAtt as T;
  if (cleanPath === "/attendance/log" && method === "POST") {
    demoPendingAtt = [];
    return { ok: true } as T;
  }
  if (cleanPath === "/notices") return demoNotices as T;
  if (cleanPath === "/notices/parse" && method === "POST") {
    const raw = (body as { raw_text?: string; source_type?: string })?.raw_text || "";
    const item: ManualNoticeItem = {
      id: `n-${Date.now()}`,
      source_type: (body as { source_type?: string })?.source_type || "whatsapp",
      raw_text: raw,
      parsed_json: {
        course: (raw.match(/[A-Z]{2,5}-?\d{3,4}/i)?.[0] || "CSE-3101").toUpperCase(),
        type: "assignment",
        title: raw.slice(0, 60),
        date: new Date(Date.now() + 86400_000).toISOString().slice(0, 10),
        time: "21:00",
        marks: 10,
      },
      parser_confidence: 0.82,
      verification_status: "pending_review",
      matched_course_id: "c-algo",
      created_at: new Date().toISOString(),
    };
    demoNotices = [item, ...demoNotices];
    return item as T;
  }
  if (cleanPath.endsWith("/dismiss") || cleanPath.endsWith("/confirm")) {
    const nid = cleanPath.split("/")[2];
    demoNotices = demoNotices.filter((n) => n.id !== nid);
    return { ok: true } as T;
  }
  if (cleanPath === "/integrations/classroom/status") {
    return {
      connected: false,
      sync_status: "restricted",
      last_error: "Demo Mode: Workspace OAuth fallback active — paste notices below.",
      fallback_active: true,
    } as T;
  }
  if (cleanPath === "/integrations/classroom/sync") {
    return { message: "Demo Mode: connect Docker backend + Google OAuth to sync live Classroom items." } as T;
  }
  if (cleanPath === "/transcripts/cgpa/summary") {
    return {
      has_snapshot: true,
      snapshot_id: "snap-1",
      effective_cgpa: demoOverride.is_manual_override ? demoOverride.manual_cgpa : 3.61,
      effective_credits: demoOverride.manual_credits,
      computed_cgpa: 3.61,
      computed_credits: 72,
      is_manual_override: demoOverride.is_manual_override,
      manual_cgpa: demoOverride.manual_cgpa,
      manual_credits: demoOverride.manual_credits,
      manual_override_reason: demoOverride.manual_override_reason,
      is_draft: true,
      retake_rule: "best_grade",
    } as T;
  }
  if (cleanPath === "/transcripts/cgpa/override" && method === "PUT") {
    const b = body as { manual_cgpa: number; manual_credits?: number; reason: string };
    demoOverride = {
      is_manual_override: true,
      manual_cgpa: b.manual_cgpa,
      manual_credits: b.manual_credits ?? 72,
      manual_override_reason: b.reason,
    };
    return handleDemoRequest<T>("GET", "/transcripts/cgpa/summary");
  }
  if (cleanPath === "/transcripts/cgpa/override" && method === "DELETE") {
    demoOverride = { ...demoOverride, is_manual_override: false };
    return handleDemoRequest<T>("GET", "/transcripts/cgpa/summary");
  }
  if (cleanPath === "/transcripts/snapshots") return [DEMO_SNAPSHOT] as T;
  if (cleanPath.startsWith("/transcripts/snapshots/")) return DEMO_SNAPSHOT as T;
  if (cleanPath === "/batches") {
    return [
      {
        id: "b-1",
        join_code: "36th-CSE-EVE-A",
        name: "36th Batch CSE Evening (Sec A)",
        programme: "B.Sc. in CSE",
        batch: "36th",
        section: "EVE-A",
      },
    ] as T;
  }
  if (cleanPath === "/reminders/rules") {
    return [
      { id: "r1", entity_type: "routine_slot", stage: "class_t_minus_15m", offset_minutes: -15, max_snoozes: 2, snooze_duration_min: 5, priority: "critical", is_enabled: true },
      { id: "r2", entity_type: "assessment", stage: "due_t_minus_72h", offset_minutes: -4320, max_snoozes: 0, snooze_duration_min: 0, priority: "normal", is_enabled: true },
      { id: "r3", entity_type: "assessment", stage: "due_t_minus_24h", offset_minutes: -1440, max_snoozes: 0, snooze_duration_min: 0, priority: "high", is_enabled: true },
      { id: "r4", entity_type: "assessment", stage: "due_t_minus_6h", offset_minutes: -360, max_snoozes: 0, snooze_duration_min: 0, priority: "critical", is_enabled: true },
      { id: "r5", entity_type: "assessment", stage: "due_t_minus_2h", offset_minutes: -120, max_snoozes: 0, snooze_duration_min: 0, priority: "critical", is_enabled: true },
      { id: "r6", entity_type: "attendance_gate", stage: "attendance_end_plus_5m", offset_minutes: 5, max_snoozes: 0, snooze_duration_min: 0, priority: "high", is_enabled: true },
    ] as T;
  }
  if (cleanPath === "/notifications/test") {
    return { sent: 0, message: "Demo Mode: start backend + configure VAPID/FCM to send live push alerts." } as T;
  }
  if (cleanPath === "/auth/logout") return undefined as T;

  return { ok: true } as T;
}
