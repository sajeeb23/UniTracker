"use client";

import React, { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Drawer } from "@/components/Drawer";
import type { Assessment, CourseMarksSummary, UserSettings } from "@/lib/types";

const PRESET_CATEGORIES = ["CT", "Quiz", "Assignment", "Lab Report", "Project", "Final", "Other"] as const;

export function CourseDetailDrawer({
  course,
  settings,
  onClose,
  onChanged,
}: {
  course: CourseMarksSummary | null;
  settings: UserSettings;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [items, setItems] = useState<Assessment[]>([]);
  const [selectedCat, setSelectedCat] = useState<string>("CT");
  const [customCat, setCustomCat] = useState<string>("");
  const [form, setForm] = useState({
    title: "",
    weight: "10",
    raw_score: "",
    status: "upcoming",
    notes: "",
    due_at: "",
  });

  const load = async () => {
    if (!course) return;
    const data = await fetch(`/api/assessments?course_id=${course.course_id}`, { cache: "no-store" }).then((r) =>
      r.json()
    );
    setItems(data);
  };

  useEffect(() => {
    if (course) {
      load().catch(() => {});
    }
  }, [course]);

  if (!course) return null;

  const effectiveCategory = selectedCat === "Other" ? customCat.trim() || "Other" : selectedCat;
  const isFinal = selectedCat === "Final";

  const addAssessment = async () => {
    if (!form.title.trim() || !effectiveCategory) return;
    const weightNum = Math.max(0, Number(form.weight) || 0);
    const resolvedStatus =
      form.status === "missed"
        ? "missed"
        : form.raw_score !== ""
        ? "graded"
        : "upcoming";

    await fetch("/api/assessments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        course_id: course.course_id,
        category: effectiveCategory,
        title: form.title.trim(),
        max_score: weightNum > 0 ? weightNum : 10,
        weight: weightNum,
        raw_score: form.raw_score === "" ? null : Number(form.raw_score),
        is_final: isFinal,
        status: resolvedStatus,
        notes: form.notes.trim() || null,
        due_at: form.due_at ? new Date(form.due_at).toISOString() : null,
      }),
    });
    setForm({ ...form, title: "", raw_score: "", status: "upcoming", notes: "", due_at: "" });
    await load();
    await onChanged();
  };

  const updateScore = async (id: string, raw_score: string) => {
    await fetch(`/api/assessments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ raw_score: raw_score === "" ? null : Number(raw_score) }),
    });
    await load();
    await onChanged();
  };

  const updateStatus = async (id: string, status: "submitted" | "missed") => {
    await fetch(`/api/assessments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await load();
    await onChanged();
  };

  const setPostMortem = async (id: string, tag: string) => {
    await fetch(`/api/assessments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ post_mortem_tag: tag }),
    });
    await load();
  };

  const remove = async (id: string) => {
    await fetch(`/api/assessments/${id}`, { method: "DELETE" });
    await load();
    await onChanged();
  };

  const totalHeld = course.attended + course.missed;
  const attPct = totalHeld > 0 ? course.attendance_pct : 0;
  const attMarks = totalHeld > 0 ? Math.round(((course.attended / totalHeld) * 10) * 100) / 100 : 0;

  return (
    <Drawer
      open={Boolean(course)}
      onClose={onClose}
      title={`${course.code} · ${course.title}`}
      subtitle={`Earned ${course.earned_ca}/${course.ca_weight} · Final weight ${course.final_weight}`}
    >
      <div className="space-y-5">
        {/* Attendance Meter */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wider text-slate-500">Attendance Meter</span>
            <span className="font-bold text-slate-900">
              {totalHeld > 0 ? `${attPct}% (${attMarks}/10 marks)` : "No classes logged yet (0/10 marks)"}
            </span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-200">
            <div
              className={`h-full rounded-full transition-all ${
                totalHeld > 0 && attPct < 75 ? "bg-rose-500" : "bg-blue-600"
              }`}
              style={{ width: `${Math.min(100, attPct)}%` }}
            />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Attended: <strong className="text-slate-900">{course.attended}</strong> · Missed:{" "}
              <strong className={course.missed > 0 ? "text-rose-600" : "text-slate-900"}>{course.missed}</strong> · Total:{" "}
              <strong className="text-slate-900">{totalHeld}</strong>
            </span>
            <span
              className={`font-semibold ${
                course.max_absences > 0 && course.safe_skips_left <= 0 ? "text-rose-600" : "text-slate-700"
              }`}
            >
              {course.max_absences > 0 ? `${course.safe_skips_left} safe skips left` : "No absence cap"}
            </span>
          </div>
        </div>

        {/* Add Assessment Form */}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Category
            </p>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_CATEGORIES.map((cat) => (
                <label
                  key={cat}
                  className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition ${
                    selectedCat === cat
                      ? "bg-blue-600 text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <input
                    type="radio"
                    name="assessment-category"
                    value={cat}
                    checked={selectedCat === cat}
                    onChange={() => setSelectedCat(cat)}
                    className="sr-only"
                  />
                  {cat}
                </label>
              ))}
            </div>
            {selectedCat === "Other" && (
              <input
                className="input mt-2 text-xs"
                placeholder="Custom category name"
                value={customCat}
                onChange={(e) => setCustomCat(e.target.value)}
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <input
              className="input col-span-2 sm:col-span-3"
              placeholder="Assessment title (e.g. CT 1, Lab Report 2, Project Phase 1)"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">Out of (of 50)</label>
              <input
                className="input text-xs"
                type="number"
                value={form.weight}
                onChange={(e) => setForm({ ...form, weight: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">Approx / Earned</label>
              <input
                className="input text-xs"
                type="number"
                step="0.5"
                placeholder="Optional"
                value={form.raw_score}
                onChange={(e) => setForm({ ...form, raw_score: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">Status</label>
              <select
                className="input text-xs"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                <option value="upcoming">Upcoming</option>
                <option value="graded">Graded / Approx</option>
                <option value="missed">Missed</option>
              </select>
            </div>
            <div className="col-span-2 sm:col-span-3">
              <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">
                Deadline (notifies you)
              </label>
              <input
                className="input text-xs"
                type="datetime-local"
                value={form.due_at}
                onChange={(e) => setForm({ ...form, due_at: e.target.value })}
              />
            </div>
            <input
              className="input col-span-2 text-xs sm:col-span-3"
              placeholder="Notes / description (e.g. topic, missed reason, submission instructions)"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>

          <button onClick={addAssessment} className="btn-primary w-full">
            <Plus className="h-4 w-4" /> Add Assessment
          </button>
        </div>

        {/* Assessments List */}
        <div className="space-y-2.5">
          {items.length === 0 && (
            <p className="text-center text-xs text-slate-500">No assessments added for this course yet.</p>
          )}
          {items.map((a) => {
            const lostMarks = a.raw_score !== null && a.raw_score < a.max_score;
            return (
              <div key={a.id} className="rounded-xl border border-slate-200 p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-blue-600">
                      {a.category} {a.is_final ? "· Final" : ""} · wt {a.weight}
                    </p>
                    <p className="text-sm font-semibold text-slate-900">{a.title}</p>
                    <p className="text-xs text-slate-500">
                      <span className={a.status === "missed" ? "font-semibold text-rose-600" : ""}>
                        {a.status}
                      </span>
                      {a.due_at ? ` · Due ${new Date(a.due_at).toLocaleString()}` : ""}
                    </p>
                    {a.notes && <p className="mt-1 text-xs text-slate-600">{a.notes}</p>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.5"
                      className="input w-20 py-1 text-center text-xs"
                      placeholder={`/${a.weight}`}
                      defaultValue={a.raw_score ?? ""}
                      onBlur={(e) => updateScore(a.id, e.target.value)}
                    />
                    {!["submitted", "verified", "graded", "missed"].includes(a.status) && (
                      <>
                        <button onClick={() => updateStatus(a.id, "submitted")} className="btn-secondary py-1 text-xs">
                          Done
                        </button>
                        <button
                          onClick={() => updateStatus(a.id, "missed")}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-100"
                        >
                          Missed
                        </button>
                      </>
                    )}
                    <button onClick={() => remove(a.id)} className="p-1 text-slate-400 hover:text-rose-500">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                {lostMarks && settings.post_mortem_tags.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5">
                    {settings.post_mortem_tags.map((tag) => (
                      <button
                        key={tag}
                        onClick={() => setPostMortem(a.id, tag)}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                          a.post_mortem_tag === tag
                            ? "bg-blue-100 text-blue-700"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </Drawer>
  );
}
