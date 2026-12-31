import { NextResponse } from "next/server";
import { getCurrentUserId, getUserSettings } from "@/lib/context";
import { activeCourse } from "@/lib/active";
import { getDb, newId } from "@/lib/db";
import { parseAnnouncement } from "@/lib/notice-parser";
import type { Course } from "@/lib/types";

export async function GET(req: Request) {
  const userId = getCurrentUserId();
  const includeAll = new URL(req.url).searchParams.get("all") === "1";
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT mn.*, c.code AS course_code FROM manual_notices mn
       LEFT JOIN courses c ON c.id = mn.course_id
       WHERE mn.user_id = ? ${includeAll ? "" : "AND mn.status = 'needs_confirmation'"}
       ORDER BY mn.created_at DESC`
    )
    .all(userId);
  return NextResponse.json(rows);
}

export async function POST(req: Request) {
  const userId = getCurrentUserId();
  const db = getDb();
  const settings = getUserSettings(userId);
  const body = (await req.json()) as {
    raw_text?: string;
    source?: string;
    course_id?: string | null;
  };
  const rawText = (body.raw_text || "").trim();
  if (!rawText) return NextResponse.json({ error: "raw_text is required" }, { status: 400 });

  const source = ["classroom", "whatsapp", "messenger", "verbal", "other"].includes(body.source || "")
    ? body.source!
    : "whatsapp";

  const courses = db
    .prepare(`SELECT id, code, title FROM courses WHERE user_id = ? AND ${activeCourse("courses")}`)
    .all(userId) as Pick<Course, "id" | "code" | "title">[];

  const knownCats = settings.default_categories.map((c) => c.name);
  const parsed = parseAnnouncement(rawText, courses, knownCats);

  const id = newId();
  db.prepare(
    `INSERT INTO manual_notices (id, user_id, course_id, source, raw_text, parsed_title, parsed_category, parsed_due_at, parsed_weight, parsed_link, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'needs_confirmation')`
  ).run(
    id,
    userId,
    body.course_id || parsed.course_id,
    source,
    rawText,
    parsed.title,
    parsed.category,
    parsed.due_at,
    parsed.weight,
    parsed.link
  );

  const created = db
    .prepare(
      `SELECT mn.*, c.code AS course_code FROM manual_notices mn
       LEFT JOIN courses c ON c.id = mn.course_id
       WHERE mn.id = ? AND mn.user_id = ?`
    )
    .get(id, userId);
  return NextResponse.json(created, { status: 201 });
}
