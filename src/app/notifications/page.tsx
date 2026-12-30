"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Bell, CalendarClock, Check, Clock, Plus, Trash2, Video } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import type { ReminderRuleConfig, UserSettings } from "@/lib/types";

interface NotifRow {
  id: string;
  entity_type: string;
  stage: string;
  title: string;
  body: string;
  deep_link: string | null;
  state: string;
  scheduled_for: string;
  snooze_count: number;
  max_snoozes: number;
}

const FILTER_TABS = [
  { key: "all", label: "All" },
  { key: "routine_slot", label: "Class Reminders" },
  { key: "missed_class", label: "Missed Classes" },
  { key: "assignment_deadline", label: "Assignments" },
  { key: "ct_quiz", label: "CT / Quiz" },
];

export default function NotificationsPage() {
  const [logs, setLogs] = useState<NotifRow[]>([]);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [rules, setRules] = useState<ReminderRuleConfig[]>([]);
  const [snoozeCap, setSnoozeCap] = useState(2);
  const [filter, setFilter] = useState("all");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [n, s] = await Promise.all([
      fetch("/api/notifications", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/settings", { cache: "no-store" }).then((r) => r.json()),
    ]);
    setLogs(n.notifications || []);
    setSettings(s);
    setRules(s.reminder_rules || []);
    setSnoozeCap(s.snooze_cap ?? 2);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (id: string, action: "snooze" | "acknowledge" | "dismiss") => {
    const resp = await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notification_id: id, action }),
    });
    const d = await resp.json();
    if (!resp.ok) setMsg(d.error || "Action failed");
    await load();
  };

  const enablePush = async () => {
    if (!("Notification" in window) || !("serviceWorker" in navigator)) {
      setMsg("Browser does not support Web Push.");
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      setMsg("Notification permission denied.");
      return;
    }
    const reg = await navigator.serviceWorker.register("/sw.js");
    await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "register_push",
        platform: "web",
        label: navigator.userAgent.slice(0, 60),
        subscription: { scope: reg.scope, granted: true },
      }),
    });
    setMsg("Browser push notifications enabled.");
  };

  const saveRules = async () => {
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reminder_rules: rules.filter((r) => r.label.trim()),
        snooze_cap: snoozeCap,
      }),
    });
    setMsg("Reminder rules updated.");
    await load();
  };

  const visible =
    filter === "all" ? logs : logs.filter((l) => l.entity_type === filter);

  const badgeIcon = (entityType: string) => {
    if (entityType === "missed_class") return <AlertTriangle className="h-4 w-4 text-rose-500" />;
    if (entityType === "routine_slot") return <Video className="h-4 w-4 text-blue-600" />;
    if (entityType === "ct_quiz") return <CalendarClock className="h-4 w-4 text-amber-500" />;
    return <Clock className="h-4 w-4 text-blue-500" />;
  };

  return (
    <AppShell
      title="Notifications"
      subtitle="Class reminders, missed-class alerts, assignment deadlines, and upcoming CT alerts"
      alertCount={logs.filter((l) => l.state === "scheduled" || l.state === "snoozed").length}
      rightAction={
        <button onClick={enablePush} className="btn-primary py-1.5 text-xs">
          <Bell className="h-3.5 w-3.5" /> Enable Browser Alerts
        </button>
      }
    >
      <div className="space-y-5">
        {msg && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-800">
            {msg}
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {FILTER_TABS.map((t) => {
            const count =
              t.key === "all"
                ? logs.length
                : logs.filter((l) => l.entity_type === t.key).length;
            return (
              <button
                key={t.key}
                onClick={() => setFilter(t.key)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  filter === t.key
                    ? "bg-blue-600 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {t.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <section className="space-y-2.5 lg:col-span-2">
            {visible.length === 0 ? (
              <div className="card p-10 text-center text-sm text-slate-500">
                No alerts in this category right now.
              </div>
            ) : (
              visible.map((l) => (
                <div
                  key={l.id}
                  className={`card flex flex-wrap items-start justify-between gap-3 p-4 ${
                    l.entity_type === "missed_class" ? "border-rose-200 bg-rose-50/30" : ""
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 rounded-xl bg-slate-50 p-2">{badgeIcon(l.entity_type)}</div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{l.title}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{l.body}</p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {l.state} · {new Date(l.scheduled_for).toLocaleString()}
                        {l.max_snoozes > 0 ? ` · Snoozes ${l.snooze_count}/${l.max_snoozes}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {l.deep_link && (
                      <a href={l.deep_link} target="_blank" rel="noreferrer" className="btn-primary py-1 text-xs">
                        Join
                      </a>
                    )}
                    {l.max_snoozes > 0 && l.snooze_count < l.max_snoozes && (
                      <button onClick={() => act(l.id, "snooze")} className="btn-secondary py-1 text-xs">
                        Snooze 5m
                      </button>
                    )}
                    {l.state !== "acknowledged" && (
                      <button onClick={() => act(l.id, "acknowledge")} className="btn-ghost py-1 text-xs">
                        <Check className="h-3.5 w-3.5" /> Read
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </section>

          {/* Configurable Reminder Intervals */}
          <section className="card h-fit p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Reminder Rules</h2>
              <button
                onClick={() =>
                  setRules([
                    ...rules,
                    { id: `r-${Date.now()}`, label: "", offset_minutes: -60, enabled: true },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>
            {rules.length === 0 && (
              <p className="text-xs text-slate-500">
                Add custom minute offsets (e.g. <code>-1440</code> for 24h before deadline).
              </p>
            )}
            <div className="space-y-2">
              {rules.map((r, i) => (
                <div key={r.id} className="grid grid-cols-12 items-center gap-1.5">
                  <input
                    className="input col-span-6 py-1.5 text-xs"
                    placeholder="Label"
                    value={r.label}
                    onChange={(e) => {
                      const n = [...rules];
                      n[i] = { ...r, label: e.target.value };
                      setRules(n);
                    }}
                  />
                  <input
                    type="number"
                    className="input col-span-4 py-1.5 text-xs"
                    value={r.offset_minutes}
                    onChange={(e) => {
                      const n = [...rules];
                      n[i] = { ...r, offset_minutes: Number(e.target.value) };
                      setRules(n);
                    }}
                  />
                  <button
                    onClick={() => setRules(rules.filter((_, idx) => idx !== i))}
                    className="col-span-2 flex justify-center text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-slate-600">Snooze Cap</span>
              <input
                type="number"
                min={0}
                max={5}
                className="input w-16 py-1 text-center text-xs"
                value={snoozeCap}
                onChange={(e) => setSnoozeCap(Number(e.target.value))}
              />
            </div>
            <button onClick={saveRules} disabled={!settings} className="btn-primary w-full text-xs">
              Save Rules
            </button>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
