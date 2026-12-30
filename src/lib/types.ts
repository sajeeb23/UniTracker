export type SemesterStatus = "active" | "completed" | "planned" | "archived";
export type CourseType = "theory" | "lab" | "project" | "thesis" | "supple" | "retake";
export type RoutineMode = "online" | "physical";
export type AssessmentStatus =
  | "upcoming"
  | "draft_ready"
  | "submitted"
  | "verified"
  | "graded"
  | "missed";
export type AttendanceStatus = "attended" | "missed" | "pending";
export type NoticeSource = "classroom" | "whatsapp" | "messenger" | "verbal" | "other";
export type NoticeStatus = "needs_confirmation" | "confirmed" | "dismissed";

export interface GradeScaleEntry {
  letter: string;
  min_mark: number;
  gp: number;
}

export interface CategoryRule {
  name: string;
  weight: number;
  is_final?: boolean;
  drop_lowest?: number;
}

export interface ReminderRuleConfig {
  id: string;
  label: string;
  offset_minutes: number;
  enabled: boolean;
}

export interface UserSettings {
  id: string;
  email: string | null;
  student_id: string | null;
  full_name: string | null;
  university_name: string | null;
  programme: string | null;
  batch: string | null;
  section: string | null;
  timezone: string;
  target_cgpa: number | null;
  target_total_credits: number | null;
  default_ca_weight: number;
  default_final_weight: number;
  default_target_grade: string | null;
  grade_scale: GradeScaleEntry[];
  default_categories: CategoryRule[];
  post_mortem_tags: string[];
  reminder_rules: ReminderRuleConfig[];
  snooze_cap: number;
  retake_rule: "best_grade" | "latest_attempt";
  supple_grade_cap: number | null;
  is_configured: boolean;
}

export interface Semester {
  id: string;
  user_id: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
  target_gpa: number | null;
  status: SemesterStatus;
  is_archived: boolean;
  created_at: string;
}

export interface Course {
  id: string;
  user_id: string;
  semester_id: string;
  code: string;
  title: string;
  credit_hours: number;
  type: CourseType;
  instructor: string | null;
  classroom_url: string | null;
  target_grade: string | null;
  target_ca_score: number | null;
  ca_weight: number | null;
  final_weight: number | null;
  categories: CategoryRule[] | null;
  planned_classes: number;
  max_absences: number;
  is_cleared: boolean;
  is_archived: boolean;
  manual_grade_letter?: string | null;
  manual_grade_point?: number | null;
  created_at: string;
}

export interface RoutineSlot {
  id: string;
  user_id: string;
  course_id: string;
  course_code?: string;
  course_title?: string;
  course_type?: CourseType;
  day_of_week: number; // 0=Sun..6=Sat
  start_time: string;
  end_time: string;
  mode: RoutineMode;
  room_or_platform: string | null;
  meet_url: string | null;
  backup_url: string | null;
  verified_at: string | null;
  is_active: boolean;
  today_attendance?: AttendanceStatus | null;
  safe_skips_left?: number | null;
}

export interface Assessment {
  id: string;
  user_id: string;
  course_id: string;
  course_code?: string;
  category: string;
  title: string;
  max_score: number;
  raw_score: number | null;
  weight: number;
  is_final: boolean;
  due_at: string | null;
  status: AssessmentStatus;
  draft_url: string | null;
  submission_url: string | null;
  post_mortem_tag: string | null;
  notes: string | null;
  source_notice_id: string | null;
}

export interface ManualNotice {
  id: string;
  user_id: string;
  course_id: string | null;
  course_code?: string | null;
  source: NoticeSource;
  raw_text: string;
  parsed_title: string | null;
  parsed_category: string | null;
  parsed_due_at: string | null;
  parsed_weight: number | null;
  parsed_link: string | null;
  status: NoticeStatus;
  created_at: string;
}

export interface CourseMarksSummary {
  course_id: string;
  code: string;
  title: string;
  type: CourseType;
  credit_hours: number;
  is_recovery: boolean;
  is_cleared: boolean;
  ca_weight: number;
  final_weight: number;
  earned_ca: number;
  graded_ca_weight: number;
  pending_ca_weight: number;
  target_ca_score: number | null;
  target_buffer: number | null;
  target_grade_label: string | null;
  target_grade_min_mark: number | null;
  final_needed_locked: number | null;
  final_needed_projected: number | null;
  final_status: "secured" | "reachable" | "unreachable" | "no_scale";
  final_earned: number | null;
  attended: number;
  missed: number;
  max_absences: number;
  safe_skips_left: number;
  attendance_pct: number;
  status_tone: "safe" | "watch" | "danger";
}

export interface NextClassInfo extends RoutineSlot {
  next_date: string;
  days_away: number;
  minutes_until: number;
  is_live: boolean;
  is_soon: boolean;
}

export interface CategoryProgress {
  category: string;
  earned: number;
  weight: number;
  completed_count: number;
  total_count: number;
}

export interface CourseTrackerItem extends CourseMarksSummary {
  instructor: string | null;
  classroom_url: string | null;
  semester_id: string;
  semester_name: string;
  categories_progress: CategoryProgress[];
  total_assessments: number;
  graded_assessments: number;
  upcoming_assessments: number;
  slot_count: number;
  projected_letter: string | null;
  projected_gp: number | null;
  manual_grade_letter?: string | null;
  manual_grade_point?: number | null;
}

export interface AttendanceOverview {
  total_attended: number;
  total_missed: number;
  total_held: number;
  overall_pct: number;
  at_risk_courses: number;
}

export interface AcademicPerformanceOverview {
  avg_ca_pct: number | null;
  effective_cgpa: number | null;
  effective_credits: number | null;
  is_manual_override: boolean;
  active_credits: number;
  target_cgpa: number | null;
  required_gpa_remaining: number | null;
}

export interface DashboardResponse {
  needs_onboarding: boolean;
  today_date: string;
  today_weekday: number;
  timezone: string;
  settings: UserSettings;
  active_semester: Semester | null;
  today_slots: RoutineSlot[];
  next_class: NextClassInfo | null;
  marks_table: CourseMarksSummary[];
  recovery_courses: CourseMarksSummary[];
  next_deadlines: Assessment[];
  pending_notices: ManualNotice[];
  attendance_overview: AttendanceOverview;
  academic_performance: AcademicPerformanceOverview;
  counts: {
    semesters: number;
    courses: number;
    slots: number;
    overdue: number;
    unread_alerts: number;
  };
}

export const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
