"use client";

import React, { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plus, Trash2 } from "lucide-react";
import {
  POST_MORTEM_LABELS,
  type AssessmentCategory,
  type CourseMetrics,
  type PostMortemTag,
} from "@unitracker/shared";
import { api } from "@/lib/api";
import { formatDateTime12h } from "@/lib/time";

const SUBMISSION_TYPES = new Set(["assignment", "lab_report", "presentation", "project"]);

interface AssessmentRow {
  id: string;
  category: AssessmentCategory;
  title: string;
  raw_score: number | null;
  predicted_score?: number | null;
  max_score: number;
  weight: number;
  status: string;
  due_at: string | null;
  draft_url: string | null;
  draft_checked_at: string | null;
  post_mortem_tag: PostMortemTag | null;
}

interface CourseDetail {
  id: string;
  code: string;
  title: string;
  credit_hours: number;
  classroom_url: string | null;
  metrics: CourseMetrics;
}

export default function CourseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [form, setForm] = useState({
    category: "ct" as AssessmentCategory,
    title: "",
    max_score: "20",
    due_at: "",
  });
  const [markDrafts, setMarkDrafts] = useState<Record<string, { predicted: string; final: string }>>({});

  const { data: course } = useQuery({
    queryKey: ["course", id],
    queryFn: () => api.get<CourseDetail>(`/courses/${id}`),
  });

  const { data: assessments = [] } = useQuery({
    queryKey: ["assessments", id],
    queryFn: () => api.get<AssessmentRow[]>(`/assessments?course_id=${id}`),
  });

  const addAssessment = useMutation({
    mutationFn: () =>
      api.post("/assessments", {
        course_id: id,
        category: form.category,
        title: form.title,
        max_score: Number(form.max_score) || 20,
        weight: Number(form.max_score) || 20,
        predicted_score: null,
        raw_score: null,
        due_at: form.due_at ? new Date(form.due_at).toISOString() : null,
      }),
    onSuccess: () => {
      setForm({ ...form, title: "", due_at: "" });
      qc.invalidateQueries({ queryKey: ["assessments", id] });
      qc.invalidateQueries({ queryKey: ["assessments"] });
      qc.invalidateQueries({ queryKey: ["course", id] });
      qc.invalidateQueries({ queryKey: ["courses"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const saveMarks = useMutation({
    mutationFn: ({ aid, predicted, finalScore }: { aid: string; predicted: string; finalScore: string }) =>
      api.patch(`/assessments/${aid}`, {
        predicted_score: predicted !== "" ? Number(predicted) : null,
        raw_score: finalScore !== "" ? Number(finalScore) : null,
        status: finalScore !== "" ? "graded" : predicted !== "" ? "submitted" : undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["assessments", id] });
      qc.invalidateQueries({ queryKey: ["assessments"] });
      qc.invalidateQueries({ queryKey: ["course", id] });
      qc.invalidateQueries({ queryKey: ["courses"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const updateTag = useMutation({
    mutationFn: ({ aid, tag }: { aid: string; tag: PostMortemTag }) =>
      api.patch(`/assessments/${aid}`, { post_mortem_tag: tag }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["assessments", id] }),
  });

  const submitItem = useMutation({
    mutationFn: (aid: string) => api.post(`/assessments/${aid}/submit`, { verified: true }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["assessments", id] });
      qc.invalidateQueries({ queryKey: ["course", id] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const draftCheck = useMutation({
    mutationFn: (aid: string) => api.post(`/assessments/${aid}/draft-check`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["assessments", id] });
      qc.invalidateQueries({ queryKey: ["course", id] });
    },
  });

  const deleteAssessment = useMutation({
    mutationFn: (aid: string) => api.del(`/assessments/${aid}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["assessments", id] });
      qc.invalidateQueries({ queryKey: ["assessments"] });
      qc.invalidateQueries({ queryKey: ["course", id] });
      qc.invalidateQueries({ queryKey: ["courses"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  if (!course) return <div className="py-12 text-center text-sm text-slate-500">Loading course...</div>;
  const m = course.metrics;

  const attendanceMarks = (m.attendance.attendance_pct / 100) * 10;

  const finalMarks =
    attendanceMarks +
    assessments.reduce((sum, a) => {
      if (a.raw_score == null || a.max_score <= 0) return sum;
      return sum + (a.raw_score / a.max_score) * a.weight;
    }, 0);

  const approxMarks =
    attendanceMarks +
    assessments.reduce((sum, a) => {
      if (a.max_score <= 0) return sum;
      if (a.raw_score != null) return sum + (a.raw_score / a.max_score) * a.weight;
      if (a.predicted_score != null) return sum + (a.predicted_score / a.max_score) * a.weight;
      return sum;
    }, 0);

  const vsTarget = approxMarks - m.target_ca_score;

  return (
    <div className="space-y-6">
      <div className="card p-6">
        <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
          {course.code} · {course.credit_hours} CH · {m.traffic_light.toUpperCase()}
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">{course.title}</h1>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-white p-3">
            <p className="text-[11px] text-slate-500">Final Marks / {m.ca_weight}</p>
            <p className="text-xl font-bold text-slate-900">{finalMarks.toFixed(1)}</p>
          </div>
          <div className="rounded-xl bg-white p-3">
            <p className="text-[11px] text-slate-500">Approx. Marks / {m.ca_weight}</p>
            <p className="text-xl font-bold text-blue-700">~{approxMarks.toFixed(1)}</p>
          </div>
          <div className="rounded-xl bg-white p-3">
            <p className="text-[11px] text-slate-500">vs {m.target_ca_score} Target</p>
            <p className={`text-xl font-bold ${vsTarget >= 0 ? "text-emerald-700" : "text-amber-700"}`}>
              {vsTarget >= 0 ? "+" : ""}
              {vsTarget.toFixed(1)}
            </p>
          </div>
          <div className="rounded-xl bg-white p-3">
            <p className="text-[11px] text-slate-500">Auto Attendance (10)</p>
            <p className={`text-xl font-bold ${m.attendance.attendance_pct < 75 ? "text-rose-600" : "text-emerald-700"}`}>
              {attendanceMarks.toFixed(1)}/10 ({m.attendance.attendance_pct.toFixed(0)}%)
            </p>
          </div>
        </div>
      </div>

      {/* Add Assessment (Schedule first, marks later) */}
      <div className="card p-5">
        <h2 className="mb-1 text-sm font-bold text-slate-900">Schedule CT / Assignment / Quiz / Project</h2>
        <p className="mb-3 text-xs text-slate-500">
          Add the date first — you can enter your predicted and final marks after attending or submitting.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
          <select
            className="input"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value as AssessmentCategory })}
          >
            <option value="ct">CT (Test Date)</option>
            <option value="quiz">Quiz (Test Date)</option>
            <option value="assignment">Assignment (Due Date)</option>
            <option value="lab_report">Lab Report (Due Date)</option>
            <option value="presentation">Project / Pres. (Due Date)</option>
            <option value="lab_performance">Lab Perf</option>
            <option value="viva">Viva</option>
            <option value="final">Final (40)</option>
          </select>
          <input
            className="input sm:col-span-2"
            placeholder="Title (e.g., CT-1 Graphs)"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
          <input
            className="input"
            type="number"
            placeholder="Total Marks (e.g. 20)"
            value={form.max_score}
            onChange={(e) => setForm({ ...form, max_score: e.target.value })}
          />
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {SUBMISSION_TYPES.has(form.category) ? "Due Date (Submission)" : "Exam / Test Date"}
            </label>
            <input
              className="input"
              type="datetime-local"
              value={form.due_at}
              onChange={(e) => setForm({ ...form, due_at: e.target.value })}
            />
          </div>
          <button
            onClick={() => addAssessment.mutate()}
            disabled={!form.title.trim()}
            className="btn-primary sm:col-span-6"
          >
            <Plus className="h-4 w-4" /> Add {SUBMISSION_TYPES.has(form.category) ? "Submission" : "Test"} Schedule
          </button>
        </div>
      </div>

      {/* Assessment List with Post-Mortem Tags */}
      <div className="space-y-3">
        {assessments.map((a) => {
          const lostMarks = a.raw_score !== null && Number(a.raw_score) < Number(a.max_score);
          const isSub = SUBMISSION_TYPES.has(a.category);
          const draft = markDrafts[a.id] ?? {
            predicted: a.predicted_score != null ? String(a.predicted_score) : "",
            final: a.raw_score != null ? String(a.raw_score) : "",
          };
          return (
            <div key={a.id} className="card p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-700">
                    {a.category}
                  </span>
                  <span className="ml-2 text-sm font-semibold text-slate-900">{a.title}</span>
                  <p className="mt-1 text-xs text-slate-500">
                    Total Marks: {a.max_score} · Status: {a.status}
                    {a.predicted_score != null ? ` · Predicted: ${a.predicted_score}/${a.max_score}` : ""}
                    {a.raw_score !== null ? ` · Final: ${a.raw_score}/${a.max_score}` : ""}
                    {a.due_at
                      ? ` · ${isSub ? "Due" : "Test Date"}: ${formatDateTime12h(a.due_at)}`
                      : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {a.status !== "submitted" && a.status !== "verified" && a.status !== "graded" && (
                    <>
                      <button onClick={() => draftCheck.mutate(a.id)} className="btn-secondary text-xs">
                        Draft Checked
                      </button>
                      <button onClick={() => submitItem.mutate(a.id)} className="btn-primary text-xs">
                        <Check className="h-3.5 w-3.5" /> {isSub ? "Submit" : "Attended"}
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => deleteAssessment.mutate(a.id)}
                    disabled={deleteAssessment.isPending}
                    className="btn-secondary text-xs text-rose-600 hover:bg-rose-50"
                    title="Remove assessment"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                </div>
              </div>

              {/* Enter / Update Predicted & Final Marks after taking CT or submitting */}
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs">
                <span className="font-medium text-slate-600">Marks (/{a.max_score}):</span>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max={a.max_score}
                  placeholder="Predicted"
                  className="input !w-28 py-1 text-xs"
                  value={draft.predicted}
                  onChange={(e) =>
                    setMarkDrafts({ ...markDrafts, [a.id]: { ...draft, predicted: e.target.value } })
                  }
                />
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max={a.max_score}
                  placeholder="Final (opt)"
                  className="input !w-28 py-1 text-xs"
                  value={draft.final}
                  onChange={(e) =>
                    setMarkDrafts({ ...markDrafts, [a.id]: { ...draft, final: e.target.value } })
                  }
                />
                <button
                  type="button"
                  disabled={saveMarks.isPending}
                  onClick={() =>
                    saveMarks.mutate({ aid: a.id, predicted: draft.predicted, finalScore: draft.final })
                  }
                  className="btn-secondary py-1 text-xs"
                >
                  Save Marks
                </button>
              </div>

              {lostMarks && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-blue-100 pt-3">
                  <span className="mr-1 text-[11px] text-slate-500">Post-mortem:</span>
                  {(Object.keys(POST_MORTEM_LABELS) as PostMortemTag[]).map((tag) => (
                    <button
                      key={tag}
                      onClick={() => updateTag.mutate({ aid: a.id, tag })}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                        a.post_mortem_tag === tag
                          ? "bg-amber-100 text-amber-700 ring-1 ring-amber-200"
                          : "bg-blue-50 text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      {POST_MORTEM_LABELS[tag]}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
