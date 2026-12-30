"use client";

import React, { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Drawer } from "@/components/Drawer";
import type { Assessment, CourseMarksSummary, UserSettings } from "@/lib/types";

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
  const [form, setForm] = useState({
    category: "",
    title: "",
    max_score: "10",
    weight: "10",
    raw_score: "",
    is_final: false,
    due_at: "",
  });

  const load = async () => {
    if (!course) return;
    const data = await fetch(`/api/assessments?course_id=${course.course_id}`).then((r) => r.json());
    setItems(data);
  };

  useEffect(() => {
    if (course) {
      setForm((prev) => ({
        ...prev,
        category: settings.default_categories[0]?.name || "",
      }));
      load().catch(() => {});
    }
  }, [course]);

  if (!course) return null;

  const addAssessment = async () => {
    if (!form.title.trim() || !form.category.trim()) return;
    await fetch("/api/assessments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        course_id: course.course_id,
        category: form.category.trim(),
        title: form.title.trim(),
        max_score: Number(form.max_score) || 10,
        weight: Number(form.weight) || 0,
        raw_score: form.raw_score === "" ? null : Number(form.raw_score),
        is_final: form.is_final,
        due_at: form.due_at ? new Date(form.due_at).toISOString() : null,
      }),
    });
    setForm({ ...form, title: "", raw_score: "", due_at: "" });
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

  const markSubmitted = async (id: string) => {
    await fetch(`/api/assessments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "submitted" }),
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

  return (
    <Drawer
      open={Boolean(course)}
      onClose={onClose}
      title={`${course.code} · ${course.title}`}
      subtitle={`Earned ${course.earned_ca}/${course.ca_weight} · Final weight ${course.final_weight}`}
    >
      <div className="space-y-5">
        {/* Add Assessment Form */}
        <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-3">
          <input
            className="input"
            placeholder="Category"
            list="cat-options"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          />
          <datalist id="cat-options">
            {settings.default_categories.map((c) => (
              <option key={c.name} value={c.name} />
            ))}
          </datalist>
          <input
            className="input sm:col-span-2"
            placeholder="Assessment title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
          <input
            className="input"
            type="number"
            placeholder="Max score"
            value={form.max_score}
            onChange={(e) => setForm({ ...form, max_score: e.target.value })}
          />
          <input
            className="input"
            type="number"
            placeholder="Weight"
            value={form.weight}
            onChange={(e) => setForm({ ...form, weight: e.target.value })}
          />
          <input
            className="input"
            type="number"
            placeholder="Earned (opt)"
            value={form.raw_score}
            onChange={(e) => setForm({ ...form, raw_score: e.target.value })}
          />
          <input
            className="input col-span-2"
            type="datetime-local"
            value={form.due_at}
            onChange={(e) => setForm({ ...form, due_at: e.target.value })}
          />
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={form.is_final}
              onChange={(e) => setForm({ ...form, is_final: e.target.checked })}
            />
            Final exam
          </label>
          <button onClick={addAssessment} className="btn-primary col-span-2 sm:col-span-3">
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
                      {a.status} {a.due_at ? `· Due ${new Date(a.due_at).toLocaleString()}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      className="input w-20 py-1 text-center text-xs"
                      placeholder={`/${a.max_score}`}
                      defaultValue={a.raw_score ?? ""}
                      onBlur={(e) => updateScore(a.id, e.target.value)}
                    />
                    {!["submitted", "verified", "graded"].includes(a.status) && (
                      <button onClick={() => markSubmitted(a.id)} className="btn-secondary py-1 text-xs">
                        Done
                      </button>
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
