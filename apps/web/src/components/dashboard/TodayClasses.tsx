"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Calendar, Clock, MapPin, Video } from "lucide-react";
import type { DashboardPayload, TodayClass } from "@unitracker/shared";
import { api } from "@/lib/api";
import { LEAD_KEY } from "@/components/AlarmWatcher";
import { formatTime12h } from "@/lib/time";

const CHOICES = [
  { status: "attended", label: "Attended", on: "bg-emerald-600 text-white border-emerald-600" },
  { status: "missed", label: "Missed", on: "bg-rose-600 text-white border-rose-600" },
  { status: "cancelled", label: "Canceled", on: "bg-slate-600 text-white border-slate-600" },
] as const;

function localDateIso(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function TodayClasses({ data }: { data: DashboardPayload }) {
  const qc = useQueryClient();
  const todayIso = localDateIso(0);
  const yesterdayIso = localDateIso(-1);
  const [selectedDate, setSelectedDate] = useState(todayIso);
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

  const { data: dateClasses, isLoading: loadingDate } = useQuery({
    queryKey: ["attendance-by-date", selectedDate],
    queryFn: () => api.get<TodayClass[]>(`/attendance/by-date?date=${selectedDate}`),
  });

  const classes = dateClasses ?? (selectedDate === todayIso ? data.today_classes ?? [] : []);

  const log = useMutation({
    mutationFn: ({ c, status }: { c: TodayClass; status: string }) =>
      api.post("/attendance/log", { slot_id: c.slot_id, class_date: c.class_date, status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["attendance-by-date", selectedDate] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["courses"] });
      qc.invalidateQueries({ queryKey: ["attendance-pending"] });
    },
  });

  const formattedDate = new Date(`${selectedDate}T12:00:00`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: data.timezone,
  });

  return (
    <section className="card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
            Class Attendance Log · {formattedDate}
          </h2>
          <p className="text-xs text-slate-500">
            Pick any date (today or a past day) to mark Attended, Missed, or Canceled.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <button
            type="button"
            onClick={() => setSelectedDate(yesterdayIso)}
            className={clsx(
              "rounded-lg border px-2.5 py-1 font-medium transition",
              selectedDate === yesterdayIso
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-blue-100 bg-white text-slate-700 hover:bg-blue-50"
            )}
          >
            Yesterday
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(todayIso)}
            className={clsx(
              "rounded-lg border px-2.5 py-1 font-medium transition",
              selectedDate === todayIso
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-blue-100 bg-white text-slate-700 hover:bg-blue-50"
            )}
          >
            Today
          </button>
          <label className="inline-flex items-center gap-1 rounded-lg border border-blue-100 bg-white px-2 py-1">
            <Calendar className="h-3.5 w-3.5 text-slate-500" />
            <input
              type="date"
              max={todayIso}
              aria-label="Select attendance date"
              value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-700 outline-none"
            />
          </label>
          <label className="flex items-center gap-1">
            Alarm
            <select className="input !w-auto py-1 text-xs" value={lead} onChange={(e) => changeLead(e.target.value)}>
              <option value="10">10 min</option>
              <option value="15">15 min</option>
            </select>
          </label>
          {permission === "default" && (
            <button className="btn-secondary py-1 text-xs" onClick={() => Notification.requestPermission().then(setPermission)}>
              <Bell className="h-3.5 w-3.5" /> Allow
            </button>
          )}
        </div>
      </div>

      {loadingDate ? (
        <p className="py-4 text-sm text-slate-500">Loading classes for {formattedDate}...</p>
      ) : classes.length === 0 ? (
        <p className="text-sm text-slate-500">
          No classes scheduled on {formattedDate}.{" "}
          <Link href="/routine" className="font-semibold text-blue-600 hover:underline">
            View routine
          </Link>
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {classes.map((c) => (
            <div key={`${c.slot_id}-${c.class_date}`} className="rounded-xl border border-blue-100 bg-white p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
                {c.course_code} · {c.is_lab ? "Lab" : "Theory"}
              </p>
              <p className="mt-0.5 text-sm font-bold text-slate-900">{c.course_title}</p>
              <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                <Clock className="h-3 w-3" /> {formatTime12h(c.start_time)}–{formatTime12h(c.end_time)}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                <MapPin className="h-3 w-3" /> {c.room_location || (c.delivery_mode === "online" ? "Online" : "On campus")}
              </p>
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
          ))}
        </div>
      )}
      {log.isError && <p className="mt-2 text-xs text-rose-600">Attendance was not saved. Try again.</p>}
    </section>
  );
}
