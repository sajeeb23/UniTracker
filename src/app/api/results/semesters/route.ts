import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/context";
import { getDb } from "@/lib/db";
import { activeSnapshotId, getResults, syncCgpa } from "@/lib/results";

async function readName(req: Request) {
  return String(((await req.json()) as { name?: string }).name ?? "").trim().slice(0, 64);
}

export async function POST(req: Request) {
  const userId = getCurrentUserId();
  const name = await readName(req);
  if (!name) return NextResponse.json({ error: "Semester name is required" }, { status: 400 });
  getDb().prepare("INSERT OR IGNORE INTO result_semesters (user_id, name) VALUES (?, ?)").run(userId, name);
  return NextResponse.json(getResults(userId), { status: 201 });
}

export async function DELETE(req: Request) {
  const userId = getCurrentUserId();
  const name = await readName(req);
  const db = getDb();
  db.prepare("DELETE FROM result_semesters WHERE user_id = ? AND name = ?").run(userId, name);
  db.prepare("DELETE FROM course_records WHERE user_id = ? AND snapshot_id = ? AND semester_label = ?").run(
    userId,
    activeSnapshotId(userId),
    name
  );
  syncCgpa(userId);
  return NextResponse.json(getResults(userId));
}
