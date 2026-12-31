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
  email: "sajeeb@unitracker.local",
  role: "student",
  student_id: "251-112-003",
  full_name: "Sajeeb Sharma",
  programme: "112: B.Sc. Engineering in Computer Science and Engineering [EVE]",
  batch: "36th",
  section: "A",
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
  { id: "sem-31", label: "3:1", status: "active", target_gpa: 3.75, credit_cap: 15.5 },
  { id: "sem-32", label: "3:2", status: "planned", target_gpa: 3.75, credit_cap: 15.5 },
];

function makeCourseMetric(params: {
  course_id: string;
  code: string;
  title: string;
  type: "theory" | "lab" | "supple" | "retake";
  lane: "active" | "recovery";
  credit_hours: number;
  earned_ca: number;
  graded_ca_weight: number;
  target_ca_score?: number;
  attended?: number;
  missed?: number;
  held_classes?: number;
  planned_total?: number;
  is_at_risk?: boolean;
  risk_reasons?: string[];
}): CourseMetrics {
  const ca_weight = 60;
  const final_weight = 40;
  const target_ca_score = params.target_ca_score ?? 52;
  const pending_ca_weight = Math.max(0, ca_weight - params.graded_ca_weight);
  const projected_ca_pace =
    params.graded_ca_weight > 0
      ? Number(((params.earned_ca / params.graded_ca_weight) * ca_weight).toFixed(1))
      : 0;
  const locked_a_plus = Number((80 - params.earned_ca).toFixed(1));
  const locked_a = Number((75 - params.earned_ca).toFixed(1));
  const proj_a_plus = Number((80 - projected_ca_pace).toFixed(1));
  const proj_a = Number((75 - projected_ca_pace).toFixed(1));
  const attended = params.attended ?? 0;
  const missed = params.missed ?? 0;
  const held_classes = params.held_classes ?? attended + missed;
  const planned_total = params.planned_total ?? 14;
  const attendance_pct = held_classes > 0 ? Number(((attended / held_classes) * 100).toFixed(1)) : 100;
  const max_absences_allowed = Math.max(1, Math.floor(planned_total * 0.25));

  return {
    course_id: params.course_id,
    code: params.code,
    title: params.title,
    type: params.type,
    lane: params.lane,
    credit_hours: params.credit_hours,
    ca_weight,
    final_weight,
    target_ca_score,
    earned_ca: params.earned_ca,
    graded_ca_weight: params.graded_ca_weight,
    pending_ca_weight,
    projected_ca_pace,
    final_earned: null,
    buffer_vs_target: Number((params.earned_ca - target_ca_score).toFixed(1)),
    final_floor_a_plus: {
      target_total: 80,
      locked_needed: locked_a_plus,
      locked_raw_needed: locked_a_plus,
      locked_status: locked_a_plus <= final_weight ? "reachable" : "unreachable",
      projected_needed: proj_a_plus,
      projected_raw_needed: proj_a_plus,
      projected_status: proj_a_plus <= final_weight ? "reachable" : "unreachable",
      final_weight,
    },
    final_floor_a: {
      target_total: 75,
      locked_needed: locked_a,
      locked_raw_needed: locked_a,
      locked_status: locked_a <= final_weight ? "reachable" : "unreachable",
      projected_needed: proj_a,
      projected_raw_needed: proj_a,
      projected_status: proj_a <= final_weight ? "reachable" : "unreachable",
      final_weight,
    },
    attendance: {
      attended,
      missed,
      pending_logs: 0,
      held_classes,
      planned_total,
      attendance_pct,
      max_absences_allowed,
      safe_skips_remaining: Math.max(0, max_absences_allowed - missed),
    },
    missed_t24_draft_check: false,
    traffic_light: params.is_at_risk ? "danger" : params.lane === "recovery" ? "watch" : "safe",
    is_at_risk: Boolean(params.is_at_risk),
    risk_reasons: params.risk_reasons ?? [],
  };
}

// Current Semester 3:1 Course Offering (Total = 15.5 credits)
const DEMO_METRICS: CourseMetrics[] = [
  makeCourseMetric({
    course_id: "c-cse300",
    code: "CSE-300",
    title: "Project",
    type: "lab",
    lane: "active",
    credit_hours: 1.5,
    earned_ca: 18,
    graded_ca_weight: 20,
    target_ca_score: 52,
    attended: 4,
    missed: 0,
    planned_total: 12,
  }),
  makeCourseMetric({
    course_id: "c-cse321",
    code: "CSE-321",
    title: "Operating System",
    type: "theory",
    lane: "active",
    credit_hours: 3,
    earned_ca: 24,
    graded_ca_weight: 30,
    target_ca_score: 54,
    attended: 6,
    missed: 1,
    planned_total: 14,
  }),
  makeCourseMetric({
    course_id: "c-cse322",
    code: "CSE-322",
    title: "Operating System Lab",
    type: "lab",
    lane: "active",
    credit_hours: 1.5,
    earned_ca: 21,
    graded_ca_weight: 25,
    target_ca_score: 52,
    attended: 4,
    missed: 0,
    planned_total: 12,
  }),
  makeCourseMetric({
    course_id: "c-cse417",
    code: "CSE-417",
    title: "Software Engineering & Design Pattern",
    type: "theory",
    lane: "active",
    credit_hours: 3,
    earned_ca: 16,
    graded_ca_weight: 25,
    target_ca_score: 54,
    attended: 5,
    missed: 2,
    planned_total: 14,
    is_at_risk: true,
    risk_reasons: ["Below target CA pace"],
  }),
  makeCourseMetric({
    course_id: "c-cse418",
    code: "CSE-418",
    title: "Software Engineering & Design Pattern Lab",
    type: "lab",
    lane: "active",
    credit_hours: 1.5,
    earned_ca: 22,
    graded_ca_weight: 25,
    target_ca_score: 52,
    attended: 4,
    missed: 0,
    planned_total: 12,
  }),
  makeCourseMetric({
    course_id: "c-cse429",
    code: "CSE-429",
    title: "Technical Writing and Presentation",
    type: "theory",
    lane: "active",
    credit_hours: 2,
    earned_ca: 19,
    graded_ca_weight: 22,
    target_ca_score: 50,
    attended: 5,
    missed: 0,
    planned_total: 14,
  }),
  makeCourseMetric({
    course_id: "c-ged431",
    code: "GED-431",
    title: "Business Communication",
    type: "theory",
    lane: "active",
    credit_hours: 3,
    earned_ca: 20,
    graded_ca_weight: 25,
    target_ca_score: 52,
    attended: 6,
    missed: 0,
    planned_total: 14,
  }),
];

// Pending Supples & Retakes from Academic Record PDF
const DEMO_RECOVERY: CourseMetrics[] = [
  makeCourseMetric({
    course_id: "rec-mat112",
    code: "MAT-112",
    title: "Differential and Integral Calculus",
    type: "supple",
    lane: "recovery",
    credit_hours: 3,
    earned_ca: 0,
    graded_ca_weight: 0,
    risk_reasons: ["F*(S) — Supple pending (1:1 Spring 2025)"],
  }),
  makeCourseMetric({
    course_id: "rec-phy125",
    code: "PHY-125",
    title: "Physics II",
    type: "supple",
    lane: "recovery",
    credit_hours: 3,
    earned_ca: 0,
    graded_ca_weight: 0,
    risk_reasons: ["F*(S) — Supple pending (1:1 Spring 2025)"],
  }),
  makeCourseMetric({
    course_id: "rec-cse134",
    code: "CSE-134",
    title: "Data Structure Lab",
    type: "retake",
    lane: "recovery",
    credit_hours: 1.5,
    earned_ca: 0,
    graded_ca_weight: 0,
    risk_reasons: ["F*(R) — Retake required (1:3 Autumn 2025)"],
  }),
  makeCourseMetric({
    course_id: "rec-ged202",
    code: "GED-202",
    title: "History of Emergence of Bangladesh",
    type: "supple",
    lane: "recovery",
    credit_hours: 3,
    earned_ca: 0,
    graded_ca_weight: 0,
    risk_reasons: ["F*(S) — Supple pending (1:3 Autumn 2025)"],
  }),
  makeCourseMetric({
    course_id: "rec-mat123",
    code: "MAT-123",
    title: "Differential Equation and Laplace Transform",
    type: "supple",
    lane: "recovery",
    credit_hours: 3,
    earned_ca: 0,
    graded_ca_weight: 0,
    risk_reasons: ["F*(S) — Supple pending (1:3 Autumn 2025)"],
  }),
  makeCourseMetric({
    course_id: "rec-mat216",
    code: "MAT-216",
    title: "Geometry and Vector Analysis",
    type: "supple",
    lane: "recovery",
    credit_hours: 3,
    earned_ca: 0,
    graded_ca_weight: 0,
    risk_reasons: ["F*(S) — Supple pending (2:2 Summer 2026)"],
  }),
];

let demoNotices: ManualNoticeItem[] = [
  {
    id: "n-1",
    source_type: "whatsapp",
    raw_text: "CSE-322 Operating System Lab Report 1 due Saturday 9:00 PM, 10 marks. Upload PDF on Classroom.",
    parsed_json: {
      course: "CSE-322",
      type: "lab_report",
      title: "Lab Report 1: Process Scheduling",
      date: new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10),
      time: "21:00",
      due_at: new Date(Date.now() + 2 * 86400_000).toISOString(),
      marks: 10,
      link: "https://classroom.google.com",
    },
    parser_engine: "regex_fallback",
    parser_confidence: 0.9,
    verification_status: "pending_review",
    matched_course_id: "c-cse322",
    created_at: new Date().toISOString(),
  },
];

let demoPendingAtt: {
  log_id: string;
  slot_id: string;
  course_code: string;
  class_date: string;
  start_time: string;
  end_time: string;
}[] = [];

const demoTodayStatus: Record<string, "pending" | "attended" | "missed" | "cancelled"> = {};

function recalcCourseAttendance(course: CourseMetrics) {
  course.attendance.held_classes = Math.max(0, course.attendance.attended + course.attendance.missed);
  course.attendance.attendance_pct =
    course.attendance.held_classes > 0
      ? Number(((course.attendance.attended / course.attendance.held_classes) * 100).toFixed(1))
      : 100;
  course.attendance.safe_skips_remaining = Math.max(
    0,
    course.attendance.max_absences_allowed - course.attendance.missed
  );
}

let demoOverride = {
  is_manual_override: false,
  manual_cgpa: 2.94,
  manual_credits: 66.5,
  manual_override_reason: "Academic record PDF baseline",
};

// Evening-batch 3:1 Weekly Routine across Sun-Sat
const DEMO_SLOTS = [
  {
    id: "slot-sun-1",
    course_id: "c-cse321",
    course_code: "CSE-321",
    course_title: "Operating System",
    day_of_week: 0,
    start_time: "18:30:00",
    end_time: "20:00:00",
    is_lab: false,
    delivery_mode: "online",
    room_location: null,
    meet_url: "https://meet.google.com/cse-321-eve",
    backup_url: null,
    verified_at: new Date().toISOString(),
    is_active: true,
  },
  {
    id: "slot-mon-1",
    course_id: "c-cse417",
    course_code: "CSE-417",
    course_title: "Software Engineering & Design Pattern",
    day_of_week: 1,
    start_time: "18:30:00",
    end_time: "20:00:00",
    is_lab: false,
    delivery_mode: "online",
    room_location: null,
    meet_url: "https://meet.google.com/cse-417-eve",
    backup_url: null,
    verified_at: new Date().toISOString(),
    is_active: true,
  },
  {
    id: "slot-tue-1",
    course_id: "c-cse429",
    course_code: "CSE-429",
    course_title: "Technical Writing and Presentation",
    day_of_week: 2,
    start_time: "18:30:00",
    end_time: "20:00:00",
    is_lab: false,
    delivery_mode: "online",
    room_location: null,
    meet_url: "https://meet.google.com/cse-429-eve",
    backup_url: null,
    verified_at: new Date().toISOString(),
    is_active: true,
  },
  {
    id: "slot-wed-1",
    course_id: "c-ged431",
    course_code: "GED-431",
    course_title: "Business Communication",
    day_of_week: 3,
    start_time: "18:30:00",
    end_time: "20:00:00",
    is_lab: false,
    delivery_mode: "online",
    room_location: null,
    meet_url: "https://meet.google.com/ged-431-eve",
    backup_url: null,
    verified_at: new Date().toISOString(),
    is_active: true,
  },
  {
    id: "slot-thu-1",
    course_id: "c-cse321",
    course_code: "CSE-321",
    course_title: "Operating System",
    day_of_week: 4,
    start_time: "18:30:00",
    end_time: "20:00:00",
    is_lab: false,
    delivery_mode: "physical",
    room_location: "Room 504, Academic Building",
    meet_url: null,
    backup_url: null,
    verified_at: new Date().toISOString(),
    is_active: true,
  },
  {
    id: "slot-thu-2",
    course_id: "c-cse417",
    course_code: "CSE-417",
    course_title: "Software Engineering & Design Pattern",
    day_of_week: 4,
    start_time: "20:00:00",
    end_time: "21:30:00",
    is_lab: false,
    delivery_mode: "physical",
    room_location: "Room 504, Academic Building",
    meet_url: null,
    backup_url: null,
    verified_at: new Date().toISOString(),
    is_active: true,
  },
  {
    id: "slot-fri-1",
    course_id: "c-cse322",
    course_code: "CSE-322",
    course_title: "Operating System Lab",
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
  {
    id: "slot-fri-2",
    course_id: "c-cse418",
    course_code: "CSE-418",
    course_title: "Software Engineering & Design Pattern Lab",
    day_of_week: 5,
    start_time: "14:30:00",
    end_time: "17:30:00",
    is_lab: true,
    delivery_mode: "physical",
    room_location: "Lab 305, Academic Building B",
    meet_url: null,
    backup_url: null,
    verified_at: new Date().toISOString(),
    is_active: true,
  },
  {
    id: "slot-sat-1",
    course_id: "c-cse300",
    course_code: "CSE-300",
    course_title: "Project",
    day_of_week: 6,
    start_time: "10:00:00",
    end_time: "12:00:00",
    is_lab: true,
    delivery_mode: "physical",
    room_location: "Project Lab 401",
    meet_url: null,
    backup_url: null,
    verified_at: new Date().toISOString(),
    is_active: true,
  },
];

interface DemoAssessment {
  id: string;
  course_id: string;
  category: string;
  title: string;
  raw_score: number | null;
  predicted_score?: number | null;
  max_score: number;
  weight: number;
  status: string;
  due_at: string | null;
  draft_url: string | null;
  draft_checked_at: string | null;
  post_mortem_tag: string | null;
}

const DEMO_ASSESSMENTS: DemoAssessment[] = [
  {
    id: "a-1",
    course_id: "c-cse321",
    category: "ct",
    title: "CT-1: Process & Thread Management",
    raw_score: 17,
    predicted_score: 17,
    max_score: 20,
    weight: 10,
    status: "graded",
    due_at: null,
    draft_url: null,
    draft_checked_at: null,
    post_mortem_tag: null,
  },
  {
    id: "a-2",
    course_id: "c-cse417",
    category: "assignment",
    title: "Design Patterns Case Study (Singleton & Factory)",
    raw_score: null,
    predicted_score: 15,
    max_score: 20,
    weight: 15,
    status: "upcoming",
    due_at: new Date(Date.now() + 18 * 3600_000).toISOString(),
    draft_url: null,
    draft_checked_at: null,
    post_mortem_tag: null,
  },
  {
    id: "a-3",
    course_id: "c-cse429",
    category: "presentation",
    title: "Technical Report Proposal",
    raw_score: null,
    predicted_score: null,
    max_score: 15,
    weight: 10,
    status: "upcoming",
    due_at: new Date(Date.now() + 42 * 3600_000).toISOString(),
    draft_url: null,
    draft_checked_at: null,
    post_mortem_tag: null,
  },
];

function rec(
  id: string,
  semester_label: string,
  course_code: string,
  course_title: string,
  credit_hours: number | null,
  raw_status_marker: string | null,
  attempt_tag: string,
  letter_grade: string,
  grade_point: number,
  flags_json: string[] = [],
  is_duplicate_suppressed = false
) {
  return {
    id,
    semester_label,
    course_code,
    course_title,
    credit_hours,
    raw_status_marker,
    attempt_tag,
    letter_grade,
    grade_point,
    flags_json,
    is_manual_override: false,
    is_duplicate_suppressed,
  };
}

const DEMO_SNAPSHOT = {
  id: "snap-1",
  original_filename: "Academic_Record_251-112-003_36th_CSE_EVE.pdf",
  status: "verified",
  is_active: true,
  is_draft: true,
  draft_disclaimer_text:
    "Note: This is a draft academic record. It is not an official document without authorized seal & signature.",
  computed_cgpa: 2.94,
  computed_credits: 66.5,
  manual_cgpa: demoOverride.manual_cgpa,
  is_manual_override: demoOverride.is_manual_override,
  imported_at: new Date().toISOString(),
  page_count: 1,
  diff_summary_json: {
    new_courses_count: 35,
    changed_grades_count: 0,
    cleared_supples_count: 1,
    preserved_manual_overrides_count: 0,
    cgpa_delta: 0,
  },
  records: [
    // 1:1 Spring 2025
    rec("r-1", "1:1 Spring 2025", "CSE-125", "Discrete Mathematics", 3, null, "regular", "B", 3.0),
    rec("r-2", "1:1 Spring 2025", "CSE-127", "Basic Electrical and Electronic Engineering", 3, null, "regular", "D", 2.0),
    rec("r-3", "1:1 Spring 2025", "CSE-128", "Basic Electrical and Electronic Engineering Lab", 1.5, null, "regular", "C+", 2.5),
    rec("r-4", "1:1 Spring 2025", "ENG-114", "English I", 3, null, "regular", "A", 3.75),
    rec("r-5", "1:1 Spring 2025", "MAT-112", "Differential and Integral Calculus", null, "F*(S)", "supple", "F", 0.0, ["marker_supple", "missing_ch"]),
    rec("r-6", "1:1 Spring 2025", "PHY-125", "Physics II", null, "F*(S)", "supple", "F", 0.0, ["marker_supple", "missing_ch"]),
    rec("r-7", "1:1 Spring 2025", "PHY-126", "Physics II Lab", 1.5, null, "regular", "A-", 3.5),
    // 1:2 Summer 2025
    rec("r-8", "1:2 Summer 2025", "CSE-121", "Structured Programming", 3, null, "regular", "A", 3.75),
    rec("r-9", "1:2 Summer 2025", "CSE-122", "Structured Programming Lab", 1.5, null, "regular", "A+", 4.0),
    rec("r-10", "1:2 Summer 2025", "CSE-211", "Digital Logic Design", 3, null, "regular", "B-", 2.75),
    rec("r-11", "1:2 Summer 2025", "CSE-212", "Digital Logic Design Lab", 1.5, null, "regular", "A+", 4.0),
    rec("r-12", "1:2 Summer 2025", "ENG-115", "English II", 3, null, "regular", "A", 3.75),
    rec("r-13", "1:2 Summer 2025", "GED-201", "Bangladesh Studies", 3, null, "regular", "A-", 3.5),
    rec("r-14", "1:2 Summer 2025", "MAT-135", "Matrices, Complex Variable and Fourier Analysis", 3, null, "regular", "C+", 2.5),
    rec("r-15", "1:2 Summer 2025", "MAT-135", "Matrices, Complex Variable and Fourier Analysis", null, "clear(S)", "clear_supple", "clear(S)", 0.0, ["marker_clear_supple"], true),
    // 1:3 Autumn 2025
    rec("r-16", "1:3 Autumn 2025", "CSE-133", "Data Structure", 3, null, "regular", "D", 2.0),
    rec("r-17", "1:3 Autumn 2025", "CSE-134", "Data Structure Lab", null, "F*(R)", "retake", "F", 0.0, ["marker_retake", "missing_ch"]),
    rec("r-18", "1:3 Autumn 2025", "CSE-215", "Communication Engineering", 3, null, "regular", "B", 3.0),
    rec("r-19", "1:3 Autumn 2025", "GED-202", "History of Emergence of Bangladesh", null, "F*(S)", "supple", "F", 0.0, ["marker_supple", "missing_ch"]),
    rec("r-20", "1:3 Autumn 2025", "MAT-123", "Differential Equation and Laplace Transform", null, "F*(S)", "supple", "F", 0.0, ["marker_supple", "missing_ch"]),
    // 2:1 Spring 2026
    rec("r-21", "2:1 Spring 2026", "CSE-200", "Competitive Programming", 1.5, null, "regular", "D", 2.0),
    rec("r-22", "2:1 Spring 2026", "CSE-231", "Algorithm Design and Analysis", 3, null, "regular", "B", 3.0),
    rec("r-23", "2:1 Spring 2026", "CSE-232", "Algorithm Design and Analysis Lab", 1.5, null, "regular", "B+", 3.25),
    rec("r-24", "2:1 Spring 2026", "CSE-237", "Microprocessor and Interfacing", 3, null, "regular", "A-", 3.5),
    rec("r-25", "2:1 Spring 2026", "CSE-238", "Microprocessor and Interfacing Lab", 1.5, null, "regular", "C+", 2.5),
    rec("r-26", "2:1 Spring 2026", "GED-119", "Engineering Ethics and Cyber Law", 2, null, "regular", "C+", 2.5),
    rec("r-27", "2:1 Spring 2026", "STA-215", "Basic Statistics and Probability", 3, null, "regular", "D", 2.0),
    // 2:2 Summer 2026
    rec("r-28", "2:2 Summer 2026", "CSE-213", "Computer Organization and Architecture", 3, null, "regular", "B", 3.0),
    rec("r-29", "2:2 Summer 2026", "CSE-223", "Database Management System", 3, null, "regular", "B-", 2.75),
    rec("r-30", "2:2 Summer 2026", "CSE-224", "Database Management System Lab", 1.5, null, "regular", "B", 3.0),
    rec("r-31", "2:2 Summer 2026", "CSE-311", "Computer Networks", 3, null, "regular", "C+", 2.5),
    rec("r-32", "2:2 Summer 2026", "CSE-312", "Computer Networks Lab", 1.5, null, "regular", "B", 3.0),
    rec("r-33", "2:2 Summer 2026", "GED-213", "Principles of Economics and Entrepreneurship Development", 3, null, "regular", "B", 3.0),
    rec("r-34", "2:2 Summer 2026", "MAT-216", "Geometry and Vector Analysis", null, "F*(S)", "supple", "F", 0.0, ["marker_supple", "missing_ch"]),
    rec("r-35", "2:2 Summer 2026", "MAT-216", "Geometry and Vector Analysis", null, "F*(S)", "supple", "F", 0.0, ["marker_supple", "duplicate_row"], true),
  ],
};

export function handleDemoRequest<T>(method: string, path: string, body?: unknown): T {
  const cleanPath = path.split("?")[0];

  if (cleanPath === "/me") return DEMO_USER as T;
  if (cleanPath === "/dashboard") {
    const todayDow = new Date().getDay();
    const todayStr = new Date().toISOString().slice(0, 10);
    const todaysSlots = DEMO_SLOTS.filter((s) => s.day_of_week === todayDow);
    const firstSlot = todaysSlots[0] ?? DEMO_SLOTS[0];

    const payload: DashboardPayload = {
      server_time: new Date().toISOString(),
      timezone: "Asia/Dhaka",
      today_classes: todaysSlots.map((s) => ({
        slot_id: s.id,
        course_code: s.course_code,
        course_title: s.course_title,
        class_date: todayStr,
        start_time: s.start_time.slice(0, 5),
        end_time: s.end_time.slice(0, 5),
        start_utc: new Date().toISOString(),
        end_utc: new Date(Date.now() + 90 * 60_000).toISOString(),
        delivery_mode: s.delivery_mode,
        is_lab: s.is_lab,
        room_location: s.room_location,
        meet_url: s.meet_url,
        backup_url: s.backup_url,
        attendance_status: demoTodayStatus[`${s.id}:${todayStr}`] ?? "pending",
      })),
      tasks: DEMO_ASSESSMENTS.map((a) => {
        const course = DEMO_METRICS.find((c) => c.course_id === a.course_id);
        return {
          id: a.id,
          course_id: a.course_id,
          course_code: course?.code ?? "CSE-321",
          category: a.category as DashboardPayload["tasks"] extends (infer U)[] | undefined
            ? U extends { category: infer C }
              ? C
              : never
            : never,
          title: a.title,
          status: a.status,
          due_at: a.due_at,
          raw_score: a.raw_score,
          max_score: a.max_score,
          weight: a.weight,
        };
      }),
      hero_class: {
        slot_id: firstSlot.id,
        course_id: firstSlot.course_id,
        course_code: firstSlot.course_code,
        course_title: firstSlot.course_title,
        instructor_name: "Dept. Faculty",
        is_lab: firstSlot.is_lab,
        delivery_mode: firstSlot.delivery_mode,
        badge: firstSlot.is_lab ? "Lab" : firstSlot.delivery_mode === "online" ? "Theory (Online)" : "Theory",
        room_location: firstSlot.room_location,
        meet_url: firstSlot.meet_url,
        backup_url: firstSlot.backup_url,
        verified_at: new Date().toISOString(),
        link_stale: false,
        class_date: todayStr,
        start_time: firstSlot.start_time.slice(0, 5),
        end_time: firstSlot.end_time.slice(0, 5),
        start_utc: new Date(Date.now() + 15 * 60_000).toISOString(),
        end_utc: new Date(Date.now() + 105 * 60_000).toISOString(),
        minutes_until_start: 15,
        is_live: false,
        is_urgent: true,
      },
      command_grid: DEMO_METRICS,
      recovery_queue: DEMO_RECOVERY,
      action_queue: {
        overdue: [],
        due_48h: [
          {
            id: "a-2",
            course_id: "c-cse417",
            course_code: "CSE-417",
            category: "assignment",
            title: "Design Patterns Case Study (Singleton & Factory)",
            weight: 15,
            status: "upcoming",
            due_at: new Date(Date.now() + 18 * 3600_000).toISOString(),
            draft_url: null,
            draft_checked_at: null,
            classroom_url: null,
          },
        ],
        unverified_notices: demoNotices,
      },
      pending_attendance_count: demoPendingAtt.length,
      at_risk_count: DEMO_METRICS.filter((c) => c.is_at_risk).length,
      cgpa_summary: {
        snapshot_id: "snap-1",
        effective_cgpa: demoOverride.is_manual_override ? demoOverride.manual_cgpa : 2.94,
        effective_credits: demoOverride.is_manual_override ? demoOverride.manual_credits : 66.5,
        computed_cgpa: 2.94,
        computed_credits: 66.5,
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
  if (cleanPath === "/assessments" && method === "POST") {
    const b = body as {
      course_id: string;
      category: string;
      title: string;
      max_score: number;
      weight: number;
      predicted_score?: number | null;
      raw_score?: number | null;
    };
    const item: DemoAssessment = {
      id: `a-${Date.now()}`,
      course_id: b.course_id,
      category: b.category,
      title: b.title,
      raw_score: b.raw_score ?? null,
      predicted_score: b.predicted_score ?? null,
      max_score: b.max_score,
      weight: b.weight,
      status: b.raw_score != null ? "graded" : "upcoming",
      due_at: null,
      draft_url: null,
      draft_checked_at: null,
      post_mortem_tag: null,
    };
    DEMO_ASSESSMENTS.push(item);
    return item as T;
  }
  if (cleanPath.startsWith("/assessments/") && method === "PATCH") {
    const aid = cleanPath.split("/")[2];
    const item = DEMO_ASSESSMENTS.find((a) => a.id === aid);
    if (item && body && typeof body === "object") {
      const b = body as Partial<DemoAssessment>;
      if (b.status !== undefined) item.status = b.status;
      if (b.max_score !== undefined) item.max_score = b.max_score;
      if (b.raw_score !== undefined) item.raw_score = b.raw_score;
      if (b.predicted_score !== undefined) item.predicted_score = b.predicted_score;
      if (b.post_mortem_tag !== undefined) item.post_mortem_tag = b.post_mortem_tag;
      if (b.status === "missed" && b.raw_score === undefined) {
        item.raw_score = 0;
      }
    }
    return (item ?? { ok: true }) as T;
  }
  if (cleanPath.startsWith("/assessments/") && method === "DELETE") {
    const aid = cleanPath.split("/")[2];
    const idx = DEMO_ASSESSMENTS.findIndex((a) => a.id === aid);
    if (idx !== -1) DEMO_ASSESSMENTS.splice(idx, 1);
    return { ok: true } as T;
  }
  if (cleanPath === "/assessments") {
    const q = path.includes("course_id=") ? path.split("course_id=")[1].split("&")[0] : null;
    return (q ? DEMO_ASSESSMENTS.filter((a) => a.course_id === q) : DEMO_ASSESSMENTS) as T;
  }
  if (cleanPath === "/routine-slots") return DEMO_SLOTS as T;
  if (cleanPath === "/attendance/pending") return demoPendingAtt as T;
  if (cleanPath === "/attendance/by-date") {
    const match = path.match(/date=(\d{4}-\d{2}-\d{2})/);
    const dateStr = match?.[1] ?? new Date().toISOString().slice(0, 10);
    const dow = new Date(`${dateStr}T12:00:00`).getDay();
    const slots = DEMO_SLOTS.filter((s) => s.day_of_week === dow);
    return slots.map((s) => ({
      slot_id: s.id,
      course_code: s.course_code,
      course_title: s.course_title,
      class_date: dateStr,
      start_time: s.start_time.slice(0, 5),
      end_time: s.end_time.slice(0, 5),
      start_utc: `${dateStr}T${s.start_time}`,
      end_utc: `${dateStr}T${s.end_time}`,
      delivery_mode: s.delivery_mode,
      is_lab: s.is_lab,
      room_location: s.room_location,
      meet_url: s.meet_url,
      backup_url: s.backup_url,
      attendance_status: demoTodayStatus[`${s.id}:${dateStr}`] ?? "pending",
    })) as T;
  }
  if (cleanPath === "/attendance/log" && method === "POST") {
    const b = body as { slot_id?: string; class_date?: string; status?: "pending" | "attended" | "missed" | "cancelled" } | undefined;
    const slot = DEMO_SLOTS.find((s) => s.id === b?.slot_id);
    const key = `${b?.slot_id ?? ""}:${b?.class_date ?? new Date().toISOString().slice(0, 10)}`;
    const prev = demoTodayStatus[key] ?? "pending";
    const next = b?.status ?? "pending";

    if (slot && prev !== next) {
      const course = DEMO_METRICS.find((c) => c.course_id === slot.course_id);
      if (course) {
        // Reverse previous state cleanly
        if (prev === "attended") {
          course.attendance.attended = Math.max(0, course.attendance.attended - 1);
        } else if (prev === "missed") {
          course.attendance.missed = Math.max(0, course.attendance.missed - 1);
        }
        // Apply new state (cancelled / pending count as 0)
        if (next === "attended") {
          course.attendance.attended += 1;
        } else if (next === "missed") {
          course.attendance.missed += 1;
        }
        recalcCourseAttendance(course);
      }
      demoTodayStatus[key] = next;
    }
    demoPendingAtt = [];
    return { ok: true } as T;
  }
  if (cleanPath.endsWith("/attendance-adjust") && method === "POST") {
    const courseId = cleanPath.split("/")[2];
    const b = body as { delta_attended?: number; delta_missed?: number } | undefined;
    const course = DEMO_METRICS.find((c) => c.course_id === courseId);
    if (course) {
      if (b?.delta_attended) {
        course.attendance.attended = Math.max(0, course.attendance.attended + b.delta_attended);
      }
      if (b?.delta_missed) {
        course.attendance.missed = Math.max(0, course.attendance.missed + b.delta_missed);
      }
      recalcCourseAttendance(course);
    }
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
        course: (raw.match(/[A-Z]{2,5}-?\d{3,4}/i)?.[0] || "CSE-321").toUpperCase(),
        type: "assignment",
        title: raw.slice(0, 60),
        date: new Date(Date.now() + 86400_000).toISOString().slice(0, 10),
        time: "21:00",
        marks: 10,
      },
      parser_confidence: 0.82,
      verification_status: "pending_review",
      matched_course_id: "c-cse321",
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
      effective_cgpa: demoOverride.is_manual_override ? demoOverride.manual_cgpa : 2.94,
      effective_credits: demoOverride.is_manual_override ? demoOverride.manual_credits : 66.5,
      computed_cgpa: 2.94,
      computed_credits: 66.5,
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
      manual_credits: b.manual_credits ?? 66.5,
      manual_override_reason: b.reason,
    };
    return handleDemoRequest<T>("GET", "/transcripts/cgpa/summary");
  }
  if (cleanPath === "/transcripts/cgpa/override" && method === "DELETE") {
    demoOverride = { ...demoOverride, is_manual_override: false };
    return handleDemoRequest<T>("GET", "/transcripts/cgpa/summary");
  }
  if (cleanPath === "/transcripts/records" && method === "POST") {
    const b = body as {
      semester_label: string;
      course_code: string;
      course_title: string;
      credit_hours: number;
      letter_grade: string;
      grade_point: number;
    };
    const isSupple = b.letter_grade === "F*(S)";
    const isRetake = b.letter_grade === "F*(R)";
    const newRow = rec(
      `r-${Date.now()}`,
      b.semester_label,
      b.course_code,
      b.course_title,
      b.credit_hours,
      isSupple || isRetake ? b.letter_grade : null,
      isSupple ? "supple" : isRetake ? "retake" : "regular",
      isSupple || isRetake ? "F" : b.letter_grade,
      b.grade_point
    );
    DEMO_SNAPSHOT.records.push(newRow);
    const graded = DEMO_SNAPSHOT.records.filter(
      (r) => !r.is_duplicate_suppressed && r.credit_hours && r.grade_point > 0
    );
    const totalCr = graded.reduce((s, r) => s + (r.credit_hours ?? 0), 0);
    const totalPts = graded.reduce((s, r) => s + (r.credit_hours ?? 0) * r.grade_point, 0);
    DEMO_SNAPSHOT.computed_credits = totalCr;
    DEMO_SNAPSHOT.computed_cgpa = totalCr > 0 ? Number((totalPts / totalCr).toFixed(2)) : 0;
    return newRow as T;
  }
  if (cleanPath === "/transcripts/snapshots") return [DEMO_SNAPSHOT] as T;
  if (cleanPath.startsWith("/transcripts/snapshots/")) return DEMO_SNAPSHOT as T;
  if (cleanPath === "/batches") {
    return [
      {
        id: "b-1",
        join_code: "36th-CSE-EVE-A",
        name: "36th Batch CSE Evening (Sec A)",
        programme: "B.Sc. Engineering in CSE [EVE]",
        batch: "36th",
        section: "A",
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
