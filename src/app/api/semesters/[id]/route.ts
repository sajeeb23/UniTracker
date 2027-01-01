import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/context";
import { getDb } from "@/lib/db";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = await getCurrentUserId();
  const db = await getDb();
  const existing = await db.prepare("SELECT id FROM semesters WHERE id = ? AND user_id = ?").get(id, userId);
  if (!existing) return NextResponse.json({ error: "Semester not found" }, { status: 404 });

  const body = (await req.json()) as Record<string, unknown>;
  const updates: string[] = [];
  const values: (string | number | null)[] = [];

  for (const field of ["name", "start_date", "end_date", "status"]) {
    if (field in body) {
      updates.push(`${field} = ?`);
      values.push(body[field] === null || body[field] === "" ? null : String(body[field]));
    }
  }
  if ("target_gpa" in body) {
    updates.push("target_gpa = ?");
    values.push(body.target_gpa === null || body.target_gpa === "" ? null : Number(body.target_gpa));
  }
  if (typeof body.is_archived === "boolean") {
    updates.push("is_archived = ?");
    values.push(body.is_archived ? 1 : 0);
  }
  if (updates.length > 0) {
    updates.push("updated_at = datetime('now')");
    values.push(id, userId);
    await db.prepare(`UPDATE semesters SET ${updates.join(", ")} WHERE id = ? AND user_id = ?`).run(...values);
  }
  const row = await db.prepare("SELECT * FROM semesters WHERE id = ? AND user_id = ?").get(id, userId) as Record<string, unknown>;
  return NextResponse.json({ ...row, is_archived: Boolean(row.is_archived) });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = await getCurrentUserId();
  const db = await getDb();
  const res = await db.prepare("DELETE FROM semesters WHERE id = ? AND user_id = ?").run(id, userId);
  if (!res.changes) return NextResponse.json({ error: "Semester not found" }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
