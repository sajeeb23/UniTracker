export type CourseType = "theory" | "lab" | "supple" | "retake" | "thesis";
export type CourseLane = "active" | "recovery";
export type AssessmentCategory =
  | "attendance"
  | "ct"
  | "quiz"
  | "assignment"
  | "lab_performance"
  | "lab_report"
  | "viva"
  | "midterm"
  | "final"
  | "other";
export type AssessmentStatus =
  | "upcoming"
  | "in_progress"
  | "draft_ready"
  | "submitted"
  | "verified"
  | "graded"
  | "missed"
  | "waived";
export type PostMortemTag =
  | "workload_office"
  | "unclear_rubric"
  | "concept_gap"
  | "tech_issue"
  | "time_management"
  | "other";
export type TrafficLight = "safe" | "watch" | "danger";

export interface UserProfile {
  id: string;
  email: string;
  role: "student" | "admin";
  student_id: string;
  full_name: string;
  programme: string;
  batch: string;
  section: string;
  timezone: string;
  grading_policy_json: Record<string, unknown>;
}

export interface TokenBundle {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: UserProfile;
}

export interface FinalFloor {
  target_total: number;
  locked_needed: number;
  locked_raw_needed: number;
  locked_status: "secured" | "reachable" | "unreachable";
  projected_needed: number;
  projected_raw_needed: number;
  projected_status: "secured" | "reachable" | "unreachable";
  final_weight: number;
}

export interface CourseMetrics {
  course_id: string;
  code: string;
  title: string;
  type: CourseType;
  lane: CourseLane;
  credit_hours: number;
  ca_weight: number;
  final_weight: number;
  target_ca_score: number;
  earned_ca: number;
  graded_ca_weight: number;
  pending_ca_weight: number;
  projected_ca_pace: number;
  final_earned: number | null;
  has_estimates?: boolean;
  attendance_marks?: number | null;
  buffer_vs_target: number;
  final_floor_a_plus: FinalFloor;
  final_floor_a: FinalFloor;
  attendance: {
    attended: number;
    missed: number;
    pending_logs: number;
    held_classes: number;
    planned_total: number;
    attendance_pct: number;
    max_absences_allowed: number;
    safe_skips_remaining: number;
  };
  missed_t24_draft_check: boolean;
  traffic_light: TrafficLight;
  is_at_risk: boolean;
  is_cleared?: boolean;
  risk_reasons: string[];
}

export interface HeroClassInfo {
  slot_id: string;
  course_id: string;
  course_code: string;
  course_title: string;
  instructor_name: string | null;
  is_lab: boolean;
  delivery_mode: string;
  badge: string;
  room_location: string | null;
  meet_url: string | null;
  backup_url: string | null;
  verified_at: string | null;
  link_stale: boolean;
  class_date: string;
  start_time: string;
  end_time: string;
  start_utc: string;
  end_utc: string;
  minutes_until_start: number;
  is_live: boolean;
  is_urgent: boolean;
}

export interface ActionQueueItem {
  id: string;
  course_id: string;
  course_code: string;
  category: AssessmentCategory;
  title: string;
  weight: number;
  status: AssessmentStatus;
  due_at: string;
  draft_url: string | null;
  draft_checked_at: string | null;
  classroom_url: string | null;
}

export interface ManualNoticeItem {
  id: string;
  source_type: string;
  raw_text: string;
  parsed_json: {
    course?: string | null;
    type?: string;
    title?: string;
    date?: string | null;
    time?: string | null;
    due_at?: string | null;
    marks?: number | null;
    link?: string | null;
  };
  parser_engine?: string | null;
  parser_confidence: number | null;
  verification_status: string;
  matched_course_id?: string | null;
  created_at: string;
}

export interface CgpaSummary {
  has_snapshot?: boolean;
  snapshot_id?: string;
  effective_cgpa: number | null;
  effective_credits: number | null;
  computed_cgpa: number | null;
  computed_credits?: number | null;
  is_manual_override: boolean;
  manual_cgpa?: number | null;
  manual_credits?: number | null;
  manual_override_reason: string | null;
  is_draft: boolean;
  retake_rule?: string;
}

export interface TodayClass {
  slot_id: string;
  course_code: string;
  course_title: string;
  class_date: string;
  start_time: string;
  end_time: string;
  start_utc: string;
  end_utc: string;
  delivery_mode: string;
  is_lab: boolean;
  room_location: string | null;
  meet_url: string | null;
  backup_url: string | null;
  attendance_status: "pending" | "attended" | "missed" | "late" | "cancelled" | null;
}

export interface TaskItem {
  id: string;
  course_id: string;
  course_code: string;
  category: AssessmentCategory;
  title: string;
  status: string;
  due_at: string | null;
  raw_score: number | null;
  max_score: number;
  weight: number;
}

export interface DashboardPayload {
  today_classes?: TodayClass[];
  tasks?: TaskItem[];
  server_time: string;
  timezone: string;
  hero_class: HeroClassInfo | null;
  command_grid: CourseMetrics[];
  recovery_queue: CourseMetrics[];
  action_queue: {
    overdue: ActionQueueItem[];
    due_48h: ActionQueueItem[];
    unverified_notices: ManualNoticeItem[];
  };
  pending_attendance_count: number;
  at_risk_count: number;
  cgpa_summary: CgpaSummary | null;
}

export const POST_MORTEM_LABELS: Record<PostMortemTag, string> = {
  workload_office: "Workload / Office",
  unclear_rubric: "Unclear Rubric",
  concept_gap: "Concept Gap",
  tech_issue: "Tech Issue",
  time_management: "Time Management",
  other: "Other",
};

export const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
