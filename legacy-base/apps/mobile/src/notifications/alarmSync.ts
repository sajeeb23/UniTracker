import notifee, { AlarmType, TriggerType, type AndroidAction } from "@notifee/react-native";
import { api } from "@/lib/api";
import { CHANNELS } from "@/notifications/channels";

interface UpcomingNotificationItem {
  id: string;
  entity_type: string;
  entity_id: string;
  stage: string;
  scheduled_for: string;
  snooze_count: number;
  max_snoozes: number;
  payload: {
    title?: string;
    body?: string;
    meet_url?: string;
    slot_id?: string;
    class_date?: string;
    channel_id?: string;
  };
}

function buildActions(item: UpcomingNotificationItem): AndroidAction[] {
  if (item.entity_type === "routine_slot") {
    const actions: AndroidAction[] = [
      { title: "Join Class", pressAction: { id: "join_class", launchActivity: "default" } },
    ];
    if (item.snooze_count < item.max_snoozes) {
      actions.push({
        title: `Snooze 5m (${item.max_snoozes - item.snooze_count} left)`,
        pressAction: { id: "snooze_5m" },
      });
    }
    return actions;
  }
  if (item.entity_type === "attendance_gate") {
    return [
      { title: "Attended", pressAction: { id: "attended" } },
      { title: "Missed (Reason)", pressAction: { id: "missed", launchActivity: "default" } },
    ];
  }
  return [
    { title: "Open Task", pressAction: { id: "open", launchActivity: "default" } },
    { title: "Acknowledge", pressAction: { id: "acknowledge" } },
  ];
}

/**
 * Pulls the next 48h escalation window from FastAPI and schedules exact offline
 * Android local alarms so class-join alerts fire even with flaky Wi-Fi / Doze mode.
 */
export async function syncLocalExactAlarms(hours = 48): Promise<number> {
  const items = await api.get<UpcomingNotificationItem[]>(`/notifications/upcoming-window?hours=${hours}`);
  await notifee.cancelTriggerNotifications();

  const nowMs = Date.now();
  let scheduled = 0;

  for (const item of items) {
    const ts = new Date(item.scheduled_for).getTime();
    if (Number.isNaN(ts) || ts <= nowMs + 5_000) continue;

    await notifee.createTriggerNotification(
      {
        id: item.id,
        title: item.payload.title || "UniTracker Alert",
        body: item.payload.body || "",
        data: {
          log_id: item.id,
          entity_type: item.entity_type,
          entity_id: item.entity_id,
          meet_url: item.payload.meet_url || "",
          slot_id: item.payload.slot_id || "",
          class_date: item.payload.class_date || "",
          snooze_count: String(item.snooze_count),
          max_snoozes: String(item.max_snoozes),
        },
        android: {
          channelId: item.payload.channel_id || CHANNELS.CRITICAL_CLASS_ALERT,
          pressAction: { id: "default" },
          actions: buildActions(item),
          autoCancel: item.entity_type !== "routine_slot",
        },
      },
      {
        type: TriggerType.TIMESTAMP,
        timestamp: ts,
        alarmManager: {
          type: AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE,
        },
      }
    );
    scheduled += 1;
  }

  return scheduled;
}
