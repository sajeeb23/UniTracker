import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/context";
import { getDb } from "@/lib/db";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = await getCurrentUserId();
  const db = await getDb();
  const existing = await db.prepare("SELECT id FROM routine_slots WHERE id = ? AND user_id = ?").get(id, userId);
  if (!existing) return NextResponse.json({ error: "Slot not found" }, { status: 404 });

  const body = (await req.json()) as Record<string, unknown>;
  const updates: string[] = [];
  const values: (string | number | null)[] = [];

  for (const field of ["start_time", "end_time", "mode", "room_or_platform", "meet_url", "backup_url", "course_id"]) {
    if (field in body) {
      updates.push(`${field} = ?`);
      values.push(body[field] === null || body[field] === "" ? null : String(body[field]).trim());
    }
  }
  if ("day_of_week" in body) {
    updates.push("day_of_week = ?");
    values.push(Number(body.day_of_week));
  }
  if (body.verify_link === true || (typeof body.meet_url === "string" && body.meet_url.trim())) {
    updates.push("verified_at = ?");
    values.push(new Date().toISOString());
  }
  if (updates.length > 0) {
    updates.push("updated_at = datetime('now')");
    values.push(id, userId);
    await db.prepare(`UPDATE routine_slots SET ${updates.join(", ")} WHERE id = ? AND user_id = ?`).run(...values);
  }
  const row = await db.prepare("SELECT * FROM routine_slots WHERE id = ? AND user_id = ?").get(id, userId) as Record<string, unknown>;
  return NextResponse.json({ ...row, is_active: Boolean(row.is_active) });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = await getCurrentUserId();
  const db = await getDb();
  const res = await db.prepare("DELETE FROM routine_slots WHERE id = ? AND user_id = ?").run(id, userId);
  if (!res.changes) return NextResponse.json({ error: "Slot not found" }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
