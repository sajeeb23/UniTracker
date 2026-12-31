"use client";

import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell, Video } from "lucide-react";
import type { DashboardPayload } from "@unitracker/shared";
import { api } from "@/lib/api";
import { formatTime12h } from "@/lib/time";

const SNOOZE_MS = 5 * 60_000;
const MAX_SNOOZES = 2;
export const LEAD_KEY = "ut_alarm_lead_min";

interface Alarm {
  key: string;
  text: string;
  url: string | null;
}

interface AlarmState {
  snoozes: number;
  quietUntil: number; // Infinity once dismissed
}

/** Class and deadline reminders. They only fire while the site is open in a tab. */
export function AlarmWatcher() {
  const { data } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.get<DashboardPayload>("/dashboard"),
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
  });
  const [now, setNow] = useState(() => Date.now());
  const [states, setStates] = useState<Record<string, AlarmState>>({});

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  const due: Alarm[] = [];
  if (data) {
    let lead = 15;
    try {
      lead = Number(window.localStorage.getItem(LEAD_KEY)) || 15;
    } catch {
      // storage blocked: keep the default
    }
    for (const c of data.today_classes ?? []) {
      const start = Date.parse(c.start_utc);
      if (!c.attendance_status && now >= start - lead * 60_000 && now < Date.parse(c.end_utc)) {
        due.push({
          key: `class:${c.slot_id}:${c.class_date}`,
          text: `${c.course_code} ${now < start ? "starts at" : "started at"} ${formatTime12h(c.start_time)}`,
          url: c.meet_url,
        });
      }
    }
    for (const t of data.tasks ?? []) {
      if (!t.due_at || ["submitted", "verified"].includes(t.status)) continue;
      const left = Date.parse(t.due_at) - now;
      if (left <= 0 || left > 24 * 3_600_000) continue;
      const stage = left <= 2 * 3_600_000 ? "2h" : "24h";
      due.push({
        key: `task:${t.id}:${stage}`,
        text: `${t.course_code}: ${t.title} is due within ${stage}`,
        url: null,
      });
    }
  }
  const visible = due.filter((a) => now >= (states[a.key]?.quietUntil ?? 0));
  const signature = visible.map((a) => `${a.key}#${states[a.key]?.snoozes ?? 0}`).join("|");

  useEffect(() => {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    for (const a of visible) {
      try {
        new Notification("UniTracker", { body: a.text, tag: `${a.key}#${states[a.key]?.snoozes ?? 0}` });
      } catch {
        // some mobile browsers only allow notifications from a service worker
      }
    }
    // notify once each time the set of due alarms changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const set = (key: string, next: AlarmState) => setStates((s) => ({ ...s, [key]: next }));

  if (visible.length === 0) return null;
  return (
    <div className="mb-4 space-y-2" role="alert">
      {visible.map((a) => {
        const snoozes = states[a.key]?.snoozes ?? 0;
        return (
          <div
            key={a.key}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
          >
            <span className="flex items-center gap-2 font-medium">
              <Bell className="h-4 w-4" /> {a.text}
            </span>
            <span className="flex gap-2">
              {a.url && (
                <a href={a.url} target="_blank" rel="noreferrer" className="btn-primary py-1.5 text-xs">
                  <Video className="h-3.5 w-3.5" /> Join
                </a>
              )}
              {snoozes < MAX_SNOOZES && (
                <button
                  className="btn-secondary py-1.5 text-xs"
                  onClick={() => set(a.key, { snoozes: snoozes + 1, quietUntil: Date.now() + SNOOZE_MS })}
                >
                  Snooze 5m
                </button>
              )}
              <button
                className="btn-secondary py-1.5 text-xs"
                onClick={() => set(a.key, { snoozes, quietUntil: Infinity })}
              >
                Dismiss
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
}
