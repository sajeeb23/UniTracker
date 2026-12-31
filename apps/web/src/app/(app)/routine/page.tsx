"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, Plus, ShieldCheck, Video } from "lucide-react";
import { DAY_LABELS } from "@unitracker/shared";
import { api } from "@/lib/api";
import { formatTime12h } from "@/lib/time";

interface SlotItem {
  id: string;
  course_id: string;
  course_code: string;
  course_title: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_lab: boolean;
  delivery_mode: string;
  room_location: string | null;
  meet_url: string | null;
  backup_url: string | null;
  verified_at: string | null;
}

interface PendingAtt {
  log_id: string;
  slot_id: string;
  course_code: string;
  class_date: string;
  start_time: string;
  end_time: string;
}

interface CourseLite {
  id: string;
  code: string;
  title: string;
}

export default function RoutinePage() {
  const qc = useQueryClient();
  const [selectedDay, setSelectedDay] = useState<number | "all">(() => new Date().getDay());
  const [showAddSlot, setShowAddSlot] = useState(false);
  const [form, setForm] = useState({
    course_id: "",
    day_of_week: "5",
    start_time: "18:30",
    end_time: "20:00",
    is_lab: false,
    delivery_mode: "online",
    room_location: "",
    meet_url: "",
    backup_url: "",
  });

  const { data: courses = [] } = useQuery({
    queryKey: ["courses"],
    queryFn: () => api.get<CourseLite[]>("/courses"),
  });

  const { data: slots = [] } = useQuery({
    queryKey: ["routine-slots"],
    queryFn: () => api.get<SlotItem[]>("/routine-slots"),
  });

  const { data: pendingAtt = [] } = useQuery({
    queryKey: ["attendance-pending"],
    queryFn: () => api.get<PendingAtt[]>("/attendance/pending"),
  });

  const addSlot = useMutation({
    mutationFn: () =>
      api.post("/routine-slots", {
        ...form,
        course_id: form.course_id || courses[0]?.id,
        day_of_week: Number(form.day_of_week),
        meet_url: form.meet_url || null,
        backup_url: form.backup_url || null,
        room_location: form.room_location || null,
      }),
    onSuccess: () => {
      setForm({ ...form, meet_url: "", backup_url: "", room_location: "" });
      setShowAddSlot(false);
      qc.invalidateQueries({ queryKey: ["routine-slots"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const verifyLink = useMutation({
    mutationFn: (id: string) => api.post(`/routine-slots/${id}/verify-link`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["routine-slots"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const logAtt = useMutation({
    mutationFn: ({ slot_id, class_date, status, reason }: { slot_id: string; class_date: string; status: string; reason?: string }) =>
      api.post("/attendance/log", { slot_id, class_date, status, reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["attendance-pending"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Routine &amp; Canonical Meet Links</h1>
          <p className="text-xs text-slate-500">
            Weekend physical labs &amp; evening online lectures with verified primary + backup Meet links.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddSlot((v) => !v)}
          className="btn-primary text-xs"
        >
          <Plus className="h-4 w-4" /> {showAddSlot ? "Close" : "Add Slot"}
        </button>
      </div>

      {/* End-of-Slot Attendance Gate */}
      {pendingAtt.length > 0 && (
        <div className="card border-amber-200 bg-amber-50 p-5">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-amber-700">
            Attendance Gate — Pending Confirmation
          </h2>
          <div className="space-y-2">
            {pendingAtt.map((p) => (
              <div key={p.log_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white px-4 py-3">
                <span className="text-sm text-slate-900">
                  <strong>{p.course_code}</strong> · {p.class_date} ({formatTime12h(p.start_time)}–{formatTime12h(p.end_time)})
                </span>
                <div className="flex gap-2">
                  <button
                    onClick={() => logAtt.mutate({ slot_id: p.slot_id, class_date: p.class_date, status: "attended" })}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Attended
                  </button>
                  <button
                    onClick={() =>
                      logAtt.mutate({
                        slot_id: p.slot_id,
                        class_date: p.class_date,
                        status: "missed",
                        reason: "Logged from gate",
                      })
                    }
                    className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Missed
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Slot Form */}
      {showAddSlot && (
        <div className="card p-5">
          <h2 className="mb-3 text-sm font-bold text-slate-900">Add Recurring Class / Lab Slot</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <select
            className="input"
            value={form.course_id || courses[0]?.id || ""}
            onChange={(e) => setForm({ ...form, course_id: e.target.value })}
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} · {c.title}
              </option>
            ))}
          </select>
          <select
            className="input"
            value={form.day_of_week}
            onChange={(e) => setForm({ ...form, day_of_week: e.target.value })}
          >
            {DAY_LABELS.map((d, idx) => (
              <option key={d} value={idx}>
                {d}
              </option>
            ))}
          </select>
          <input
            type="time"
            className="input"
            value={form.start_time}
            onChange={(e) => setForm({ ...form, start_time: e.target.value })}
          />
          <input
            type="time"
            className="input"
            value={form.end_time}
            onChange={(e) => setForm({ ...form, end_time: e.target.value })}
          />
          <select
            className="input"
            value={form.delivery_mode}
            onChange={(e) =>
              setForm({
                ...form,
                delivery_mode: e.target.value,
                is_lab: e.target.value === "physical" ? true : form.is_lab,
              })
            }
          >
            <option value="online">Online Lecture (Theory)</option>
            <option value="physical">Physical Lab (Weekend)</option>
            <option value="hybrid">Hybrid</option>
          </select>
          <input
            className="input"
            placeholder="Meet URL (primary)"
            value={form.meet_url}
            onChange={(e) => setForm({ ...form, meet_url: e.target.value })}
          />
          <input
            className="input"
            placeholder="Backup Meet URL / Room"
            value={form.backup_url}
            onChange={(e) => setForm({ ...form, backup_url: e.target.value })}
          />
          <button
            onClick={() => addSlot.mutate()}
            disabled={!courses.length}
            className="btn-primary"
          >
            <Plus className="h-4 w-4" /> Add Slot
          </button>
        </div>
      </div>
      )}

      {/* Day-wise Selector */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedDay("all")}
          className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
            selectedDay === "all"
              ? "bg-blue-600 text-white shadow-sm"
              : "border border-blue-100 bg-white text-slate-600 hover:bg-blue-50"
          }`}
        >
          All ({slots.length})
        </button>
        {DAY_LABELS.map((day, idx) => {
          const count = slots.filter((s) => s.day_of_week === idx).length;
          const active = selectedDay === idx;
          return (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDay(idx)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? "bg-blue-600 text-white shadow-sm"
                  : "border border-blue-100 bg-white text-slate-600 hover:bg-blue-50"
              }`}
            >
              {day} {count > 0 ? `(${count})` : ""}
            </button>
          );
        })}
      </div>

      {/* Slot Big Buttons Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {slots
          .filter((slot) => selectedDay === "all" || slot.day_of_week === selectedDay)
          .sort((a, b) => a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time))
          .map((slot) => (
          <div
            key={slot.id}
            className="card flex flex-col justify-between gap-4 rounded-2xl p-5 transition hover:border-blue-300 hover:shadow-md"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-lg bg-blue-100 px-2.5 py-1 text-xs font-bold text-blue-700">
                  {DAY_LABELS[slot.day_of_week]} · {formatTime12h(slot.start_time)}–{formatTime12h(slot.end_time)}
                </span>
                <span
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    slot.is_lab ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {slot.is_lab ? "Lab" : "Theory"} · {slot.delivery_mode}
                </span>
              </div>

              <p className="mt-3 text-xs font-bold uppercase tracking-wider text-blue-600">
                {slot.course_code}
              </p>
              <p className="mt-1 text-lg font-extrabold tracking-tight text-slate-900">
                {slot.course_title}
              </p>

              {slot.room_location && (
                <p className="mt-2 text-xs font-medium text-slate-500">Room: {slot.room_location}</p>
              )}
              {slot.verified_at && (
                <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Verified {new Date(slot.verified_at).toLocaleDateString()}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              {slot.meet_url && (
                <a
                  href={slot.meet_url}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-primary flex-1 justify-center py-2.5 text-xs"
                >
                  <Video className="h-4 w-4" /> Join Class
                </a>
              )}
              {slot.backup_url && (
                <a
                  href={slot.backup_url}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary py-2.5 text-xs"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Backup
                </a>
              )}
              <button
                onClick={() => verifyLink.mutate(slot.id)}
                className="btn-secondary py-2.5 text-xs"
                title="Verify Link"
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Verify
              </button>
            </div>
          </div>
        ))}
        {slots.filter((slot) => selectedDay === "all" || slot.day_of_week === selectedDay).length === 0 && (
          <div className="card col-span-full p-6 text-center text-sm text-slate-500">
            No classes scheduled for {selectedDay === "all" ? "any day" : DAY_LABELS[selectedDay]}.
          </div>
        )}
      </div>
    </div>
  );
}
