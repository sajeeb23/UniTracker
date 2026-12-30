"use client";

import React, { useEffect, useState } from "react";
import { Bell, Lock, Plus, Trash2, Users } from "lucide-react";
import { Drawer } from "@/components/Drawer";
import type { ReminderRuleConfig, UserSettings } from "@/lib/types";

interface BatchItem {
  id: string;
  item_type: string;
  title: string;
  payload: Record<string, unknown>;
}

interface BatchGroup {
  id: string;
  join_code: string;
  name: string;
  items: BatchItem[];
}

interface NotifLog {
  id: string;
  stage: string;
  title: string;
  body: string;
  state: string;
  scheduled_for: string;
  deep_link: string | null;
  snooze_count: number;
  max_snoozes: number;
}

export function BatchAndAlertsDrawer({
  open,
  onClose,
  settings,
  onSettingsChanged,
}: {
  open: boolean;
  onClose: () => void;
  settings: UserSettings;
  onSettingsChanged: () => Promise<void>;
}) {
  const [tab, setTab] = useState<"alerts" | "batch">("alerts");
  const [rules, setRules] = useState<ReminderRuleConfig[]>([]);
  const [snoozeCap, setSnoozeCap] = useState(2);
  const [logs, setLogs] = useState<NotifLog[]>([]);
  const [pushMsg, setPushMsg] = useState<string | null>(null);

  const [groups, setGroups] = useState<BatchGroup[]>([]);
  const [groupName, setGroupName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [shareTitle, setShareTitle] = useState("");
  const [shareLink, setShareLink] = useState("");
  const [batchMsg, setBatchMsg] = useState<string | null>(null);

  const loadAll = async () => {
    const [n, b] = await Promise.all([
      fetch("/api/notifications").then((r) => r.json()),
      fetch("/api/batches").then((r) => r.json()),
    ]);
    setLogs(n.notifications || []);
    setGroups(b || []);
  };

  useEffect(() => {
    if (open) {
      setRules(settings.reminder_rules);
      setSnoozeCap(settings.snooze_cap);
      setPushMsg(null);
      setBatchMsg(null);
      loadAll().catch(() => {});
    }
  }, [open, settings]);

  const loadEscalationExample = () => {
    setRules([
      { id: "t72", label: "T-72h Prep", offset_minutes: -4320, enabled: true },
      { id: "t24", label: "T-24h Draft Check", offset_minutes: -1440, enabled: true },
      { id: "t6", label: "T-6h Final Check", offset_minutes: -360, enabled: true },
      { id: "t2", label: "T-2h Urgent", offset_minutes: -120, enabled: true },
    ]);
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
    await onSettingsChanged();
    await loadAll();
    setPushMsg("Escalation rules saved & queue refreshed.");
  };

  const actOnNotif = async (id: string, action: "snooze" | "acknowledge" | "dismiss") => {
    const resp = await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notification_id: id, action }),
    });
    const data = await resp.json();
    if (!resp.ok) setPushMsg(data.error || "Action failed");
    await loadAll();
  };

  const enableBrowserPush = async () => {
    if (!("Notification" in window) || !("serviceWorker" in navigator)) {
      setPushMsg("This browser does not support Web Push.");
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      setPushMsg("Notification permission denied.");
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
    setPushMsg("Service Worker & Web Push permission registered.");
  };

  const createGroup = async () => {
    if (!groupName.trim()) return;
    const resp = await fetch("/api/batches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", name: groupName.trim() }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      setBatchMsg(data.error || "Could not create group");
      return;
    }
    setGroupName("");
    setBatchMsg(`Created group! Share join code: ${data.join_code}`);
    await loadAll();
  };

  const joinGroup = async () => {
    if (!joinCode.trim()) return;
    const resp = await fetch("/api/batches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "join", join_code: joinCode.trim() }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      setBatchMsg(data.error || "Join code not found");
      return;
    }
    setJoinCode("");
    setBatchMsg(`Joined ${data.name}`);
    await loadAll();
  };

  const shareItem = async (groupId: string) => {
    if (!shareTitle.trim()) return;
    await fetch("/api/batches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "share_item",
        batch_group_id: groupId,
        item_type: shareLink.trim() ? "meet_link" : "notice",
        title: shareTitle.trim(),
        payload: shareLink.trim() ? { url: shareLink.trim() } : {},
      }),
    });
    setShareTitle("");
    setShareLink("");
    await loadAll();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Alerts & Batch Sharing"
      subtitle="Configurable escalation state machine + optional non-private group share codes"
    >
      <div className="mb-5 flex gap-1 rounded-xl bg-slate-100 p-1">
        <button
          onClick={() => setTab("alerts")}
          className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
            tab === "alerts" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"
          }`}
        >
          Escalations &amp; Push
        </button>
        <button
          onClick={() => setTab("batch")}
          className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
            tab === "batch" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"
          }`}
        >
          Batch Sharing
        </button>
      </div>

      {tab === "alerts" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="text-xs text-slate-600">
              <p className="font-semibold text-slate-900">Web Push Registration</p>
              <p>Android-ready service worker + configurable snooze cap</p>
            </div>
            <button onClick={enableBrowserPush} className="btn-primary text-xs">
              <Bell className="h-3.5 w-3.5" /> Enable Push
            </button>
          </div>

          {pushMsg && <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-700">{pushMsg}</p>}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Submission Escalation Intervals</span>
              <div className="flex gap-2">
                <button onClick={loadEscalationExample} className="text-xs font-medium text-blue-600 hover:underline">
                  Load T-72/24/6/2 example
                </button>
                <button
                  onClick={() =>
                    setRules([
                      ...rules,
                      { id: `r-${Date.now()}`, label: "", offset_minutes: -60, enabled: true },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600"
                >
                  <Plus className="h-3 w-3" /> Add
                </button>
              </div>
            </div>

            {rules.map((r, idx) => (
              <div key={r.id} className="grid grid-cols-12 items-center gap-2">
                <input
                  className="input col-span-6 py-1.5 text-xs"
                  placeholder="Label"
                  value={r.label}
                  onChange={(e) => {
                    const n = [...rules];
                    n[idx] = { ...r, label: e.target.value };
                    setRules(n);
                  }}
                />
                <input
                  className="input col-span-4 py-1.5 text-xs"
                  type="number"
                  placeholder="Min offset"
                  value={r.offset_minutes}
                  onChange={(e) => {
                    const n = [...rules];
                    n[idx] = { ...r, offset_minutes: Number(e.target.value) };
                    setRules(n);
                  }}
                />
                <button
                  onClick={() => setRules(rules.filter((_, i) => i !== idx))}
                  className="col-span-2 flex justify-center text-slate-400 hover:text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}

            <div className="flex items-center justify-between pt-1">
              <label className="text-xs text-slate-600">Class Alert Snooze Cap</label>
              <input
                type="number"
                min={0}
                max={5}
                className="input w-20 py-1 text-center text-xs"
                value={snoozeCap}
                onChange={(e) => setSnoozeCap(Number(e.target.value))}
              />
            </div>

            <button onClick={saveRules} className="btn-primary w-full text-xs">
              Save Rules &amp; Sync Queue
            </button>
          </div>

          {/* Upcoming Notification Queue */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Scheduled Queue ({logs.length})
            </p>
            <div className="space-y-2">
              {logs.length === 0 && (
                <p className="text-xs text-slate-500">No alerts queued yet.</p>
              )}
              {logs.map((l) => (
                <div key={l.id} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-900">{l.title}</p>
                      <p className="text-[11px] text-slate-500">{l.body}</p>
                      <p className="mt-0.5 text-[10px] text-blue-700">
                        {l.state} · Snoozes: {l.snooze_count}/{l.max_snoozes}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      {l.deep_link && (
                        <a href={l.deep_link} target="_blank" rel="noreferrer" className="btn-primary py-1 text-[11px]">
                          Join
                        </a>
                      )}
                      {l.max_snoozes > 0 && l.snooze_count < l.max_snoozes && (
                        <button onClick={() => actOnNotif(l.id, "snooze")} className="btn-secondary py-1 text-[11px]">
                          Snooze 5m
                        </button>
                      )}
                      <button onClick={() => actOnNotif(l.id, "acknowledge")} className="btn-ghost py-1 text-[11px]">
                        Ack
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "batch" && (
        <div className="space-y-5">
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              Grades, transcripts, CGPA, and retakes stay <strong>100% private</strong>. Groups only share routines, links, and notices.
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
              <p className="text-xs font-semibold text-slate-900">Create Group</p>
              <input
                className="input py-1.5 text-xs"
                placeholder="Group name"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
              />
              <button onClick={createGroup} className="btn-primary w-full py-1.5 text-xs">
                Create &amp; Generate Code
              </button>
            </div>
            <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
              <p className="text-xs font-semibold text-slate-900">Join via Code</p>
              <input
                className="input py-1.5 text-xs"
                placeholder="Enter join code"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
              />
              <button onClick={joinGroup} className="btn-secondary w-full py-1.5 text-xs">
                Join Group
              </button>
            </div>
          </div>

          {batchMsg && <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-700">{batchMsg}</p>}

          <div className="space-y-3">
            {groups.map((g) => (
              <div key={g.id} className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-blue-600" />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{g.name}</p>
                      <p className="text-xs text-slate-500">
                        Join Code: <strong className="text-blue-700">{g.join_code}</strong>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    className="input py-1.5 text-xs sm:col-span-2"
                    placeholder="Share notice or link title..."
                    value={shareTitle}
                    onChange={(e) => setShareTitle(e.target.value)}
                  />
                  <input
                    className="input py-1.5 text-xs"
                    placeholder="URL (optional)"
                    value={shareLink}
                    onChange={(e) => setShareLink(e.target.value)}
                  />
                  <button onClick={() => shareItem(g.id)} className="btn-secondary py-1.5 text-xs sm:col-span-3">
                    Share to Group
                  </button>
                </div>

                {g.items.length > 0 && (
                  <div className="space-y-1.5 border-t border-slate-100 pt-2.5">
                    {g.items.map((item) => (
                      <div key={item.id} className="flex items-center justify-between text-xs">
                        <span className="text-slate-700">
                          <span className="mr-1.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-blue-700">
                            {item.item_type}
                          </span>
                          {item.title}
                        </span>
                        {typeof item.payload?.url === "string" && (
                          <a href={item.payload.url} target="_blank" rel="noreferrer" className="font-medium text-blue-600 underline">
                            Open
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </Drawer>
  );
}
