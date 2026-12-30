"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { AppShell } from "@/components/AppShell";

interface CoursePerf {
  course_id: string;
  code: string;
  title: string;
  ca_pct: number | null;
  attendance_pct: number;
  attended: number;
  missed: number;
  status_tone: string;
  projected_letter: string | null;
}

interface WeakSubject extends CoursePerf {
  reasons: string[];
}

interface AttendanceDay {
  date: string;
  attended: number;
  missed: number;
  rate: number;
}

interface SemComp {
  label: string;
  total_credits: number;
  sgpa: number | null;
  course_count: number;
}

interface AnalyticsPayload {
  course_performance: CoursePerf[];
  weak_subjects: WeakSubject[];
  attendance_trend: AttendanceDay[];
  semester_comparison: SemComp[];
  transcript_semesters: SemComp[];
}

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);

  useEffect(() => {
    fetch("/api/analytics", { cache: "no-store" })
      .then((r) => r.json())
      .then(setData)
      .catch(() => {});
  }, []);

  if (!data) {
    return (
      <AppShell title="Academic Analytics">
        <div className="py-12 text-center text-sm text-slate-500">Loading analytics...</div>
      </AppShell>
    );
  }

  const scoredCourses = data.course_performance.filter((c) => c.ca_pct !== null);
  const semBars =
    data.semester_comparison.some((s) => s.sgpa !== null) ? data.semester_comparison : data.transcript_semesters;

  return (
    <AppShell
      title="Academic Analytics"
      subtitle="Real performance charts, attendance trends, weak subjects, and semester comparisons"
    >
      <div className="space-y-5">
        {/* Weak Subjects Alert */}
        <section className="card p-5">
          <div className="mb-3 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-500" />
            <h2 className="text-sm font-semibold text-slate-900">
              Weak Subjects Attention ({data.weak_subjects.length})
            </h2>
          </div>
          {data.weak_subjects.length === 0 ? (
            <p className="text-xs text-slate-500">
              No weak subjects flagged based on your current scores and attendance logs.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {data.weak_subjects.map((ws) => (
                <div key={ws.course_id} className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5">
                  <p className="text-sm font-semibold text-slate-900">
                    {ws.code} · {ws.title}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {ws.reasons.map((r) => (
                      <span key={r} className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-rose-700 ring-1 ring-rose-200">
                        {r}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Course Internal Performance Bar Chart */}
          <section className="card p-5">
            <h2 className="mb-4 text-sm font-semibold text-slate-900">Course Performance (%)</h2>
            {scoredCourses.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                Add assessment scores inside Courses or Marks to populate this chart.
              </p>
            ) : (
              <div className="space-y-3">
                {scoredCourses.map((c) => (
                  <div key={c.course_id}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">{c.code}</span>
                      <span className="font-medium text-slate-600">
                        {c.ca_pct}% {c.projected_letter ? `· ${c.projected_letter}` : ""}
                      </span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all ${
                          (c.ca_pct ?? 0) < 60
                            ? "bg-rose-500"
                            : (c.ca_pct ?? 0) < 75
                            ? "bg-amber-400"
                            : "bg-blue-600"
                        }`}
                        style={{ width: `${Math.min(100, c.ca_pct ?? 0)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Semester SGPA Comparison */}
          <section className="card p-5">
            <h2 className="mb-4 text-sm font-semibold text-slate-900">
              Semester SGPA Comparison
            </h2>
            {semBars.filter((s) => s.sgpa !== null).length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                Enter final grade points in Academic Management to compare semester SGPA.
              </p>
            ) : (
              <div className="flex h-44 items-end gap-4 px-2 pt-4">
                {semBars.map((s) => {
                  const pct = s.sgpa !== null ? Math.min(100, (s.sgpa / 4.0) * 100) : 0;
                  return (
                    <div key={s.label} className="flex flex-1 flex-col items-center gap-1.5">
                      <span className="text-xs font-bold text-blue-700">
                        {s.sgpa !== null ? s.sgpa.toFixed(2) : "—"}
                      </span>
                      <div className="flex h-28 w-full max-w-[52px] items-end overflow-hidden rounded-t-lg bg-slate-100">
                        <div className="w-full rounded-t-lg bg-blue-600 transition-all" style={{ height: `${pct}%` }} />
                      </div>
                      <span className="truncate text-[11px] font-medium text-slate-600">{s.label}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Attendance Trend */}
        <section className="card p-5">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">Attendance Trend (Logged Days)</h2>
          {data.attendance_trend.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              Log attendance on Today&apos;s Classes to view your attendance trend.
            </p>
          ) : (
            <div className="flex h-40 items-end gap-2 overflow-x-auto pb-1">
              {data.attendance_trend.map((d) => (
                <div key={d.date} className="flex min-w-[44px] flex-1 flex-col items-center gap-1">
                  <span className="text-[10px] font-semibold text-slate-600">{d.rate}%</span>
                  <div className="flex h-24 w-8 items-end overflow-hidden rounded-t-md bg-slate-100">
                    <div
                      className={`w-full rounded-t-md ${d.rate < 75 ? "bg-rose-500" : "bg-blue-600"}`}
                      style={{ height: `${d.rate}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-slate-400">{d.date.slice(5)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
