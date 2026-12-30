import { Linking } from "react-native";
import notifee, { AlarmType, EventType, TriggerType, type Event } from "@notifee/react-native";
import { router } from "expo-router";
import { api } from "@/lib/api";
import { CHANNELS } from "@/notifications/channels";

export async function handleNotificationEvent({ type, detail }: Event): Promise<void> {
  if (type !== EventType.ACTION_PRESS && type !== EventType.PRESS) return;

  const data = (detail.notification?.data || {}) as Record<string, string>;
  const actionId = detail.pressAction?.id || "open";
  const logId = data.log_id;

  if (actionId === "join_class") {
    if (logId) {
      api.post(`/notifications/${logId}/action`, { action: "join_class" }).catch(() => {});
    }
    if (data.meet_url) {
      await Linking.openURL(data.meet_url);
    }
    return;
  }

  if (actionId === "snooze_5m" && logId) {
    const snoozeCount = Number(data.snooze_count || 0);
    const maxSnoozes = Number(data.max_snoozes || 2);
    if (snoozeCount >= maxSnoozes) return;

    await api.post(`/notifications/${logId}/action`, { action: "snooze_5m" }).catch(() => {});
    const nextTs = Date.now() + 5 * 60 * 1000;
    const nextCount = snoozeCount + 1;
    await notifee.createTriggerNotification(
      {
        id: `${logId}-snooze-${nextCount}`,
        title: detail.notification?.title || "Class Alert (Snoozed)",
        body: detail.notification?.body || "",
        data: { ...data, snooze_count: String(nextCount) },
        android: {
          channelId: CHANNELS.CRITICAL_CLASS_ALERT,
          actions:
            nextCount < maxSnoozes
              ? [
                  { title: "Join Class", pressAction: { id: "join_class", launchActivity: "default" } },
                  { title: `Snooze 5m (${maxSnoozes - nextCount} left)`, pressAction: { id: "snooze_5m" } },
                ]
              : [{ title: "Join Class (Final Alert)", pressAction: { id: "join_class", launchActivity: "default" } }],
        },
      },
      {
        type: TriggerType.TIMESTAMP,
        timestamp: nextTs,
        alarmManager: { type: AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE },
      }
    );
    return;
  }

  if (actionId === "attended" && logId) {
    await api.post(`/notifications/${logId}/action`, { action: "attended" }).catch(() => {});
    return;
  }

  if (actionId === "missed") {
    router.push({
      pathname: "/attendance-gate",
      params: {
        slot_id: data.slot_id || "",
        class_date: data.class_date || "",
        log_id: logId || "",
      },
    });
    return;
  }

  if (actionId === "acknowledge" && logId) {
    await api.post(`/notifications/${logId}/action`, { action: "acknowledge" }).catch(() => {});
  }
}
