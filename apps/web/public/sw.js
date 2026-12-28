self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data = {};
  try {
    data = event.data.json();
  } catch {
    data = { title: "UniTracker Alert", body: event.data.text() };
  }

  const actions = [];
  if (data.entity_type === "routine_slot") {
    actions.push({ action: "join_class", title: "Join Class" });
    if ((data.snooze_count || 0) < (data.max_snoozes || 2)) {
      actions.push({ action: "snooze_5m", title: "Snooze 5m" });
    }
  } else if (data.entity_type === "attendance_gate") {
    actions.push({ action: "attended", title: "Attended" });
    actions.push({ action: "missed", title: "Missed" });
  } else {
    actions.push({ action: "open", title: "Open" });
  }

  event.waitUntil(
    self.registration.showNotification(data.title || "UniTracker Alert", {
      body: data.body || "",
      tag: data.log_id || `ut-${Date.now()}`,
      requireInteraction: data.entity_type === "routine_slot" || data.stage === "due_t_minus_2h",
      data,
      actions,
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const action = event.action || "open";

  if (action === "join_class" && data.meet_url) {
    event.waitUntil(clients.openWindow(data.meet_url));
    return;
  }

  if (action === "snooze_5m" || action === "attended" || action === "missed") {
    // Open the app with query params so authenticated client sends the action securely
    const url = `/?notif_id=${encodeURIComponent(data.log_id || "")}&action=${encodeURIComponent(action)}`;
    event.waitUntil(clients.openWindow(url));
    return;
  }

  event.waitUntil(clients.openWindow("/"));
});
