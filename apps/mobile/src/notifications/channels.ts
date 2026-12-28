import notifee, { AndroidImportance, AndroidVisibility } from "@notifee/react-native";

export const CHANNELS = {
  CRITICAL_CLASS_ALERT: "CRITICAL_CLASS_ALERT",
  SUBMISSION_ESCALATION: "SUBMISSION_ESCALATION",
  ATTENDANCE_GATE: "ATTENDANCE_GATE",
} as const;

export async function ensureNotificationChannels(): Promise<void> {
  await notifee.requestPermission();

  await notifee.createChannel({
    id: CHANNELS.CRITICAL_CLASS_ALERT,
    name: "Class Join Alerts (Critical)",
    description: "Urgent class-start alerts with direct Join Class and Snooze 5m (Max 2)",
    importance: AndroidImportance.HIGH,
    visibility: AndroidVisibility.PUBLIC,
    sound: "default",
    vibration: true,
    bypassDnd: true,
  });

  await notifee.createChannel({
    id: CHANNELS.SUBMISSION_ESCALATION,
    name: "Deadline Escalations",
    description: "T-72h, T-24h draft check, T-6h, and T-2h submission warnings",
    importance: AndroidImportance.HIGH,
    visibility: AndroidVisibility.PUBLIC,
    sound: "default",
    vibration: true,
  });

  await notifee.createChannel({
    id: CHANNELS.ATTENDANCE_GATE,
    name: "Attendance Gate",
    description: "End-of-slot prompt to log Attended vs Missed",
    importance: AndroidImportance.DEFAULT,
    sound: "default",
    vibration: true,
  });
}
