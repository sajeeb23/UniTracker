"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bell, Clock, MapPin, Video } from "lucide-react";
import type { DashboardPayload, TodayClass } from "@unitracker/shared";
import { api } from "@/lib/api";
import { LEAD_KEY } from "@/components/AlarmWatcher";

const CHOICES = [
  { status: "attended", label: "Attended", on: "bg-emerald-600 text-white border-emerald-600" },
  { status: "missed", label: "Missed", on: "bg-rose-600 text-white border-rose-600" },
  { status: "cancelled", label: "Canceled", on: "bg-slate-600 text-white border-slate-600" },
] as const;

export function TodayClasses({ data }: { data: DashboardPayload }) {
  const qc = useQueryClient();
  const classes = data.today_classes ?? [];
  const next = data.hero_class;
  const [lead, setLead] = useState("15");
  const [permission, setPermission] = useState("unsupported");

  useEffect(() => {
    try {
      setLead(window.localStorage.getItem(LEAD_KEY) || "15");
    } catch {
      // storage blocked: keep the default
    }
    if ("Notification" in window) setPermission(Notification.permission);
  }, []);

  const changeLead = (value: string) => {
    setLead(value);
    try {
      window.localStorage.setItem(LEAD_KEY, value);
    } catch {
      // storage blocked: the choice lasts until reload
    }
  };

  const log = useMutation({
    mutationFn: ({ c, status }: { c: TodayClass; status: string }) =>
      api.post("/attendance/log", { slot_id: c.slot_id, class_date: c.class_date, status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["courses"] });
      qc.invalidateQueries({ queryKey: ["attendance-pending"] });
    },
  });

  const today = new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: data.timezone,
  });

  return (
    <section className="card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">Today&apos;s classes · {today}</h2>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <label className="flex items-center gap-1">
            Alarm
            <select className="input !w-auto py-1 text-xs" value={lead} onChange={(e) => changeLead(e.target.value)}>
              <option value="10">10 min before</option>
              <option value="15">15 min before</option>
            </select>
          </label>
          {permission === "default" && (
            <button className="btn-secondary py-1 text-xs" onClick={() => Notification.requestPermission().then(setPermission)}>
              <Bell className="h-3.5 w-3.5" /> Allow notifications
            </button>
          )}
        </div>
      </div>

      {classes.length === 0 ? (
        <p className="text-sm text-slate-500">
          No classes today.
          {next ? ` Next: ${next.course_code} on ${next.class_date} at ${next.start_time}.` : ""}{" "}
          <Link href="/routine" className="font-semibold text-blue-600 hover:underline">
            Edit routine
          </Link>
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {classes.map((c) => {
            const ended = Date.now() >= Date.parse(c.end_utc);
            const unlogged = !c.attendance_status || c.attendance_status === "pending";
            return (
              <div
                key={c.slot_id}
                className={clsx(
                  "rounded-xl border p-4",
                  ended && unlogged ? "border-amber-300 bg-amber-50" : "border-blue-100 bg-white"
                )}
              >
                <p className="text-sm font-semibold text-slate-900">
                  {c.course_code}: {c.course_title}
                </p>
                <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                  <Clock className="h-3 w-3" /> {c.start_time}–{c.end_time}
                </p>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                  <MapPin className="h-3 w-3" /> {c.room_location || (c.delivery_mode === "online" ? "Online" : "On campus")}
                  {" · "}
                  {c.is_lab ? "Lab" : "Theory"}
                </p>
                {ended && unlogged && <p className="mt-2 text-xs font-semibold text-amber-700">Class ended. Did you attend?</p>}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  {c.meet_url ? (
                    <a href={c.meet_url} target="_blank" rel="noreferrer" className="btn-primary py-1.5 text-xs">
                      <Video className="h-3.5 w-3.5" /> {c.is_lab ? "Join lab" : "Join class"}
                    </a>
                  ) : (
                    <span />
                  )}
                  <div className="flex gap-1">
                    {CHOICES.map((choice) => {
                      const active = c.attendance_status === choice.status;
                      const nextStatus = active ? "pending" : choice.status;
                      return (
                        <button
                          key={choice.status}
                          disabled={log.isPending}
                          aria-pressed={active}
                          title={active ? `Click to undo ${choice.label}` : `Mark as ${choice.label}`}
                          onClick={() => log.mutate({ c, status: nextStatus })}
                          className={clsx(
                            "rounded-lg border px-2 py-1 text-xs font-medium disabled:opacity-40",
                            active ? choice.on : "border-blue-100 text-slate-600 hover:bg-blue-50"
                          )}
                        >
                          {choice.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {log.isError && <p className="mt-2 text-xs text-rose-600">Attendance was not saved. Try again.</p>}
    </section>
  );
}
