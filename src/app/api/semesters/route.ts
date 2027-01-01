import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/context";
import { getDb, newId } from "@/lib/db";

export async function GET(req: Request) {
  const userId = await getCurrentUserId();
  const includeArchived = new URL(req.url).searchParams.get("include_archived") === "1";
  const db = await getDb();
  const rows = await db
    .prepare(
      `SELECT * FROM semesters WHERE user_id = ? ${includeArchived ? "" : "AND is_archived = 0"}
       ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'planned' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END, created_at DESC`
    )
    .all(userId) as Record<string, unknown>[];

  return NextResponse.json(
    rows.map((r) => ({ ...r, is_archived: Boolean(r.is_archived) }))
  );
}

export async function POST(req: Request) {
  const userId = await getCurrentUserId();
  const db = await getDb();
  const body = (await req.json()) as {
    name?: string;
    start_date?: string | null;
    end_date?: string | null;
    target_gpa?: number | null;
    status?: string;
  };
  const name = (body.name || "").trim();
  if (!name) {
    return NextResponse.json({ error: "Semester name is required" }, { status: 400 });
  }
  const status = ["active", "completed", "planned", "archived"].includes(body.status || "")
    ? body.status!
    : "active";
  const id = newId();
  await db.prepare(
    `INSERT INTO semesters (id, user_id, name, start_date, end_date, target_gpa, status, is_archived)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    name,
    body.start_date || null,
    body.end_date || null,
    body.target_gpa ?? null,
    status,
    status === "archived" ? 1 : 0
  );
  const created = await db.prepare("SELECT * FROM semesters WHERE id = ? AND user_id = ?").get(id, userId) as Record<string, unknown>;
  return NextResponse.json({ ...created, is_archived: Boolean(created.is_archived) }, { status: 201 });
}
