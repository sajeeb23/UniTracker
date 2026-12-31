"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import clsx from "clsx";
import type { CgpaSummary } from "@unitracker/shared";
import { api } from "@/lib/api";

interface TranscriptRecord {
  id: string;
  semester_label: string;
  course_code: string;
  course_title: string;
  credit_hours: number | null;
  raw_status_marker: string | null;
  attempt_tag: string;
  letter_grade: string;
  grade_point: number;
  is_duplicate_suppressed: boolean;
}

interface SnapshotDetail {
  id: string;
  original_filename: string | null;
  computed_cgpa: number | null;
  computed_credits: number | null;
  records: TranscriptRecord[];
}

const GRADE_ORDER = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "D", "F"];

const GRADE_POINTS: Record<string, number> = {
  "A+": 4.0,
  A: 3.75,
  "A-": 3.5,
  "B+": 3.25,
  B: 3.0,
  "B-": 2.75,
  "C+": 2.5,
  C: 2.25,
  D: 2.0,
  "F*(S)": 0.0,
  "F*(R)": 0.0,
};

export default function VarsityAnalyticsPage() {
  const qc = useQueryClient();
  const [showAddRecord, setShowAddRecord] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [courseForm, setCourseForm] = useState({
    semester_label: "2:2 Summer 2026",
    course_code: "",
    credit_hours: "3",
    letter_grade: "A",
  });

  const { data: cgpa } = useQuery({
    queryKey: ["cgpa-summary"],
    queryFn: () => api.get<CgpaSummary>("/transcripts/cgpa/summary"),
  });

  const { data: snapshots = [] } = useQuery({
    queryKey: ["transcript-snapshots"],
    queryFn: () => api.get<{ id: string }[]>("/transcripts/snapshots"),
  });

  const activeSnapId = cgpa?.snapshot_id ?? snapshots[0]?.id;

  const { data: snapshot, isLoading } = useQuery({
    queryKey: ["transcript-snapshot", activeSnapId],
    queryFn: () => api.get<SnapshotDetail>(`/transcripts/snapshots/${activeSnapId}`),
    enabled: Boolean(activeSnapId),
  });

  const addRecord = useMutation({
    mutationFn: () => {
      const code = courseForm.course_code.trim().toUpperCase();
      return api.post("/transcripts/records", {
        semester_label: courseForm.semester_label.trim(),
        course_code: code,
        course_title: code,
        credit_hours: Number(courseForm.credit_hours),
        letter_grade: courseForm.letter_grade,
        grade_point: GRADE_POINTS[courseForm.letter_grade] ?? 0,
      });
    },
    onSuccess: () => {
      setSavedMsg(`Added ${courseForm.course_code.toUpperCase()} (${courseForm.semester_label}).`);
      setCourseForm({ ...courseForm, course_code: "" });
      setShowAddRecord(false);
      qc.invalidateQueries({ queryKey: ["cgpa-summary"] });
      qc.invalidateQueries({ queryKey: ["transcript-snapshot"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  if (isLoading) {
    return <div className="py-12 text-center text-sm text-slate-500">Loading varsity academic analytics...</div>;
  }

  const records = (snapshot?.records ?? []).filter((r) => !r.is_duplicate_suppressed);

  // Group records by semester preserving order
  const semesterMap = new Map<string, TranscriptRecord[]>();
  for (const r of records) {
    const list = semesterMap.get(r.semester_label) ?? [];
    list.push(r);
    semesterMap.set(r.semester_label, list);
  }

  const semesters = Array.from(semesterMap.entries()).map(([label, rows]) => {
    const gradedRows = rows.filter((r) => r.credit_hours != null && r.credit_hours > 0 && r.grade_point > 0);
    const credits = gradedRows.reduce((s, r) => s + (r.credit_hours ?? 0), 0);
    const points = gradedRows.reduce((s, r) => s + (r.credit_hours ?? 0) * r.grade_point, 0);
    const gpa = credits > 0 ? points / credits : 0;
    return { label, rows, credits, gpa };
  });

  const pendingRecovery = records.filter(
    (r) => r.attempt_tag === "supple" || r.attempt_tag === "retake"
  );
  const passedCount = records.filter((r) => r.grade_point > 0).length;

  // Grade distribution
  const gradeCounts = new Map<string, number>();
  for (const r of records) {
    if (r.attempt_tag === "clear_supple") continue;
    const key = r.letter_grade.startsWith("F") ? "F" : r.letter_grade;
    gradeCounts.set(key, (gradeCounts.get(key) ?? 0) + 1);
  }
  const maxGradeCount = Math.max(1, ...Array.from(gradeCounts.values()));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Entire Varsity Analytics</h1>
          <p className="text-xs text-slate-500">
            Complete semester-wise academic record, GPA trend, grade distribution, and pending supples/retakes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddRecord((v) => !v)}
          className="btn-primary text-xs"
        >
          <Plus className="h-4 w-4" /> {showAddRecord ? "Close" : "Add Semester / Course Record"}
        </button>
      </div>

      {savedMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {savedMsg}
        </div>
      )}

      {/* Simple Add Previous Record Form */}
      {showAddRecord && (
        <div className="card p-5">
          <h2 className="text-sm font-bold text-slate-900">Add Semester / Course Record</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Enter semester, course code, credit hours, and grade / GP.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              className="input"
              placeholder="Semester (e.g. 2:2 Summer 2026)"
              value={courseForm.semester_label}
              onChange={(e) => setCourseForm({ ...courseForm, semester_label: e.target.value })}
            />
            <input
              className="input"
              placeholder="Course Code (e.g. CSE-321)"
              value={courseForm.course_code}
              onChange={(e) => setCourseForm({ ...courseForm, course_code: e.target.value })}
            />
            <input
              type="number"
              step="0.5"
              className="input"
              placeholder="Credit Hours (e.g. 3)"
              value={courseForm.credit_hours}
              onChange={(e) => setCourseForm({ ...courseForm, credit_hours: e.target.value })}
            />
            <select
              className="input"
              value={courseForm.letter_grade}
              onChange={(e) => setCourseForm({ ...courseForm, letter_grade: e.target.value })}
            >
              {Object.entries(GRADE_POINTS).map(([grade, gp]) => (
                <option key={grade} value={grade}>
                  {grade} ({gp.toFixed(2)})
                </option>
              ))}
            </select>
            <button
              onClick={() => addRecord.mutate()}
              disabled={!courseForm.semester_label.trim() || !courseForm.course_code.trim() || addRecord.isPending}
              className="btn-primary sm:col-span-4"
            >
              <Plus className="h-4 w-4" /> Save Record
            </button>
          </div>
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Overall CGPA</p>
          <p className="mt-1 text-2xl font-extrabold text-blue-700">
            {cgpa?.effective_cgpa != null ? cgpa.effective_cgpa.toFixed(2) : "—"}
          </p>
          <p className="text-xs text-slate-500">out of 4.00</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Credits Completed</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">
            {cgpa?.effective_credits ?? "—"}
          </p>
          <p className="text-xs text-slate-500">{semesters.length} semesters</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Courses Passed</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700">{passedCount}</p>
          <p className="text-xs text-slate-500">graded &amp; cleared</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Pending Supple / Retake</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-700">{pendingRecovery.length}</p>
          <p className="text-xs text-slate-500">F*(S) / F*(R)</p>
        </div>
      </div>

      {/* Visual Graphs */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Semester GPA Bar Chart */}
        <section className="card p-5">
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wider text-slate-700">
            Semester-Wise GPA Trend
          </h2>
          {semesters.length === 0 ? (
            <p className="text-sm text-slate-500">No semester records found.</p>
          ) : (
            <div className="space-y-3">
              {semesters.map((sem) => {
                const pct = Math.min(100, (sem.gpa / 4.0) * 100);
                return (
                  <div key={sem.label}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">{sem.label}</span>
                      <span className="text-slate-600">
                        <strong className="text-blue-700">{sem.gpa.toFixed(2)}</strong> GPA · {sem.credits} cr
                      </span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-blue-600" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Grade Distribution Chart */}
        <section className="card p-5">
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wider text-slate-700">
            Grade Distribution
          </h2>
          <div className="space-y-2.5">
            {GRADE_ORDER.filter((g) => (gradeCounts.get(g) ?? 0) > 0).map((grade) => {
              const count = gradeCounts.get(grade) ?? 0;
              const pct = (count / maxGradeCount) * 100;
              return (
                <div key={grade} className="flex items-center gap-3 text-xs">
                  <span className="w-8 font-bold text-slate-800">{grade}</span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={clsx(
                        "h-full rounded-full",
                        grade === "F" ? "bg-rose-500" : grade.startsWith("A") ? "bg-emerald-500" : "bg-blue-600"
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-6 text-right font-semibold text-slate-700">{count}</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Semester-Wise Complete Course Table */}
      <div className="space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
          Semester-Wise Complete Academic Record
        </h2>
        {semesters.map((sem) => (
          <section key={sem.label} className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 bg-blue-50/50 px-5 py-3">
              <h3 className="text-sm font-bold text-slate-900">{sem.label}</h3>
              <div className="flex items-center gap-3 text-xs">
                <span className="font-semibold text-slate-700">{sem.credits} Credits</span>
                <span className="rounded-full bg-blue-100 px-2.5 py-0.5 font-bold text-blue-700">
                  SGPA: {sem.gpa.toFixed(2)}
                </span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/60 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Code</th>
                    <th className="px-4 py-2.5">Course Title</th>
                    <th className="px-4 py-2.5">CH</th>
                    <th className="px-4 py-2.5">Grade</th>
                    <th className="px-4 py-2.5">GP/CH</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sem.rows.map((r) => (
                    <tr key={r.id} className="hover:bg-blue-50/30">
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{r.course_code}</td>
                      <td className="px-4 py-2.5 text-slate-700">{r.course_title}</td>
                      <td className="px-4 py-2.5 text-slate-600">{r.credit_hours ?? "—"}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={clsx(
                            "rounded px-2 py-0.5 font-bold",
                            r.raw_status_marker?.startsWith("F*")
                              ? "bg-rose-100 text-rose-700"
                              : r.raw_status_marker === "clear(S)"
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-slate-100 text-slate-800"
                          )}
                        >
                          {r.raw_status_marker ?? r.letter_grade}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-800">
                        {r.grade_point.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
