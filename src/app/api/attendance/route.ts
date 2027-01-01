import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/context";
import { getDb, newId } from "@/lib/db";

export async function POST(req: Request) {
  const userId = await getCurrentUserId();
  const db = await getDb();
  const body = (await req.json()) as {
    slot_id?: string;
    class_date?: string;
    status?: string;
    reason?: string | null;
  };
  if (!body.slot_id || !body.class_date || !["attended", "missed", "pending"].includes(body.status || "")) {
    return NextResponse.json({ error: "slot_id, class_date, and status (attended|missed|pending) are required" }, { status: 400 });
  }
  const slot = await db
    .prepare("SELECT id, course_id FROM routine_slots WHERE id = ? AND user_id = ?")
    .get(body.slot_id, userId) as { id: string; course_id: string } | undefined;
  if (!slot) return NextResponse.json({ error: "Routine slot not found" }, { status: 404 });

  const id = newId();
  await db.prepare(
    `INSERT INTO attendance_logs (id, user_id, course_id, slot_id, class_date, status, reason, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id, slot_id, class_date)
     DO UPDATE SET status = excluded.status, reason = excluded.reason, updated_at = datetime('now')`
  ).run(id, userId, slot.course_id, slot.id, body.class_date, body.status!, body.reason || null);

  return NextResponse.json({ ok: true, slot_id: slot.id, class_date: body.class_date, status: body.status });
}
