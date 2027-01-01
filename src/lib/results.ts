import { getUserSettings } from "@/lib/context";
import { getDb, newId } from "@/lib/db";
import type { GradeScaleEntry } from "@/lib/types";

export const FAILED = "F*";
export const ATTEMPTS = ["regular", "supple", "retake", "improvement"] as const;

const DEFAULT_GRADES = [
  ["A+", 4], ["A", 3.75], ["A-", 3.5], ["B+", 3.25], ["B", 3], ["B-", 2.75], ["C+", 2.5], ["C", 2.25], ["D", 2],
] as const;

export interface ResultRecord {
  id: string;
  semester_label: string;
  course_code: string;
  course_title: string;
  credit_hours: number | null;
  letter_grade: string | null;
  grade_point: number | null;
  attempt_tag: string;
  is_duplicate_suppressed: number;
  is_included_in_cgpa: number;
}

export function gradeOptions(scale: GradeScaleEntry[]): { letter: string; gp: number }[] {
  const own = scale.filter((g) => Number(g.gp) > 0).map((g) => ({ letter: g.letter, gp: Number(g.gp) }));
  const passing = own.length ? own : DEFAULT_GRADES.map(([letter, gp]) => ({ letter, gp }));
  return [...passing.sort((a, b) => b.gp - a.gp), { letter: FAILED, gp: 0 }];
}

const cut = (value: number) => Math.floor(value * 100 + 1e-7) / 100;

export function computeGpa(
  records: ResultRecord[],
  retakeRule: "best_grade" | "latest_attempt",
  suppleCap: number | null
): { gpa: number | null; credits: number; points: number } {
  const attempts = new Map<string, ResultRecord[]>();
  for (const r of records) {
    if (r.is_duplicate_suppressed || !r.is_included_in_cgpa) continue;
    if (!r.credit_hours || r.grade_point === null) continue;
    const key = r.course_code.replace(/[\s-]/g, "").toUpperCase();
    attempts.set(key, [...(attempts.get(key) ?? []), r]);
  }
  let credits = 0;
  let points = 0;
  for (const list of attempts.values()) {
    const chosen =
      retakeRule === "latest_attempt"
        ? list[list.length - 1]
        : list.reduce((best, r) => ((r.grade_point ?? 0) >= (best.grade_point ?? 0) ? r : best));
    let gp = Number(chosen.grade_point);
    const fromSupple = chosen.attempt_tag === "supple" || chosen.attempt_tag === "clear_supple";
    if (suppleCap !== null && fromSupple) gp = Math.min(gp, suppleCap);
    credits += Number(chosen.credit_hours);
    points += Number(chosen.credit_hours) * gp;
  }
  return { gpa: credits > 0 ? cut(points / credits) : null, credits, points: Math.round(points * 100) / 100 };
}

export function semesterOrder(name: string): number {
  const year = name.match(/20\d\d/);
  const term = /spring/i.test(name) ? 1 : /summer/i.test(name) ? 2 : /autumn|fall/i.test(name) ? 3 : 0;
  if (year) return Number(year[0]) * 10 + term;
  const level = name.match(/(\d+)\s*[:.]\s*(\d+)/);
  return level ? Number(level[1]) * 10 + Number(level[2]) : Number.MAX_SAFE_INTEGER;
}

export async function activeSnapshotId(userId: string): Promise<string> {
  const db = await getDb();
  const row = (await db
    .prepare("SELECT id FROM transcript_snapshots WHERE user_id = ? AND is_active = 1")
    .get(userId)) as { id: string } | undefined;
  if (row) return row.id;
  const id = newId();
  await db
    .prepare(
      `INSERT INTO transcript_snapshots (id, user_id, original_filename, is_active, status, committed_at)
       VALUES (?, ?, 'Manual results', 1, 'committed', datetime('now'))`
    )
    .run(id, userId);
  return id;
}

async function moveCourseGrades(userId: string, snapshotId: string): Promise<void> {
  const db = await getDb();
  const rows = (await db
    .prepare(
      `SELECT c.id, c.code, c.title, c.credit_hours, c.type, c.manual_grade_letter AS letter,
              c.manual_grade_point AS gp, s.name AS semester
       FROM courses c JOIN semesters s ON s.id = c.semester_id
       WHERE c.user_id = ? AND c.manual_grade_point IS NOT NULL`
    )
    .all(userId)) as Array<{
    id: string;
    code: string;
    title: string;
    credit_hours: number;
    type: string;
    letter: string | null;
    gp: number;
    semester: string;
  }>;
  if (!rows.length) return;
  const settings = await getUserSettings(userId);
  const grades = gradeOptions(settings.grade_scale);
  for (const c of rows) {
    const code = c.code.trim().toUpperCase();
    const gp = Number(c.gp) > 0 ? Number(c.gp) : null;
    const letter = gp === null ? FAILED : c.letter || grades.find((g) => g.gp === gp)?.letter || String(gp);
    const exists = await db
      .prepare("SELECT 1 FROM course_records WHERE user_id = ? AND snapshot_id = ? AND semester_label = ? AND course_code = ?")
      .get(userId, snapshotId, c.semester, code);
    if (!exists) {
      await db
        .prepare(
          `INSERT INTO course_records (id, user_id, snapshot_id, logical_course_key, semester_label, course_code,
             course_title, credit_hours, letter_grade, grade_point, gp_x_ch, attempt_tag, is_included_in_cgpa, is_manual_override)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`
        )
        .run(
          newId(),
          userId,
          snapshotId,
          `${code}::${c.semester}`,
          c.semester,
          code,
          c.title,
          c.credit_hours,
          letter,
          gp,
          gp === null ? null : gp * c.credit_hours,
          c.type === "supple" || c.type === "retake" ? c.type : "regular"
        );
    }
    await db.prepare("UPDATE courses SET manual_grade_point = NULL, manual_grade_letter = NULL WHERE id = ?").run(c.id);
  }
}

export async function listRecords(userId: string): Promise<ResultRecord[]> {
  const snapshotId = await activeSnapshotId(userId);
  await moveCourseGrades(userId, snapshotId);
  const db = await getDb();
  return (await db
    .prepare("SELECT * FROM course_records WHERE user_id = ? AND snapshot_id = ? ORDER BY rowid")
    .all(userId, snapshotId)) as unknown as ResultRecord[];
}

export async function syncCgpa(userId: string): Promise<void> {
  const settings = await getUserSettings(userId);
  const records = await listRecords(userId);
  const { gpa, credits } = computeGpa(records, settings.retake_rule, settings.supple_grade_cap);
  const snapshotId = await activeSnapshotId(userId);
  const db = await getDb();
  await db
    .prepare(
      `UPDATE transcript_snapshots SET computed_cgpa = ?, computed_credits = ?,
         is_manual_override = 0, manual_cgpa = NULL, manual_credits = NULL, manual_override_reason = NULL
       WHERE id = ? AND user_id = ?`
    )
    .run(gpa, credits, snapshotId, userId);
}

export async function getResults(userId: string) {
  const settings = await getUserSettings(userId);
  const rule = settings.retake_rule;
  const cap = settings.supple_grade_cap;
  const records = (await listRecords(userId)).filter((r) => !r.is_duplicate_suppressed);
  const db = await getDb();
  const saved = (await db
    .prepare("SELECT name FROM result_semesters WHERE user_id = ? ORDER BY rowid")
    .all(userId)) as unknown as { name: string }[];
  const names = [...new Set([...records.map((r) => r.semester_label), ...saved.map((s) => s.name)])].sort(
    (a, b) => semesterOrder(a) - semesterOrder(b)
  );

  const soFar: ResultRecord[] = [];
  const semesters = names.map((name) => {
    const courses = records.filter((r) => r.semester_label === name);
    soFar.push(...courses);
    const term = computeGpa(courses, rule, cap);
    return {
      name,
      courses,
      sgpa: term.gpa,
      credits: term.credits,
      points: term.points,
      not_passed: courses.filter((c) => c.grade_point === null).length,
      cgpa: computeGpa(soFar, rule, cap).gpa,
    };
  });

  const total = computeGpa(records, rule, cap);
  const passedCodes = new Set(records.filter((r) => r.grade_point !== null).map((r) => r.course_code));
  return {
    semesters,
    cgpa: total.gpa,
    credits: total.credits,
    points: total.points,
    pending: records.filter((r) => r.grade_point === null && !passedCodes.has(r.course_code)),
    grades: gradeOptions(settings.grade_scale),
    target_cgpa: settings.target_cgpa,
  };
}
