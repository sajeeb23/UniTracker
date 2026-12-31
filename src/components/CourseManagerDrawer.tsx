"use client";

import { ConfirmDialog, type Confirm } from "@/components/ConfirmDialog";
import React, { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Drawer } from "@/components/Drawer";
import { WEEKDAY_NAMES, type Course, type RoutineSlot, type Semester, type UserSettings } from "@/lib/types";

export function CourseManagerDrawer({
  open,
  onClose,
  settings,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  settings: UserSettings;
  onChanged: () => Promise<void>;
}) {
  const [tab, setTab] = useState<"semesters" | "courses" | "routine">("courses");
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [slots, setSlots] = useState<RoutineSlot[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  // Semester form
  const [semName, setSemName] = useState("");
  const [semTarget, setSemTarget] = useState("");
  const [semStatus, setSemStatus] = useState("active");

  // Course form
  const [courseForm, setCourseForm] = useState({
    semester_id: "",
    code: "",
    title: "",
    credit_hours: "3",
    type: "theory",
    instructor: "",
    classroom_url: "",
    ca_weight: "",
    final_weight: "",
    target_grade: "",
    target_ca_score: "",
    max_absences: "3",
  });

  // Routine slot form
  const [slotForm, setSlotForm] = useState({
    course_id: "",
    day_of_week: "0",
    start_time: "18:30",
    end_time: "20:00",
    mode: "online",
    room_or_platform: "",
    meet_url: "",
    backup_url: "",
  });

  const loadAll = async () => {
    const [s, c, r] = await Promise.all([
      fetch("/api/semesters?include_archived=1").then((x) => x.json()),
      fetch("/api/courses").then((x) => x.json()),
      fetch("/api/routine-slots").then((x) => x.json()),
    ]);
    setSemesters(s);
    setCourses(c);
    setSlots(r);
    if (!courseForm.semester_id && s.some((x: Semester) => !x.is_archived)) {
      setCourseForm((prev) => ({ ...prev, semester_id: s.find((x: Semester) => !x.is_archived)?.id ?? "" }));
    }
    if (!slotForm.course_id && c[0]?.id) {
      setSlotForm((prev) => ({ ...prev, course_id: c[0].id }));
    }
  };

  useEffect(() => {
    if (open) {
      setNotice(null);
      loadAll().catch(() => {});
    }
  }, [open]);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2500);
  };

  const addSemester = async () => {
    if (!semName.trim()) return;
    await fetch("/api/semesters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: semName.trim(),
        target_gpa: semTarget ? Number(semTarget) : null,
        status: semStatus,
      }),
    });
    setSemName("");
    setSemTarget("");
    await loadAll();
    await onChanged();
    flash("Semester created");
  };

  const archiveSemester = async (sem: Semester) => {
    await fetch(`/api/semesters/${sem.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_archived: !sem.is_archived, ...(sem.status === "archived" ? { status: "completed" } : {}) }),
    });
    await loadAll();
    await onChanged();
  };

  const [confirm, setConfirm] = useState<Confirm | null>(null);

  const deleteSemester = async (id: string) => {
    await fetch(`/api/semesters/${id}`, { method: "DELETE" });
    await loadAll();
    await onChanged();
  };

  const addCourse = async () => {
    const semId = courseForm.semester_id || semesters.find((s) => !s.is_archived)?.id;
    if (!semId || !courseForm.code.trim() || !courseForm.title.trim()) return;
    await fetch("/api/courses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...courseForm,
        semester_id: semId,
        credit_hours: Number(courseForm.credit_hours) || 3,
        ca_weight: courseForm.ca_weight ? Number(courseForm.ca_weight) : null,
        final_weight: courseForm.final_weight ? Number(courseForm.final_weight) : null,
        target_ca_score: courseForm.target_ca_score ? Number(courseForm.target_ca_score) : null,
        max_absences: Number(courseForm.max_absences) || 0,
      }),
    });
    setCourseForm({
      ...courseForm,
      code: "",
      title: "",
      instructor: "",
      classroom_url: "",
      ca_weight: "",
      final_weight: "",
      target_ca_score: "",
    });
    await loadAll();
    await onChanged();
    flash("Course added");
  };

  const deleteCourse = async (id: string) => {
    await fetch(`/api/courses/${id}`, { method: "DELETE" });
    await loadAll();
    await onChanged();
  };

  const addSlot = async () => {
    const cid = slotForm.course_id || courses[0]?.id;
    if (!cid) return;
    const resp = await fetch("/api/routine-slots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...slotForm,
        course_id: cid,
        day_of_week: Number(slotForm.day_of_week),
      }),
    });
    if (!resp.ok) {
      const d = await resp.json();
      flash(d.error || "Invalid time range");
      return;
    }
    setSlotForm({ ...slotForm, room_or_platform: "", meet_url: "", backup_url: "" });
    await loadAll();
    await onChanged();
    flash("Routine slot added");
  };

  const deleteSlot = async (id: string) => {
    await fetch(`/api/routine-slots/${id}`, { method: "DELETE" });
    await loadAll();
    await onChanged();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Course & Routine Manager"
      subtitle="Full dynamic CRUD — zero hardcoded semesters, courses, or splits"
    >
      <div className="mb-5 flex gap-1 rounded-xl bg-slate-100 p-1">
        {(["semesters", "courses", "routine"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 rounded-lg py-1.5 text-xs font-semibold capitalize transition ${
              tab === t ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {notice && (
        <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700">
          {notice}
        </div>
      )}

      {tab === "semesters" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-3">
            <input
              className="input"
              placeholder="Semester name"
              value={semName}
              onChange={(e) => setSemName(e.target.value)}
            />
            <input
              className="input"
              type="number"
              step="0.05"
              placeholder="Target GPA"
              value={semTarget}
              onChange={(e) => setSemTarget(e.target.value)}
            />
            <select className="input" value={semStatus} onChange={(e) => setSemStatus(e.target.value)}>
              <option value="active">Active</option>
              <option value="planned">Planned</option>
              <option value="completed">Completed</option>
            </select>
            <button onClick={addSemester} className="btn-primary sm:col-span-3">
              <Plus className="h-4 w-4" /> Add Semester
            </button>
          </div>

          <div className="space-y-2">
            {semesters.length === 0 && <p className="text-xs text-slate-500">No semesters yet.</p>}
            {semesters.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5">
                <div>
                  <p className={`text-sm font-semibold ${s.is_archived ? "text-slate-400 line-through" : "text-slate-900"}`}>
                    {s.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {s.status} {s.target_gpa ? `· Target ${s.target_gpa}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() =>
                    s.is_archived
                      ? archiveSemester(s)
                      : setConfirm({
                          title: `Move ${s.name} to Past?`,
                          message: "Its courses leave the dashboard, routine and analytics. You can restore it later from Courses.",
                          action: () => archiveSemester(s),
                        })
                  } className="btn-ghost text-xs">
                    {s.is_archived ? "Restore" : "Archive"}
                  </button>
                  <button onClick={() => deleteSemester(s.id)} className="p-1.5 text-slate-400 hover:text-rose-500">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "courses" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
            <select
              className="input"
              value={courseForm.semester_id}
              onChange={(e) => setCourseForm({ ...courseForm, semester_id: e.target.value })}
            >
              {semesters.filter((s) => !s.is_archived).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              className="input"
              value={courseForm.type}
              onChange={(e) => setCourseForm({ ...courseForm, type: e.target.value })}
            >
              <option value="theory">Theory</option>
              <option value="lab">Lab</option>
              <option value="project">Project</option>
              <option value="thesis">Thesis</option>
              <option value="supple">Supple (Recovery Lane)</option>
              <option value="retake">Retake (Recovery Lane)</option>
            </select>
            <input
              className="input"
              placeholder="Course code"
              value={courseForm.code}
              onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })}
            />
            <input
              className="input"
              type="number"
              step="0.5"
              placeholder="Credit hours"
              value={courseForm.credit_hours}
              onChange={(e) => setCourseForm({ ...courseForm, credit_hours: e.target.value })}
            />
            <input
              className="input sm:col-span-2"
              placeholder="Course title"
              value={courseForm.title}
              onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })}
            />
            <input
              className="input"
              placeholder={`CA wt override (default ${settings.default_ca_weight})`}
              type="number"
              value={courseForm.ca_weight}
              onChange={(e) => setCourseForm({ ...courseForm, ca_weight: e.target.value })}
            />
            <input
              className="input"
              placeholder={`Final wt override (default ${settings.default_final_weight})`}
              type="number"
              value={courseForm.final_weight}
              onChange={(e) => setCourseForm({ ...courseForm, final_weight: e.target.value })}
            />
            <input
              className="input"
              placeholder="Target CA buffer (opt)"
              type="number"
              value={courseForm.target_ca_score}
              onChange={(e) => setCourseForm({ ...courseForm, target_ca_score: e.target.value })}
            />
            <input
              className="input"
              placeholder="Max absences allowed"
              type="number"
              value={courseForm.max_absences}
              onChange={(e) => setCourseForm({ ...courseForm, max_absences: e.target.value })}
            />
            <input
              className="input sm:col-span-2"
              placeholder="Instructor / Classroom URL (optional)"
              value={courseForm.instructor}
              onChange={(e) => setCourseForm({ ...courseForm, instructor: e.target.value })}
            />
            <button onClick={addCourse} disabled={!semesters.length} className="btn-primary sm:col-span-2">
              <Plus className="h-4 w-4" /> Add Course
            </button>
          </div>

          <div className="space-y-2">
            {courses.length === 0 && <p className="text-xs text-slate-500">No courses yet.</p>}
            {courses.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {c.code} · {c.title}
                  </p>
                  <p className="text-xs text-slate-500">
                    {c.type} · {c.credit_hours} CH · Split {c.ca_weight ?? settings.default_ca_weight}/
                    {c.final_weight ?? settings.default_final_weight} · Max skips {c.max_absences}
                  </p>
                </div>
                <button onClick={() => deleteCourse(c.id)} className="p-1.5 text-slate-400 hover:text-rose-500">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "routine" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
            <select
              className="input sm:col-span-2"
              value={slotForm.course_id}
              onChange={(e) => setSlotForm({ ...slotForm, course_id: e.target.value })}
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.title}
                </option>
              ))}
            </select>
            <select
              className="input"
              value={slotForm.day_of_week}
              onChange={(e) => setSlotForm({ ...slotForm, day_of_week: e.target.value })}
            >
              {WEEKDAY_NAMES.map((d, idx) => (
                <option key={d} value={idx}>
                  {d}
                </option>
              ))}
            </select>
            <select
              className="input"
              value={slotForm.mode}
              onChange={(e) => setSlotForm({ ...slotForm, mode: e.target.value })}
            >
              <option value="online">Online</option>
              <option value="physical">Physical</option>
            </select>
            <input
              type="time"
              className="input"
              value={slotForm.start_time}
              onChange={(e) => setSlotForm({ ...slotForm, start_time: e.target.value })}
            />
            <input
              type="time"
              className="input"
              value={slotForm.end_time}
              onChange={(e) => setSlotForm({ ...slotForm, end_time: e.target.value })}
            />
            <input
              className="input sm:col-span-2"
              placeholder="Room or platform (optional)"
              value={slotForm.room_or_platform}
              onChange={(e) => setSlotForm({ ...slotForm, room_or_platform: e.target.value })}
            />
            <input
              className="input"
              placeholder="Meet URL (optional)"
              value={slotForm.meet_url}
              onChange={(e) => setSlotForm({ ...slotForm, meet_url: e.target.value })}
            />
            <input
              className="input"
              placeholder="Backup URL (optional)"
              value={slotForm.backup_url}
              onChange={(e) => setSlotForm({ ...slotForm, backup_url: e.target.value })}
            />
            <button onClick={addSlot} disabled={!courses.length} className="btn-primary sm:col-span-2">
              <Plus className="h-4 w-4" /> Add Routine Slot
            </button>
          </div>

          <div className="space-y-2">
            {slots.length === 0 && <p className="text-xs text-slate-500">No routine slots yet.</p>}
            {slots.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {WEEKDAY_NAMES[s.day_of_week]} · {s.start_time}–{s.end_time} · {s.course_code}
                  </p>
                  <p className="text-xs text-slate-500">
                    {s.mode} {s.room_or_platform ? `· ${s.room_or_platform}` : ""}
                  </p>
                </div>
                <button onClick={() => deleteSlot(s.id)} className="p-1.5 text-slate-400 hover:text-rose-500">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    </Drawer>
  );
}
