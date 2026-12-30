"use client";

import React, { useState } from "react";
import { ArrowRight, Check, Plus, Trash2 } from "lucide-react";
import type { CategoryRule, GradeScaleEntry, UserSettings } from "@/lib/types";

export function OnboardingWizard({
  settings,
  onComplete,
}: {
  settings: UserSettings;
  onComplete: () => Promise<void>;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1: User-editable grading rules (nothing written to DB until user saves)
  const [timezone, setTimezone] = useState(settings.timezone || "Asia/Dhaka");
  const [caWeight, setCaWeight] = useState(String(settings.default_ca_weight || 60));
  const [finalWeight, setFinalWeight] = useState(String(settings.default_final_weight || 40));
  const [categories, setCategories] = useState<CategoryRule[]>(settings.default_categories);
  const [scale, setScale] = useState<GradeScaleEntry[]>(settings.grade_scale);
  const [targetGrade, setTargetGrade] = useState(settings.default_target_grade || "");

  // Step 2: First Semester
  const [semName, setSemName] = useState("");
  const [semTargetGpa, setSemTargetGpa] = useState("");
  const [createdSemesterId, setCreatedSemesterId] = useState<string | null>(null);

  // Step 3: First Course
  const [courseCode, setCourseCode] = useState("");
  const [courseTitle, setCourseTitle] = useState("");
  const [creditHours, setCreditHours] = useState("3");
  const [courseType, setCourseType] = useState("theory");
  const [instructor, setInstructor] = useState("");
  const [maxAbsences, setMaxAbsences] = useState("3");

  const applySplitExample = () => {
    setCaWeight("60");
    setFinalWeight("40");
    setCategories([
      { name: "Attendance", weight: 10, is_final: false, drop_lowest: 0 },
      { name: "Quiz / CT", weight: 20, is_final: false, drop_lowest: 1 },
      { name: "Assignment", weight: 30, is_final: false, drop_lowest: 0 },
      { name: "Final", weight: 40, is_final: true, drop_lowest: 0 },
    ]);
  };

  const applyScaleExample = () => {
    setScale([
      { letter: "A+", min_mark: 80, gp: 4.0 },
      { letter: "A", min_mark: 75, gp: 3.75 },
      { letter: "A-", min_mark: 70, gp: 3.5 },
      { letter: "B+", min_mark: 65, gp: 3.25 },
      { letter: "B", min_mark: 60, gp: 3.0 },
      { letter: "C+", min_mark: 50, gp: 2.5 },
      { letter: "D", min_mark: 40, gp: 2.0 },
      { letter: "F", min_mark: 0, gp: 0.0 },
    ]);
    setTargetGrade("A+");
  };

  const saveStep1 = async () => {
    setBusy(true);
    setError(null);
    try {
      const resp = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          timezone: timezone.trim() || "Asia/Dhaka",
          default_ca_weight: Number(caWeight) || 60,
          default_final_weight: Number(finalWeight) || 40,
          default_categories: categories.filter((c) => c.name.trim()),
          grade_scale: scale.filter((g) => g.letter.trim()),
          default_target_grade: targetGrade.trim() || null,
          is_configured: true,
        }),
      });
      if (!resp.ok) throw new Error("Could not save grading rules");
      setStep(2);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setBusy(false);
    }
  };

  const saveStep2 = async () => {
    if (!semName.trim()) {
      setError("Enter a semester name to continue");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const resp = await fetch("/api/semesters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: semName.trim(),
          target_gpa: semTargetGpa ? Number(semTargetGpa) : null,
          status: "active",
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not create semester");
      setCreatedSemesterId(data.id);
      setStep(3);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setBusy(false);
    }
  };

  const saveStep3 = async () => {
    if (!createdSemesterId || !courseCode.trim() || !courseTitle.trim()) {
      setError("Course code and title are required");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const resp = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          semester_id: createdSemesterId,
          code: courseCode.trim(),
          title: courseTitle.trim(),
          credit_hours: Number(creditHours) || 3,
          type: courseType,
          instructor: instructor.trim() || null,
          max_absences: Number(maxAbsences) || 0,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not create course");
      await onComplete();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl py-8">
      <div className="card p-6 sm:p-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
              Setup · Step {step} of 3
            </p>
            <h1 className="mt-1 text-xl font-bold text-slate-900">
              {step === 1
                ? "Configure your grading rules"
                : step === 2
                ? "Create your first semester"
                : "Add your first course"}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Zero hardcoded academic data — everything here is saved dynamically to your workspace.
            </p>
          </div>
          <div className="flex gap-1.5">
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className={`h-2 w-8 rounded-full ${n <= step ? "bg-blue-600" : "bg-slate-200"}`}
              />
            ))}
          </div>
        </div>

        {step === 1 && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="label">Timezone</label>
                <input className="input" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
              </div>
              <div>
                <label className="label">Continuous Weight</label>
                <input
                  className="input"
                  type="number"
                  value={caWeight}
                  onChange={(e) => setCaWeight(e.target.value)}
                />
              </div>
              <div>
                <label className="label">Final Weight</label>
                <input
                  className="input"
                  type="number"
                  value={finalWeight}
                  onChange={(e) => setFinalWeight(e.target.value)}
                />
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Assessment Categories</span>
                <div className="flex gap-2">
                  <button type="button" onClick={applySplitExample} className="text-xs font-medium text-blue-600 hover:underline">
                    Load 60/40 example
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCategories([...categories, { name: "", weight: 10, is_final: false, drop_lowest: 0 }])
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-blue-600"
                  >
                    <Plus className="h-3 w-3" /> Add
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                {categories.map((cat, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2">
                    <input
                      className="input col-span-5 py-1.5"
                      placeholder="Category name"
                      value={cat.name}
                      onChange={(e) => {
                        const next = [...categories];
                        next[idx] = { ...cat, name: e.target.value };
                        setCategories(next);
                      }}
                    />
                    <input
                      className="input col-span-2 py-1.5"
                      type="number"
                      placeholder="Wt"
                      value={cat.weight}
                      onChange={(e) => {
                        const next = [...categories];
                        next[idx] = { ...cat, weight: Number(e.target.value) };
                        setCategories(next);
                      }}
                    />
                    <input
                      className="input col-span-2 py-1.5"
                      type="number"
                      min={0}
                      placeholder="Drop"
                      title="Drop lowest N items"
                      value={cat.drop_lowest ?? 0}
                      onChange={(e) => {
                        const next = [...categories];
                        next[idx] = { ...cat, drop_lowest: Number(e.target.value) };
                        setCategories(next);
                      }}
                    />
                    <label className="col-span-2 flex items-center gap-1 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={Boolean(cat.is_final)}
                        onChange={(e) => {
                          const next = [...categories];
                          next[idx] = { ...cat, is_final: e.target.checked };
                          setCategories(next);
                        }}
                      />
                      Final
                    </label>
                    <button
                      type="button"
                      onClick={() => setCategories(categories.filter((_, i) => i !== idx))}
                      className="col-span-1 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Grade Scale Table</span>
                <div className="flex gap-2">
                  <button type="button" onClick={applyScaleExample} className="text-xs font-medium text-blue-600 hover:underline">
                    Load example scale
                  </button>
                  <button
                    type="button"
                    onClick={() => setScale([...scale, { letter: "", min_mark: 0, gp: 0 }])}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-blue-600"
                  >
                    <Plus className="h-3 w-3" /> Add
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {scale.map((entry, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <input
                      className="input py-1.5"
                      placeholder="Letter"
                      value={entry.letter}
                      onChange={(e) => {
                        const next = [...scale];
                        next[idx] = { ...entry, letter: e.target.value };
                        setScale(next);
                      }}
                    />
                    <input
                      className="input py-1.5"
                      type="number"
                      placeholder="Min %"
                      value={entry.min_mark}
                      onChange={(e) => {
                        const next = [...scale];
                        next[idx] = { ...entry, min_mark: Number(e.target.value) };
                        setScale(next);
                      }}
                    />
                    <input
                      className="input py-1.5"
                      type="number"
                      step="0.05"
                      placeholder="GP"
                      value={entry.gp}
                      onChange={(e) => {
                        const next = [...scale];
                        next[idx] = { ...entry, gp: Number(e.target.value) };
                        setScale(next);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setScale(scale.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              {scale.length > 0 && (
                <div className="mt-3 max-w-xs">
                  <label className="label">Default Target Grade</label>
                  <select className="input py-1.5" value={targetGrade} onChange={(e) => setTargetGrade(e.target.value)}>
                    <option value="">Highest in scale</option>
                    {scale.map((g) => (
                      <option key={g.letter} value={g.letter}>
                        {g.letter} ({g.min_mark} / {g.gp})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-600">{error}</p>}
            <div className="flex justify-end">
              <button type="button" onClick={saveStep1} disabled={busy} className="btn-primary">
                Save &amp; Continue <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <label className="label">Semester Name</label>
              <input
                className="input"
                placeholder="Type your semester name"
                value={semName}
                onChange={(e) => setSemName(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Target GPA (optional)</label>
              <input
                className="input"
                type="number"
                step="0.05"
                placeholder="e.g. 3.75"
                value={semTargetGpa}
                onChange={(e) => setSemTargetGpa(e.target.value)}
              />
            </div>
            {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-600">{error}</p>}
            <div className="flex justify-between">
              <button type="button" onClick={() => setStep(1)} className="btn-secondary">
                Back
              </button>
              <button type="button" onClick={saveStep2} disabled={busy} className="btn-primary">
                Create Semester <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="label">Course Code</label>
                <input className="input" value={courseCode} onChange={(e) => setCourseCode(e.target.value)} />
              </div>
              <div>
                <label className="label">Type</label>
                <select className="input" value={courseType} onChange={(e) => setCourseType(e.target.value)}>
                  <option value="theory">Theory</option>
                  <option value="lab">Lab</option>
                  <option value="project">Project</option>
                  <option value="thesis">Thesis</option>
                  <option value="supple">Supple (Recovery)</option>
                  <option value="retake">Retake (Recovery)</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="label">Course Title</label>
                <input className="input" value={courseTitle} onChange={(e) => setCourseTitle(e.target.value)} />
              </div>
              <div>
                <label className="label">Credit Hours</label>
                <input className="input" type="number" step="0.5" value={creditHours} onChange={(e) => setCreditHours(e.target.value)} />
              </div>
              <div>
                <label className="label">Max Allowed Absences</label>
                <input className="input" type="number" min={0} value={maxAbsences} onChange={(e) => setMaxAbsences(e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Instructor (optional)</label>
                <input className="input" value={instructor} onChange={(e) => setInstructor(e.target.value)} />
              </div>
            </div>
            {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-600">{error}</p>}
            <div className="flex justify-between">
              <button type="button" onClick={() => setStep(2)} className="btn-secondary">
                Back
              </button>
              <button type="button" onClick={saveStep3} disabled={busy} className="btn-primary">
                <Check className="h-4 w-4" /> Finish &amp; Open Panel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
