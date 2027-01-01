import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/context";
import { getDb } from "@/lib/db";
import { parseCourse } from "@/lib/result-input";
import { getResults, syncCgpa } from "@/lib/results";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const userId = await getCurrentUserId();
  const { error, values: v } = await parseCourse(userId, (await req.json()) as Record<string, unknown>);
  if (!v) return NextResponse.json({ error }, { status: 400 });
  const done = await (await getDb())
    .prepare(
      `UPDATE course_records SET course_code = ?, course_title = ?, credit_hours = ?, letter_grade = ?,
         grade_point = ?, gp_x_ch = ?, attempt_tag = ?, is_included_in_cgpa = 1, is_manual_override = 1
       WHERE id = ? AND user_id = ?`
    )
    .run(v.code, v.title, v.credits, v.letter, v.gp, v.gpXCh, v.attempt, id, userId);
  if (!done.changes) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  await syncCgpa(userId);
  return NextResponse.json(await getResults(userId));
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const userId = await getCurrentUserId();
  await (await getDb()).prepare("DELETE FROM course_records WHERE id = ? AND user_id = ?").run(id, userId);
  await syncCgpa(userId);
  return NextResponse.json(await getResults(userId));
}
