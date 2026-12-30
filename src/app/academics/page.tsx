"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import type { CourseTrackerItem, Semester, UserSettings } from "@/lib/types";

interface AnalyticsSem {
  semester_id: string;
  label: string;
  status: string;
  target_gpa: number | null;
  total_credits: number;
  sgpa: number | null;
  course_count: number;
}

interface CgpaSummary {
  effective_cgpa: number | null;
  effective_credits: number | null;
  computed_cgpa: number | null;
  is_manual_override: boolean;
  manual_override_reason: string | null;
  retake_rule: string;
  supple_grade_cap: number | null;
}

export default function AcademicsPage() {
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [semStats, setSemStats] = useState<AnalyticsSem[]>([]);
  const [courses, setCourses] = useState<CourseTrackerItem[]>([]);
  const [cgpa, setCgpa] = useState<CgpaSummary | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);

  const [semName, setSemName] = useState("");
  const [semTarget, setSemTarget] = useState("");
  const [targetCgpa, setTargetCgpa] = useState("");
  const [targetTotalCredits, setTargetTotalCredits] = useState("");
  const [retakeRule, setRetakeRule] = useState("best_grade");
  const [suppleCap, setSuppleCap] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [gradeEdits, setGradeEdits] = useState<Record<string, { letter: string; point: string }>>({});

  const load = useCallback(async () => {
    const [sems, analytics, tracker, cg, set] = await Promise.all([
      fetch("/api/semesters?include_archived=1").then((r) => r.json()),
      fetch("/api/analytics").then((r) => r.json()),
      fetch("/api/courses-tracker").then((r) => r.json()),
      fetch("/api/cgpa").then((r) => r.json()),
      fetch("/api/settings").then((r) => r.json()),
    ]);
    setSemesters(sems);
    setSemStats(analytics.semester_comparison || []);
    setCourses(tracker.courses || []);
    setCgpa(cg);
    setSettings(set);
    setTargetCgpa(set.target_cgpa != null ? String(set.target_cgpa) : "");
    setTargetTotalCredits(set.target_total_credits != null ? String(set.target_total_credits) : "");
    setRetakeRule(set.retake_rule || "best_grade");
    setSuppleCap(set.supple_grade_cap != null ? String(set.supple_grade_cap) : "");
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addSemester = async () => {
    if (!semName.trim()) return;
    await fetch("/api/semesters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: semName.trim(),
        target_gpa: semTarget ? Number(semTarget) : null,
        status: "active",
      }),
    });
    setSemName("");
    setSemTarget("");
    await load();
  };

  const deleteSemester = async (id: string) => {
    await fetch(`/api/semesters/${id}`, { method: "DELETE" });
    await load();
  };

  const saveGoal = async () => {
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target_cgpa: targetCgpa ? Number(targetCgpa) : null,
        target_total_credits: targetTotalCredits ? Number(targetTotalCredits) : null,
        retake_rule: retakeRule,
        supple_grade_cap: suppleCap ? Number(suppleCap) : null,
      }),
    });
    setMsg("Saved CGPA goal & retake replacement rules.");
    await load();
    setTimeout(() => setMsg(null), 2500);
  };

  const saveCourseGrade = async (courseId: string) => {
    const edit = gradeEdits[courseId];
    if (!edit || edit.point === "") return;
    const point = Number(edit.point);
    if (!Number.isFinite(point) || point < 0 || point > 4) { setMsg("Grade point must be between 0 and 4."); return; }
    const response = await fetch(`/api/courses/${courseId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ manual_grade_letter: edit.letter || null, manual_grade_point: point }) });
    if (!response.ok) { setMsg("Could not save course result."); return; }
    setMsg("Course result saved."); await load();
  };

  const toggleCleared = async (id: string, isCleared: boolean) => {
    await fetch(`/api/courses/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_cleared: !isCleared }),
    });
    await load();
  };

  const recoveryCourses = courses.filter((c) => c.is_recovery);
  const currentCgpa = cgpa?.effective_cgpa ?? null;
  const currentCredits = cgpa?.effective_credits ?? null;
  let requiredRemaining: number | null = null;
  if (
    targetCgpa &&
    targetTotalCredits &&
    currentCgpa !== null &&
    currentCredits !== null &&
    Number(targetTotalCredits) > currentCredits
  ) {
    const rem = Number(targetTotalCredits) - currentCredits;
    requiredRemaining =
      Math.round(
        ((Number(targetCgpa) * Number(targetTotalCredits) - currentCgpa * currentCredits) / rem) * 100
      ) / 100;
  }

  return (
    <AppShell
      title="Academic Management"
      subtitle="Semesters, credits, SGPA, CGPA, target planner, supplementary courses, and retake rules"
    >
      <div className="space-y-5">
        {/* CGPA & Target Planner */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="card p-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Current CGPA
            </p>
            <p className="mt-1 text-4xl font-bold text-slate-900">
              {currentCgpa !== null ? currentCgpa.toFixed(2) : "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Earned credits: {currentCredits ?? "—"} · PDF calc: {cgpa?.computed_cgpa ?? "—"}
            </p>
            {cgpa?.is_manual_override && (
              <span className="mt-2 inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800">
                Manual Override
              </span>
            )}
          </div>

          <div className="card p-5 lg:col-span-2">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">
              Target CGPA Planner &amp; Retake Replacement
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="label">Target CGPA</label>
                <input
                  type="number"
                  step="0.01"
                  className="input"
                  value={targetCgpa}
                  onChange={(e) => setTargetCgpa(e.target.value)}
                />
              </div>
              <div>
                <label className="label">Total Credits</label>
                <input
                  type="number"
                  step="0.5"
                  className="input"
                  value={targetTotalCredits}
                  onChange={(e) => setTargetTotalCredits(e.target.value)}
                />
              </div>
              <div>
                <label className="label">Retake Rule</label>
                <select className="input" value={retakeRule} onChange={(e) => setRetakeRule(e.target.value)}>
                  <option value="best_grade">Best Grade</option>
                  <option value="latest_attempt">Latest Attempt</option>
                </select>
              </div>
              <div>
                <label className="label">Supple Cap</label>
                <input
                  type="number"
                  step="0.25"
                  className="input"
                  placeholder="Uncapped"
                  value={suppleCap}
                  onChange={(e) => setSuppleCap(e.target.value)}
                />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600">
                {requiredRemaining !== null ? (
                  <>
                    Need{" "}
                    <strong className={requiredRemaining > 4 ? "text-rose-600" : "text-blue-700"}>
                      {requiredRemaining.toFixed(2)} avg GPA
                    </strong>{" "}
                    across remaining credits.
                  </>
                ) : (
                  settings?.target_cgpa
                    ? "Import or set your current CGPA & credits to calculate required GPA."
                    : "Enter a target CGPA and total degree credits."
                )}
              </p>
              <button onClick={saveGoal} className="btn-primary py-1.5 text-xs">
                Save Policy
              </button>
            </div>
            {msg && <p className="mt-2 text-xs font-medium text-blue-700">{msg}</p>}
          </div>
        </div>

        {/* Semesters & SGPA */}
        <section className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">Semesters &amp; SGPA</h2>
            <div className="flex gap-2">
              <input
                className="input w-40 py-1.5 text-xs"
                placeholder="Semester name"
                value={semName}
                onChange={(e) => setSemName(e.target.value)}
              />
              <input
                className="input w-24 py-1.5 text-xs"
                type="number"
                step="0.05"
                placeholder="Target"
                value={semTarget}
                onChange={(e) => setSemTarget(e.target.value)}
              />
              <button onClick={addSemester} className="btn-primary py-1.5 text-xs">
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {semesters.length === 0 && <p className="text-xs text-slate-500">No semesters yet.</p>}
            {semesters.map((s) => {
              const stat = semStats.find((x) => x.semester_id === s.id);
              return (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{s.name}</p>
                    <p className="text-xs text-slate-500">
                      {s.status} · {stat?.course_count ?? 0} course(s) · {stat?.total_credits ?? 0} credits
                      {s.target_gpa ? ` · Target ${s.target_gpa}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <p className="text-[10px] uppercase text-slate-400">SGPA</p>
                      <p className="text-base font-bold text-blue-700">
                        {stat?.sgpa !== null && stat?.sgpa !== undefined ? stat.sgpa.toFixed(2) : "—"}
                      </p>
                    </div>
                    <button
                      onClick={() => deleteSemester(s.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Manual course results */}
        <section className="card p-5">
          <h2 className="mb-1 text-sm font-semibold text-slate-900">Manual Course Results</h2>
          <p className="mb-3 text-xs text-slate-500">Enter the final letter grade and grade point for each completed course. SGPA and CGPA use credit-weighted grade points.</p>
          <div className="space-y-2">
            {courses.map((c) => {
              const edit = gradeEdits[c.course_id] || { letter: c.manual_grade_letter || "", point: c.manual_grade_point == null ? "" : String(c.manual_grade_point) };
              return <div key={c.course_id} className="grid grid-cols-1 items-center gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[1fr_90px_100px_auto]">
                <div><p className="text-xs font-semibold text-slate-800">{c.code} · {c.title}</p><p className="text-[11px] text-slate-500">{c.semester_name} · {c.credit_hours} credits</p></div>
                <input className="input" placeholder="Grade (A)" value={edit.letter} onChange={(e) => setGradeEdits((old) => ({ ...old, [c.course_id]: { ...edit, letter: e.target.value.toUpperCase() } }))} />
                <input className="input" type="number" min="0" max="4" step="0.01" placeholder="GP (4.00)" value={edit.point} onChange={(e) => setGradeEdits((old) => ({ ...old, [c.course_id]: { ...edit, point: e.target.value } }))} />
                <button className="btn-primary py-2 text-xs" onClick={() => saveCourseGrade(c.course_id)}>Save result</button>
              </div>;
            })}
            {courses.length === 0 && <p className="text-xs text-slate-500">Add semesters and courses first.</p>}
          </div>
        </section>

        {/* Supplementary & Retakes Lane */}
        <section className="card p-5">
          <div className="mb-3 flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-blue-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Supplementary &amp; Retake Queue ({recoveryCourses.length})
            </h2>
          </div>
          {recoveryCourses.length === 0 ? (
            <p className="text-xs text-slate-500">
              No supplementary or retake courses queued. Tag a course as <code>supple</code> or <code>retake</code> when adding it.
            </p>
          ) : (
            <div className="space-y-2">
              {recoveryCourses.map((rc) => (
                <div
                  key={rc.course_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {rc.code} · {rc.title}
                    </p>
                    <p className="text-xs text-slate-500">
                      {rc.type} · {rc.credit_hours} CH · Grade replacement: {retakeRule}
                    </p>
                  </div>
                  <button
                    onClick={() => toggleCleared(rc.course_id, rc.is_cleared)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      rc.is_cleared
                        ? "bg-emerald-100 text-emerald-700"
                        : "border border-slate-300 bg-white text-slate-700"
                    }`}
                  >
                    {rc.is_cleared ? "Cleared" : "Mark Cleared"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
