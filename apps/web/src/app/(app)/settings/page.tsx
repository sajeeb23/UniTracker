"use client";

import React, { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Bell, Send } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/app/providers";

interface RuleRow {
  id: string;
  entity_type: string;
  stage: string;
  offset_minutes: number;
  max_snoozes: number;
  snooze_duration_min: number;
  priority: string;
  is_enabled: boolean;
}

export default function SettingsPage() {
  const { user } = useAuth();
  const [pushStatus, setPushStatus] = useState<string | null>(null);

  const { data: rules = [] } = useQuery({
    queryKey: ["reminder-rules"],
    queryFn: () => api.get<RuleRow[]>("/reminders/rules"),
  });

  const testPush = useMutation({
    mutationFn: () => api.post<{ sent: number; message?: string }>("/notifications/test"),
    onSuccess: (res) => setPushStatus(res.message || `Sent test notification to ${res.sent} device(s).`),
  });

  const enableWebPush = async () => {
    try {
      const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!("Notification" in window) || !("serviceWorker" in navigator)) {
        setPushStatus("Browser does not support Web Push notifications.");
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setPushStatus("Notification permission denied.");
        return;
      }
      if (!vapid) {
        setPushStatus("Permission granted! Set NEXT_PUBLIC_VAPID_PUBLIC_KEY to enable background Web Push.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapid,
      });
      await api.post("/devices", {
        platform: "web",
        device_name: navigator.userAgent.slice(0, 60),
        web_push_sub: sub.toJSON(),
      });
      setPushStatus("Web Push device registered successfully!");
    } catch (err) {
      setPushStatus(err instanceof Error ? err.message : "Failed to enable Web Push");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Settings &amp; Escalation Engine</h1>
        <p className="text-xs text-slate-400">
          Student ID: {user?.student_id} · {user?.programme} · Timezone: {user?.timezone}
        </p>
      </div>

      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-white">Web Push &amp; Device Alerts</h2>
            <p className="text-xs text-slate-400">
              Enable browser push alongside your Android app for redundant zero-miss delivery.
            </p>
          </div>
          <div className="flex gap-2">
            <button onClick={enableWebPush} className="btn-primary text-xs">
              <Bell className="h-3.5 w-3.5" /> Enable Web Push
            </button>
            <button onClick={() => testPush.mutate()} className="btn-secondary text-xs">
              <Send className="h-3.5 w-3.5" /> Test Alert
            </button>
          </div>
        </div>
        {pushStatus && <p className="rounded-lg bg-slate-950/70 px-3 py-2 text-xs text-indigo-300">{pushStatus}</p>}
      </div>

      <div className="card p-5">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-300">
          Escalation State Machine Rules
        </h2>
        <div className="space-y-2">
          {rules.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-950/60 px-4 py-3 text-xs"
            >
              <div>
                <p className="font-semibold text-white">{r.stage}</p>
                <p className="text-slate-400">
                  {r.entity_type} · offset {r.offset_minutes}m · priority {r.priority}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {r.max_snoozes > 0 && (
                  <span className="rounded bg-amber-500/20 px-2 py-0.5 text-amber-300">
                    Snooze {r.snooze_duration_min}m (Max {r.max_snoozes})
                  </span>
                )}
                <span className={`rounded px-2 py-0.5 ${r.is_enabled ? "bg-emerald-500/20 text-emerald-300" : "bg-slate-800 text-slate-400"}`}>
                  {r.is_enabled ? "ENABLED" : "OFF"}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
