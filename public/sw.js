self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data = {};
  try {
    data = event.data.json();
  } catch {
    data = { title: "UniTracker Alert", body: event.data.text() };
  }
  const actions = [];
  if (data.deep_link) {
    actions.push({ action: "join", title: "Join" });
  }
  actions.push({ action: "open", title: "Open" });

  event.waitUntil(
    self.registration.showNotification(data.title || "UniTracker", {
      body: data.body || "",
      data,
      actions,
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  if (event.action === "join" && data.deep_link) {
    event.waitUntil(clients.openWindow(data.deep_link));
    return;
  }
  event.waitUntil(clients.openWindow("/"));
});
