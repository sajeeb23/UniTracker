import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/context";
import { getDb } from "@/lib/db";

function mapCourse(r: Record<string, unknown>) {
  return {
    ...r,
    categories: r.categories_json ? JSON.parse(String(r.categories_json)) : null,
    is_cleared: Boolean(r.is_cleared),
    is_archived: Boolean(r.is_archived),
  };
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = await getCurrentUserId();
  const db = await getDb();
  const row = await db.prepare("SELECT * FROM courses WHERE id = ? AND user_id = ?").get(id, userId) as Record<string, unknown> | undefined;
  if (!row) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  return NextResponse.json(mapCourse(row));
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = await getCurrentUserId();
  const db = await getDb();
  const existing = await db.prepare("SELECT id FROM courses WHERE id = ? AND user_id = ?").get(id, userId);
  if (!existing) return NextResponse.json({ error: "Course not found" }, { status: 404 });

  const body = (await req.json()) as Record<string, unknown>;
  const updates: string[] = [];
  const values: (string | number | null)[] = [];

  for (const field of ["code", "title", "type", "instructor", "classroom_url", "target_grade", "semester_id"]) {
    if (field in body) {
      updates.push(`${field} = ?`);
      values.push(body[field] === null || body[field] === "" ? null : String(body[field]).trim());
    }
  }
  for (const field of ["manual_grade_letter"]) {
    if (field in body) {
      updates.push(`${field} = ?`);
      values.push(body[field] === null || body[field] === "" ? null : String(body[field]).trim().toUpperCase());
    }
  }
  if ("manual_grade_point" in body) {
    const gp = body.manual_grade_point === null || body.manual_grade_point === "" ? null : Number(body.manual_grade_point);
    if (gp !== null && (!Number.isFinite(gp) || gp < 0 || gp > 4)) return NextResponse.json({ error: "Grade point must be between 0 and 4" }, { status: 400 });
    updates.push("manual_grade_point = ?"); values.push(gp);
  }

  for (const numField of ["credit_hours", "target_ca_score", "ca_weight", "final_weight", "planned_classes", "max_absences"]) {
    if (numField in body) {
      updates.push(`${numField} = ?`);
      values.push(body[numField] === null || body[numField] === "" ? null : Number(body[numField]));
    }
  }
  if ("categories" in body) {
    updates.push("categories_json = ?");
    values.push(Array.isArray(body.categories) ? JSON.stringify(body.categories) : null);
  }
  for (const boolField of ["is_cleared", "is_archived"]) {
    if (typeof body[boolField] === "boolean") {
      updates.push(`${boolField} = ?`);
      values.push(body[boolField] ? 1 : 0);
    }
  }

  if (updates.length > 0) {
    updates.push("updated_at = datetime('now')");
    values.push(id, userId);
    await db.prepare(`UPDATE courses SET ${updates.join(", ")} WHERE id = ? AND user_id = ?`).run(...values);
  }

  const row = await db.prepare("SELECT * FROM courses WHERE id = ? AND user_id = ?").get(id, userId) as Record<string, unknown>;
  return NextResponse.json(mapCourse(row));
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = await getCurrentUserId();
  const db = await getDb();
  const res = await db.prepare("DELETE FROM courses WHERE id = ? AND user_id = ?").run(id, userId);
  if (!res.changes) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
