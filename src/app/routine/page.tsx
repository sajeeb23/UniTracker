"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, MapPin, Plus, Trash2, Video } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { WEEKDAY_NAMES, type Course, type RoutineSlot } from "@/lib/types";

export default function RoutinePage() {
  const [slots, setSlots] = useState<RoutineSlot[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedDay, setSelectedDay] = useState<number | "all">("all");
  const [showAdd, setShowAdd] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    course_id: "",
    day_of_week: "0",
    start_time: "18:30",
    end_time: "20:00",
    mode: "online",
    room_or_platform: "",
    meet_url: "",
    backup_url: "",
  });

  const load = useCallback(async () => {
    const [s, c] = await Promise.all([
      fetch("/api/routine-slots", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/courses", { cache: "no-store" }).then((r) => r.json()),
    ]);
    setSlots(s);
    setCourses(c);
    if (!form.course_id && c[0]?.id) setForm((p) => ({ ...p, course_id: c[0].id }));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const resp = await fetch("/api/routine-slots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        course_id: form.course_id || courses[0]?.id,
        day_of_week: Number(form.day_of_week),
      }),
    });
    const d = await resp.json();
    if (!resp.ok) {
      setError(d.error || "Could not add slot");
      return;
    }
    setForm({ ...form, room_or_platform: "", meet_url: "", backup_url: "" });
    setShowAdd(false);
    await load();
  };

  const verifyLink = async (id: string) => {
    await fetch(`/api/routine-slots/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ verify_link: true }),
    });
    await load();
  };

  const removeSlot = async (id: string) => {
    await fetch(`/api/routine-slots/${id}`, { method: "DELETE" });
    await load();
  };

  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const visibleDays =
    selectedDay === "all" ? [0, 1, 2, 3, 4, 5, 6] : [selectedDay];

  return (
    <AppShell
      title="Smart Routine"
      subtitle="Weekly timetable, instructor info, meeting links, and automated class reminders"
      rightAction={
        <button onClick={() => setShowAdd(!showAdd)} className="btn-primary py-1.5 text-xs">
          <Plus className="h-3.5 w-3.5" /> Add Class
        </button>
      }
    >
      <div className="space-y-5">
        {showAdd && (
          <form onSubmit={addSlot} className="card grid grid-cols-1 gap-3 p-4 sm:grid-cols-4">
            <select
              className="input sm:col-span-2"
              value={form.course_id}
              onChange={(e) => setForm({ ...form, course_id: e.target.value })}
            >
              {courses.length === 0 && <option value="">Add a course first</option>}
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
              {WEEKDAY_NAMES.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
            <select
              className="input"
              value={form.mode}
              onChange={(e) => setForm({ ...form, mode: e.target.value })}
            >
              <option value="online">Online</option>
              <option value="physical">Physical</option>
            </select>
            <input
              type="time"
              className="input"
              required
              value={form.start_time}
              onChange={(e) => setForm({ ...form, start_time: e.target.value })}
            />
            <input
              type="time"
              className="input"
              required
              value={form.end_time}
              onChange={(e) => setForm({ ...form, end_time: e.target.value })}
            />
            <input
              className="input sm:col-span-2"
              placeholder="Room or platform (optional)"
              value={form.room_or_platform}
              onChange={(e) => setForm({ ...form, room_or_platform: e.target.value })}
            />
            <input
              className="input sm:col-span-2"
              placeholder="Primary meeting URL (optional)"
              value={form.meet_url}
              onChange={(e) => setForm({ ...form, meet_url: e.target.value })}
            />
            <input
              className="input sm:col-span-2"
              placeholder="Backup meeting URL (optional)"
              value={form.backup_url}
              onChange={(e) => setForm({ ...form, backup_url: e.target.value })}
            />
            {error && <p className="sm:col-span-4 text-xs text-rose-600">{error}</p>}
            <div className="sm:col-span-4 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className="btn-secondary text-xs">
                Cancel
              </button>
              <button type="submit" disabled={!courses.length} className="btn-primary text-xs">
                Save Slot
              </button>
            </div>
          </form>
        )}

        {/* Day Filter Pills */}
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setSelectedDay("all")}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              selectedDay === "all"
                ? "bg-blue-600 text-white"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            All Days ({slots.length})
          </button>
          {WEEKDAY_NAMES.map((d, i) => {
            const count = slots.filter((s) => Number(s.day_of_week) === i).length;
            return (
              <button
                key={d}
                onClick={() => setSelectedDay(i)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  selectedDay === i
                    ? "bg-blue-600 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {d} {count > 0 ? `(${count})` : ""}
              </button>
            );
          })}
        </div>

        {/* Weekly Timetable */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleDays.map((dayIdx) => {
            const daySlots = slots
              .filter((s) => Number(s.day_of_week) === dayIdx)
              .sort((a, b) => a.start_time.localeCompare(b.start_time));
            return (
              <section key={dayIdx} className="card p-4">
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
                  <h2 className="text-sm font-bold text-slate-900">{WEEKDAY_NAMES[dayIdx]}</h2>
                  <span className="text-xs text-slate-400">{daySlots.length} class(es)</span>
                </div>

                {daySlots.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">No classes</p>
                ) : (
                  <div className="space-y-2.5">
                    {daySlots.map((slot) => {
                      const course = courseMap.get(slot.course_id);
                      return (
                        <div key={slot.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-blue-700">
                              {slot.start_time}–{slot.end_time}
                            </span>
                            <div className="flex items-center gap-1">
                              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-blue-700">
                                {slot.mode}
                              </span>
                              <button
                                onClick={() => removeSlot(slot.id)}
                                className="p-0.5 text-slate-400 hover:text-rose-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="mt-1 text-sm font-semibold text-slate-900">
                            {slot.course_code} · {slot.course_title}
                          </p>
                          {course?.instructor && (
                            <p className="text-xs text-slate-500">Instructor: {course.instructor}</p>
                          )}
                          {slot.room_or_platform && (
                            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-500">
                              <MapPin className="h-3 w-3" /> {slot.room_or_platform}
                            </p>
                          )}
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            {slot.meet_url && (
                              <a
                                href={slot.meet_url}
                                target="_blank"
                                rel="noreferrer"
                                className="btn-primary py-1 text-xs"
                              >
                                <Video className="h-3 w-3" /> Join
                              </a>
                            )}
                            {slot.backup_url && (
                              <a
                                href={slot.backup_url}
                                target="_blank"
                                rel="noreferrer"
                                className="btn-secondary py-1 text-xs"
                              >
                                <ExternalLink className="h-3 w-3" /> Backup
                              </a>
                            )}
                            {slot.meet_url && (
                              <button onClick={() => verifyLink(slot.id)} className="btn-ghost py-1 text-[11px]">
                                <CheckCircle2 className="h-3 w-3" />
                                {slot.verified_at ? "Verified" : "Verify"}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
