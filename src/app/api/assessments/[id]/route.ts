import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/context";
import { getDb } from "@/lib/db";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = await getCurrentUserId();
  const db = await getDb();
  const existing = await db.prepare("SELECT id FROM assessments WHERE id = ? AND user_id = ?").get(id, userId);
  if (!existing) return NextResponse.json({ error: "Assessment not found" }, { status: 404 });

  const body = (await req.json()) as Record<string, unknown>;
  const updates: string[] = [];
  const values: (string | number | null)[] = [];

  for (const field of ["category", "title", "due_at", "status", "draft_url", "submission_url", "post_mortem_tag", "notes"]) {
    if (field in body) {
      updates.push(`${field} = ?`);
      values.push(body[field] === null || body[field] === "" ? null : String(body[field]));
    }
  }
  for (const numField of ["max_score", "raw_score", "weight"]) {
    if (numField in body) {
      updates.push(`${numField} = ?`);
      values.push(body[numField] === null || body[numField] === "" ? null : Number(body[numField]));
    }
  }
  if (typeof body.is_final === "boolean") {
    updates.push("is_final = ?");
    values.push(body.is_final ? 1 : 0);
  }
  if ("raw_score" in body && body.raw_score !== null && body.raw_score !== "" && !("status" in body)) {
    updates.push("status = 'graded'");
  }
  if (updates.length > 0) {
    updates.push("updated_at = datetime('now')");
    values.push(id, userId);
    await db.prepare(`UPDATE assessments SET ${updates.join(", ")} WHERE id = ? AND user_id = ?`).run(...values);
  }
  const row = await db
    .prepare(`SELECT a.*, c.code AS course_code FROM assessments a JOIN courses c ON c.id = a.course_id WHERE a.id = ? AND a.user_id = ?`)
    .get(id, userId) as Record<string, unknown>;
  return NextResponse.json({ ...row, is_final: Boolean(row.is_final) });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = await getCurrentUserId();
  const db = await getDb();
  const res = await db.prepare("DELETE FROM assessments WHERE id = ? AND user_id = ?").run(id, userId);
  if (!res.changes) return NextResponse.json({ error: "Assessment not found" }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
