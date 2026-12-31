import { NextResponse } from "next/server";
import { getCurrentUserId, getUserSettings } from "@/lib/context";
import { activeCourse, VISIBLE_ALERT } from "@/lib/active";
import { getDb, newId } from "@/lib/db";
import { getTodayInTimezone } from "@/lib/grading";

function syncUpcomingEscalations(userId: string) {
  const db = getDb();
  const settings = getUserSettings(userId);
  const rules = settings.reminder_rules.filter((r) => r.enabled);
  const { date: todayDate, weekday: todayWeekday } = getTodayInTimezone(settings.timezone);
  const tomorrowWeekday = (todayWeekday + 1) % 7;
  const now = new Date();
  const horizonMs = 7 * 24 * 3600_000;

  const insert = db.prepare(
    `INSERT OR IGNORE INTO notification_logs (id, user_id, entity_type, entity_id, stage, title, body, deep_link, idempotency_key, state, scheduled_for, max_snoozes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?)`
  );

  // 1. Class reminders (today & tomorrow)
  const slots = db
    .prepare(
      `SELECT rs.*, c.code AS course_code, c.title AS course_title
       FROM routine_slots rs JOIN courses c ON c.id = rs.course_id
       WHERE rs.user_id = ? AND rs.is_active = 1 AND rs.day_of_week IN (?, ?) AND ${activeCourse("c")}`
    )
    .all(userId, todayWeekday, tomorrowWeekday) as Array<Record<string, unknown>>;

  for (const s of slots) {
    const isToday = Number(s.day_of_week) === todayWeekday;
    const label = isToday ? "Today" : "Tomorrow";
    const classIdem = `slot:${s.id}:${todayDate}:${isToday ? "today" : "tmrw"}`;
    insert.run(
      newId(),
      userId,
      "routine_slot",
      String(s.id),
      "class_reminder",
      `${label}: ${s.course_code} (${s.start_time}–${s.end_time})`,
      `${s.course_title} · ${s.mode}${s.room_or_platform ? ` (${s.room_or_platform})` : ""}`,
      (s.meet_url as string) || null,
      classIdem,
      new Date(now.getTime() + (isToday ? 0 : 86400_000)).toISOString(),
      settings.snooze_cap
    );
  }

  // 2. Missed-class alerts from real attendance logs
  const missedRows = db
    .prepare(
      `SELECT al.id, al.class_date, al.reason, c.code AS course_code, c.title AS course_title, c.max_absences,
              (SELECT COUNT(*) FROM attendance_logs x WHERE x.user_id = al.user_id AND x.course_id = al.course_id AND x.status = 'missed') AS total_missed
       FROM attendance_logs al JOIN courses c ON c.id = al.course_id
       WHERE al.user_id = ? AND al.status = 'missed' AND ${activeCourse("c")}
       ORDER BY al.class_date DESC LIMIT 20`
    )
    .all(userId) as Array<Record<string, unknown>>;

  for (const m of missedRows) {
    const maxAbs = Number(m.max_absences || 0);
    const totalMissed = Number(m.total_missed || 0);
    const skipsLeft = maxAbs > 0 ? maxAbs - totalMissed : null;
    const warnSuffix =
      skipsLeft !== null ? (skipsLeft <= 0 ? ` · ⚠ ${skipsLeft} safe skips left!` : ` · ${skipsLeft} safe skips left`) : "";
    insert.run(
      newId(),
      userId,
      "missed_class",
      String(m.id),
      "missed_class_alert",
      `Missed class: ${m.course_code} (${m.class_date})`,
      `${m.course_title}${m.reason ? ` — ${m.reason}` : ""}${warnSuffix}`,
      null,
      `missed:${m.id}`,
      new Date(String(m.class_date) + "T12:00:00Z").toISOString(),
      0
    );
  }

  // 3. Assignment deadlines & Upcoming CT/Quiz alerts
  const assessments = db
    .prepare(
      `SELECT a.*, c.code AS course_code FROM assessments a
       JOIN courses c ON c.id = a.course_id
       WHERE a.user_id = ? AND a.status NOT IN ('submitted','verified','graded') AND ${activeCourse("c")}`
    )
    .all(userId) as Array<Record<string, unknown>>;

  for (const a of assessments) {
    const catLower = String(a.category || "").toLowerCase();
    const isExamLike = /\b(ct|quiz|test|viva|mid|final|exam)\b/i.test(catLower);
    const dueStr = a.due_at as string | null;

    if (!dueStr) continue;
    const dueMs = new Date(dueStr).getTime();
    if (Number.isNaN(dueMs)) continue;

    // Auto-alert for upcoming CT/Quiz/Assignment within 7 days even if user hasn't customized offset rules
    if (dueMs >= now.getTime() - 86400_000 && dueMs - now.getTime() <= horizonMs) {
      const entityType = isExamLike ? "ct_quiz" : "assignment_deadline";
      const overdue = dueMs < now.getTime();
      insert.run(
        newId(),
        userId,
        entityType,
        String(a.id),
        overdue ? "overdue" : isExamLike ? "upcoming_ct" : "deadline",
        `${overdue ? "OVERDUE" : isExamLike ? `Upcoming ${a.category}` : "Deadline"} · ${a.course_code}`,
        `${a.title} · Due ${new Date(dueStr).toLocaleString()} (weight ${a.weight})`,
        null,
        `upcoming:${a.id}:${overdue ? "od" : "up"}`,
        dueStr,
        0
      );
    }

    // Also evaluate user-configured offset escalation rules
    for (const rule of rules) {
      const fireMs = dueMs + rule.offset_minutes * 60_000;
      if (fireMs - now.getTime() <= horizonMs && fireMs >= now.getTime() - 3600_000) {
        insert.run(
          newId(),
          userId,
          "assessment",
          String(a.id),
          rule.label,
          `${rule.label} · ${a.course_code}`,
          `${a.title} (weight ${a.weight})`,
          null,
          `assess:${a.id}:${rule.id}`,
          new Date(fireMs).toISOString(),
          0
        );
      }
    }
  }
}

export async function GET() {
  const userId = getCurrentUserId();
  syncUpcomingEscalations(userId);
  const db = getDb();
  const logs = db
    .prepare(
      `SELECT * FROM notification_logs
       WHERE user_id = ? AND state != 'cancelled' AND ${VISIBLE_ALERT}
       ORDER BY CASE WHEN state IN ('scheduled','snoozed') THEN 0 ELSE 1 END, scheduled_for ASC LIMIT 80`
    )
    .all(userId);
  const subs = db
    .prepare("SELECT id, platform, label, created_at FROM push_subscriptions WHERE user_id = ?")
    .all(userId);
  return NextResponse.json({ notifications: logs, subscriptions: subs });
}

export async function POST(req: Request) {
  const userId = getCurrentUserId();
  const db = getDb();
  const body = (await req.json()) as {
    action: "snooze" | "acknowledge" | "dismiss" | "register_push";
    notification_id?: string;
    platform?: string;
    label?: string;
    subscription?: Record<string, unknown>;
  };

  if (body.action === "register_push" && body.subscription) {
    const id = newId();
    db.prepare(
      "INSERT INTO push_subscriptions (id, user_id, platform, label, subscription_json) VALUES (?, ?, ?, ?, ?)"
    ).run(id, userId, body.platform || "web", body.label || "Browser", JSON.stringify(body.subscription));
    return NextResponse.json({ id, registered: true }, { status: 201 });
  }

  if (!body.notification_id) {
    return NextResponse.json({ error: "notification_id required" }, { status: 400 });
  }
  const log = db
    .prepare("SELECT * FROM notification_logs WHERE id = ? AND user_id = ?")
    .get(body.notification_id, userId) as Record<string, unknown> | undefined;
  if (!log) return NextResponse.json({ error: "Notification not found" }, { status: 404 });

  if (body.action === "snooze") {
    const count = Number(log.snooze_count || 0);
    const max = Number(log.max_snoozes ?? 2);
    if (count >= max) {
      return NextResponse.json({ error: `Snooze limit reached (${max}/${max})` }, { status: 409 });
    }
    const nextFire = new Date(Date.now() + 5 * 60_000).toISOString();
    db.prepare(
      "UPDATE notification_logs SET state = 'snoozed', snooze_count = ?, scheduled_for = ?, action_taken = 'snooze_5m', updated_at = datetime('now') WHERE id = ? AND user_id = ?"
    ).run(count + 1, nextFire, body.notification_id, userId);
    return NextResponse.json({ state: "snoozed", snooze_count: count + 1, next_fire_at: nextFire });
  }

  const nextState = body.action === "acknowledge" ? "acknowledged" : "cancelled";
  db.prepare(
    "UPDATE notification_logs SET state = ?, action_taken = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?"
  ).run(nextState, body.action, body.notification_id, userId);
  return NextResponse.json({ state: nextState });
}
