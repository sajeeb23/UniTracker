/** A course is active only if neither it nor its semester is archived. `t` is the courses table or alias. */
export const activeCourse = (t: string) =>
  `${t}.is_archived = 0 AND ${t}.semester_id IN (SELECT id FROM semesters WHERE is_archived = 0)`;

const inactiveIds = `SELECT id FROM courses WHERE NOT (${activeCourse("courses")})`;

/** SQL condition on notification_logs that hides alerts belonging to archived courses. */
export const VISIBLE_ALERT = `entity_id NOT IN (
  SELECT id FROM routine_slots WHERE course_id IN (${inactiveIds})
  UNION SELECT id FROM attendance_logs WHERE course_id IN (${inactiveIds})
  UNION SELECT id FROM assessments WHERE course_id IN (${inactiveIds}))`;
