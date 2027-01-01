import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/context";
import { getDb, newId } from "@/lib/db";

export async function GET() {
  const userId = await getCurrentUserId();
  const db = await getDb();
  const groups = await db
    .prepare(
      `SELECT bg.* FROM batch_groups bg
       JOIN batch_memberships bm ON bm.batch_group_id = bg.id
       WHERE bm.user_id = ? AND bg.is_active = 1
       ORDER BY bg.created_at DESC`
    )
    .all(userId) as Record<string, unknown>[];

  const enriched = await Promise.all(groups.map(async (g) => {
    const items = await db
      .prepare(
        `SELECT id, item_type, title, payload_json, created_at
         FROM shared_batch_items WHERE batch_group_id = ? ORDER BY created_at DESC LIMIT 30`
      )
      .all(String(g.id)) as Record<string, unknown>[];
    return {
      ...g,
      items: items.map((i) => ({
        ...i,
        payload: i.payload_json ? JSON.parse(String(i.payload_json)) : {},
      })),
    };
  }));

  return NextResponse.json(enriched);
}

export async function POST(req: Request) {
  const userId = await getCurrentUserId();
  const db = await getDb();
  const body = (await req.json()) as {
    action: "create" | "join" | "share_item" | "leave";
    name?: string;
    join_code?: string;
    batch_group_id?: string;
    item_type?: string;
    title?: string;
    payload?: Record<string, unknown>;
  };

  if (body.action === "create") {
    const name = (body.name || "").trim();
    const joinCode = (body.join_code || Math.random().toString(36).slice(2, 8)).trim().toUpperCase();
    if (!name) return NextResponse.json({ error: "Group name is required" }, { status: 400 });
    const existing = await db.prepare("SELECT id FROM batch_groups WHERE UPPER(join_code) = ?").get(joinCode);
    if (existing) return NextResponse.json({ error: "Join code already in use" }, { status: 409 });
    const id = newId();
    await db.prepare("INSERT INTO batch_groups (id, join_code, name, created_by) VALUES (?, ?, ?, ?)").run(
      id,
      joinCode,
      name,
      userId
    );
    await db.prepare("INSERT INTO batch_memberships (id, batch_group_id, user_id) VALUES (?, ?, ?)").run(
      newId(),
      id,
      userId
    );
    return NextResponse.json({ id, join_code: joinCode, name }, { status: 201 });
  }

  if (body.action === "join") {
    const joinCode = (body.join_code || "").trim().toUpperCase();
    const g = await db
      .prepare("SELECT id, name FROM batch_groups WHERE UPPER(join_code) = ? AND is_active = 1")
      .get(joinCode) as { id: string; name: string } | undefined;
    if (!g) return NextResponse.json({ error: "Join code not found" }, { status: 404 });
    await db.prepare(
      "INSERT OR IGNORE INTO batch_memberships (id, batch_group_id, user_id) VALUES (?, ?, ?)"
    ).run(newId(), g.id, userId);
    return NextResponse.json({ joined: true, id: g.id, name: g.name });
  }

  if (body.action === "share_item") {
    if (!body.batch_group_id || !body.title?.trim()) {
      return NextResponse.json({ error: "batch_group_id and title are required" }, { status: 400 });
    }
    const member = await db
      .prepare("SELECT id FROM batch_memberships WHERE batch_group_id = ? AND user_id = ?")
      .get(body.batch_group_id, userId);
    if (!member) return NextResponse.json({ error: "Not a member of this group" }, { status: 403 });
    const id = newId();
    await db.prepare(
      "INSERT INTO shared_batch_items (id, batch_group_id, item_type, title, payload_json, submitted_by) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(
      id,
      body.batch_group_id,
      body.item_type || "notice",
      body.title.trim(),
      JSON.stringify(body.payload || {}),
      userId
    );
    return NextResponse.json({ id }, { status: 201 });
  }

  if (body.action === "leave" && body.batch_group_id) {
    await db.prepare("DELETE FROM batch_memberships WHERE batch_group_id = ? AND user_id = ?").run(
      body.batch_group_id,
      userId
    );
    return NextResponse.json({ left: true });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
