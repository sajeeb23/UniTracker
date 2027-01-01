"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, MapPin, Pencil, Plus, Trash2, Video } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { WEEKDAY_NAMES, type Course, type RoutineSlot } from "@/lib/types";

interface SlotFormState {
  course_id: string;
  day_of_week: string;
  start_time: string;
  end_time: string;
  mode: string;
  room_or_platform: string;
  meet_url: string;
  backup_url: string;
}

const emptySlotForm = (dayIdx: number, defaultCourseId: string): SlotFormState => ({
  course_id: defaultCourseId,
  day_of_week: String(dayIdx),
  start_time: dayIdx === 5 ? "09:00" : "18:30",
  end_time: dayIdx === 5 ? "11:00" : "20:00",
  mode: dayIdx === 5 ? "physical" : "online",
  room_or_platform: dayIdx === 5 ? "" : "Zoom",
  meet_url: "",
  backup_url: "",
});

export default function RoutinePage() {
  const [slots, setSlots] = useState<RoutineSlot[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedDay, setSelectedDay] = useState<number | "all">("all");
  const [addingDay, setAddingDay] = useState<number | null>(null);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [addForm, setAddForm] = useState<SlotFormState>(() => emptySlotForm(0, ""));
  const [editForm, setEditForm] = useState<SlotFormState>(() => emptySlotForm(0, ""));
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [s, c] = await Promise.all([
      fetch("/api/routine-slots", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/courses", { cache: "no-store" }).then((r) => r.json()),
    ]);
    setSlots(s);
    setCourses(c);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openDayAdd = (dayIdx: number) => {
    setError(null);
    setEditingSlotId(null);
    setAddForm(emptySlotForm(dayIdx, courses[0]?.id || ""));
    setAddingDay(dayIdx);
  };

  const openSlotEdit = (slot: RoutineSlot) => {
    setError(null);
    setAddingDay(null);
    setEditForm({
      course_id: slot.course_id,
      day_of_week: String(slot.day_of_week),
      start_time: slot.start_time,
      end_time: slot.end_time,
      mode: slot.mode,
      room_or_platform: slot.room_or_platform || "",
      meet_url: slot.meet_url || "",
      backup_url: slot.backup_url || "",
    });
    setEditingSlotId(slot.id);
  };

  const addSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const resp = await fetch("/api/routine-slots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...addForm,
        course_id: addForm.course_id || courses[0]?.id,
        day_of_week: Number(addForm.day_of_week),
      }),
    });
    const d = await resp.json();
    if (!resp.ok) {
      setError(d.error || "Could not add slot");
      return;
    }
    setAddingDay(null);
    await load();
  };

  const saveEdit = async (e: React.FormEvent, id: string) => {
    e.preventDefault();
    setError(null);
    const resp = await fetch(`/api/routine-slots/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...editForm,
        day_of_week: Number(editForm.day_of_week),
      }),
    });
    const d = await resp.json();
    if (!resp.ok) {
      setError(d.error || "Could not update slot");
      return;
    }
    setEditingSlotId(null);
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
    if (editingSlotId === id) setEditingSlotId(null);
    await load();
  };

  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const visibleDays = selectedDay === "all" ? [0, 1, 2, 3, 4, 5, 6] : [selectedDay];

  const renderSlotFields = (
    form: SlotFormState,
    setForm: React.Dispatch<React.SetStateAction<SlotFormState>>,
    showDaySelect: boolean
  ) => (
    <>
      <select
        className="input text-xs"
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
      <div className="grid grid-cols-2 gap-2">
        {showDaySelect && (
          <select
            className="input text-xs"
            value={form.day_of_week}
            onChange={(e) => setForm({ ...form, day_of_week: e.target.value })}
          >
            {WEEKDAY_NAMES.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
        )}
        <select
          className={`input text-xs ${showDaySelect ? "" : "col-span-2"}`}
          value={form.mode}
          onChange={(e) => setForm({ ...form, mode: e.target.value })}
        >
          <option value="online">Online</option>
          <option value="physical">Physical</option>
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input
          type="time"
          className="input text-xs"
          required
          value={form.start_time}
          onChange={(e) => setForm({ ...form, start_time: e.target.value })}
        />
        <input
          type="time"
          className="input text-xs"
          required
          value={form.end_time}
          onChange={(e) => setForm({ ...form, end_time: e.target.value })}
        />
      </div>
      <input
        className="input text-xs"
        placeholder="Room or platform (e.g. Zoom, Lab 2)"
        value={form.room_or_platform}
        onChange={(e) => setForm({ ...form, room_or_platform: e.target.value })}
      />
      <input
        className="input text-xs"
        placeholder="Zoom / meeting URL (optional)"
        value={form.meet_url}
        onChange={(e) => setForm({ ...form, meet_url: e.target.value })}
      />
      <input
        className="input text-xs"
        placeholder="Backup meeting URL (optional)"
        value={form.backup_url}
        onChange={(e) => setForm({ ...form, backup_url: e.target.value })}
      />
    </>
  );

  return (
    <AppShell
      title="Smart Routine"
      subtitle="Weekly timetable, instructor info, meeting links, and automated class reminders"
    >
      <div className="space-y-5">
        {error && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-medium text-rose-700">
            {error}
          </p>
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
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-slate-900">{WEEKDAY_NAMES[dayIdx]}</h2>
                    <span className="text-xs text-slate-400">{daySlots.length} class(es)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => (addingDay === dayIdx ? setAddingDay(null) : openDayAdd(dayIdx))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-blue-600 hover:border-blue-300"
                  >
                    <Plus className="h-3 w-3" /> Add
                  </button>
                </div>

                {addingDay === dayIdx && (
                  <form onSubmit={addSlot} className="mb-3 space-y-2 rounded-xl border border-blue-200 bg-blue-50/40 p-3">
                    {renderSlotFields(addForm, setAddForm, false)}
                    <div className="flex justify-end gap-2 pt-1">
                      <button type="button" onClick={() => setAddingDay(null)} className="btn-secondary py-1 text-xs">
                        Cancel
                      </button>
                      <button type="submit" disabled={!courses.length} className="btn-primary py-1 text-xs">
                        Save
                      </button>
                    </div>
                  </form>
                )}

                {daySlots.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">No classes</p>
                ) : (
                  <div className="space-y-2.5">
                    {daySlots.map((slot) => {
                      const course = courseMap.get(slot.course_id);
                      if (editingSlotId === slot.id) {
                        return (
                          <form
                            key={slot.id}
                            onSubmit={(e) => saveEdit(e, slot.id)}
                            className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/40 p-3"
                          >
                            {renderSlotFields(editForm, setEditForm, true)}
                            <div className="flex justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => setEditingSlotId(null)}
                                className="btn-secondary py-1 text-xs"
                              >
                                Cancel
                              </button>
                              <button type="submit" className="btn-primary py-1 text-xs">
                                Save Changes
                              </button>
                            </div>
                          </form>
                        );
                      }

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
                                aria-label={`Edit ${slot.course_code}`}
                                onClick={() => openSlotEdit(slot)}
                                className="p-0.5 text-slate-400 hover:text-blue-600"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                aria-label={`Delete ${slot.course_code}`}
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
