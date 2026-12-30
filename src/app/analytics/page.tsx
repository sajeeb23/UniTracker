"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { gpa, ResultsAnalysis, type Results } from "@/components/ResultsAnalysis";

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

interface AnalyticsPayload {
  course_performance: CoursePerf[];
  weak_subjects: WeakSubject[];
  attendance_trend: AttendanceDay[];
}

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [results, setResults] = useState<Results | null>(null);

  useEffect(() => {
    fetch("/api/results", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setResults)
      .catch(() => {});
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
  const attended = data.course_performance.reduce((n, c) => n + c.attended, 0);
  const held = attended + data.course_performance.reduce((n, c) => n + c.missed, 0);
  const attendance = held ? Math.round((attended / held) * 100) : null;

  return (
    <AppShell
      title="Academic Analytics"
      subtitle="Real performance charts, attendance trends, weak subjects, and semester comparisons"
    >
      <div className="space-y-5">
        {/* Overall numbers */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[
            ["CGPA", gpa(results?.cgpa ?? null)],
            ["Completed credits", String(results?.credits ?? "—")],
            ["Courses to clear", String(results?.pending.length ?? "—")],
            ["Attendance", attendance === null ? "—" : `${attendance}%`],
            ["Weak subjects", String(data.weak_subjects.length)],
          ].map(([label, value]) => (
            <div key={label} className="card p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
            </div>
          ))}
        </div>

        {results && results.semesters.some((s) => s.sgpa !== null) ? (
          <ResultsAnalysis data={results} />
        ) : (
          <p className="card p-5 text-sm text-slate-500">
            <a href="/results" className="font-semibold text-blue-600 hover:underline">
              Add your results
            </a>{" "}
            to see GPA, CGPA and grade graphs here.
          </p>
        )}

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

        <div>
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
