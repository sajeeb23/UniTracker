import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/context";
import { getDb, newId } from "@/lib/db";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = await getCurrentUserId();
  const db = await getDb();
  const notice = await db
    .prepare("SELECT * FROM manual_notices WHERE id = ? AND user_id = ?")
    .get(id, userId) as Record<string, unknown> | undefined;
  if (!notice) return NextResponse.json({ error: "Notice not found" }, { status: 404 });

  const body = (await req.json()) as {
    action?: "confirm" | "dismiss";
    course_id?: string | null;
    title?: string;
    category?: string;
    due_at?: string | null;
    max_score?: number;
    weight?: number;
    is_final?: boolean;
  };

  if (body.action === "dismiss") {
    await db.prepare("UPDATE manual_notices SET status = 'dismissed', updated_at = datetime('now') WHERE id = ? AND user_id = ?").run(id, userId);
    return NextResponse.json({ status: "dismissed" });
  }

  if (body.action === "confirm") {
    const courseId = body.course_id || (notice.course_id as string | null);
    if (!courseId) {
      return NextResponse.json({ error: "Select a course before confirming" }, { status: 400 });
    }
    const course = await db.prepare("SELECT id FROM courses WHERE id = ? AND user_id = ?").get(courseId, userId);
    if (!course) return NextResponse.json({ error: "Course not found" }, { status: 404 });

    const assessmentId = newId();
    const title = (body.title || (notice.parsed_title as string) || String(notice.raw_text).slice(0, 90)).trim();
    const category = (body.category || (notice.parsed_category as string) || "Task").trim();
    const weight = Number(body.weight ?? notice.parsed_weight ?? 0);
    const maxScore = Number(body.max_score ?? (weight > 0 ? weight : 10));

    await db.prepare(
      `INSERT INTO assessments (id, user_id, course_id, category, title, max_score, weight, is_final, due_at, status, notes, source_notice_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'upcoming', ?, ?)`
    ).run(
      assessmentId,
      userId,
      courseId,
      category,
      title,
      maxScore > 0 ? maxScore : 10,
      weight >= 0 ? weight : 0,
      body.is_final ? 1 : 0,
      body.due_at ?? (notice.parsed_due_at as string | null) ?? null,
      String(notice.raw_text),
      id
    );

    await db.prepare(
      "UPDATE manual_notices SET status = 'confirmed', course_id = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?"
    ).run(courseId, id, userId);

    return NextResponse.json({ status: "confirmed", assessment_id: assessmentId });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = await getCurrentUserId();
  const db = await getDb();
  await db.prepare("DELETE FROM manual_notices WHERE id = ? AND user_id = ?").run(id, userId);
  return NextResponse.json({ deleted: true });
}
