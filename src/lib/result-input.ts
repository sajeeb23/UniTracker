import { getUserSettings } from "@/lib/context";
import { ATTEMPTS, FAILED, gradeOptions } from "@/lib/results";

/** Validates a course row sent by the results page. Returns an error message or the clean values. */
export async function parseCourse(userId: string, body: Record<string, unknown>) {
  const code = String(body.course_code ?? "").trim().toUpperCase().slice(0, 32);
  const title = String(body.course_title ?? "").trim().slice(0, 200);
  const credits = Number(body.credit_hours);
  const settings = await getUserSettings(userId);
  const grade = gradeOptions(settings.grade_scale).find((g) => g.letter === body.letter_grade);
  const attempt = ATTEMPTS.find((a) => a === body.attempt_tag) ?? "regular";

  if (!code) return { error: "Course code is required" };
  if (!(credits > 0 && credits <= 12)) return { error: "Credits must be between 0 and 12" };
  if (!grade) return { error: "Choose a grade" };
  const gp = grade.letter === FAILED ? null : grade.gp;
  return {
    values: {
      code,
      title: title || code,
      credits,
      letter: grade.letter,
      gp,
      gpXCh: gp === null ? null : Math.round(gp * credits * 100) / 100,
      attempt,
    },
  };
}
