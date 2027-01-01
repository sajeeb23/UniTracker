import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/context";
import { getDb, newId } from "@/lib/db";
import { parseCourse } from "@/lib/result-input";
import { activeSnapshotId, getResults, listRecords, syncCgpa } from "@/lib/results";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await getResults(await getCurrentUserId()));
}

export async function POST(req: Request) {
  const userId = await getCurrentUserId();
  const body = (await req.json()) as Record<string, unknown>;
  const semester = String(body.semester_label ?? "").trim().slice(0, 64);
  if (!semester) return NextResponse.json({ error: "Semester is required" }, { status: 400 });
  const { error, values: v } = await parseCourse(userId, body);
  if (!v) return NextResponse.json({ error }, { status: 400 });
  if ((await listRecords(userId)).some((r) => r.semester_label === semester && r.course_code === v.code && !r.is_duplicate_suppressed)) {
    return NextResponse.json({ error: `${v.code} is already in ${semester}` }, { status: 409 });
  }

  await (await getDb())
    .prepare(
      `INSERT INTO course_records (id, user_id, snapshot_id, logical_course_key, semester_label, course_code,
         course_title, credit_hours, letter_grade, grade_point, gp_x_ch, attempt_tag, is_included_in_cgpa, is_manual_override)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`
    )
    .run(newId(), userId, await activeSnapshotId(userId), `${v.code}::${semester}`, semester, v.code, v.title, v.credits, v.letter, v.gp, v.gpXCh, v.attempt);
  await syncCgpa(userId);
  return NextResponse.json(await getResults(userId), { status: 201 });
}
