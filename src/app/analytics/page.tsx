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
  earned_ca: number;
  ca_weight: number;
  graded_ca_weight: number;
  final_weight: number;
  is_recovery: boolean;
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
  task_status: Record<string, number>;
  a_plus_min: number;
  settings: { target_cgpa: number | null; target_total_credits: number | null };
}

const TASK_LABELS: [string, string][] = [
  ["upcoming", "Upcoming"],
  ["draft_ready", "Draft ready"],
  ["submitted", "Submitted"],
  ["verified", "Verified"],
  ["graded", "Graded"],
  ["missed", "Missed"],
];

const round = (n: number) => Math.round(n * 100) / 100;

// Marks still needed in the final; pass mark is 40% of the final (16 of 40)
function needed(c: CoursePerf, target: number) {
  const n = Math.max(round(target), 0);
  return n > c.final_weight ? "Not possible" : String(n);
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

  // Recovery (supplementary/retake) courses keep old marks, so they are left out of the marks table
  const marked = data.course_performance.filter((c) => !c.is_recovery && c.graded_ca_weight > 0);
  const tracked = data.course_performance.filter((c) => c.attended + c.missed > 0);
  const taskTotal = Object.values(data.task_status).reduce((a, b) => a + b, 0);
  const goals = [
    ["CGPA", results?.cgpa, data.settings.target_cgpa],
    ["Credits", results?.credits, data.settings.target_total_credits],
  ].filter((g): g is [string, number, number] => typeof g[1] === "number" && !!g[2]);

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

        {goals.length > 0 && (
          <section className="card p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Progress to Your Targets</h2>
            <div className="space-y-3">
              {goals.map(([label, now, target]) => (
                <div key={label}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-semibold text-slate-800">{label}</span>
                    <span className="text-slate-600">
                      {label === "CGPA" ? gpa(now) : now} of {label === "CGPA" ? gpa(target) : target}
                    </span>
                  </div>
                  <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-blue-600" style={{ width: `${Math.min(100, (now / target) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="card p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Continuous Marks and Final Target</h2>
          {marked.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">Add CT, assignment or lab marks to see this.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead className="text-slate-500">
                  <tr>
                    <th className="py-1.5 font-semibold">Course</th>
                    <th className="font-semibold">Marks so far</th>
                    <th className="font-semibold">Final: to pass</th>
                    <th className="font-semibold">Final: for A+</th>
                  </tr>
                </thead>
                <tbody>
                  {marked.map((c) => {
                    const complete = c.graded_ca_weight >= c.ca_weight;
                    return (
                      <tr key={c.course_id} className="border-t border-slate-100 text-slate-700">
                        <td className="py-2 font-semibold text-slate-900">{c.code}</td>
                        <td>
                          {round(c.earned_ca)} / {round(c.graded_ca_weight)}
                          {!complete && <span className="text-slate-400"> (of {c.ca_weight})</span>}
                        </td>
                        <td>{needed(c, c.final_weight * 0.4)}</td>
                        <td>{complete ? needed(c, data.a_plus_min - c.earned_ca) : "After all marks"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <section className="card p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Attendance by Subject</h2>
            {tracked.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">No attendance logged yet.</p>
            ) : (
              <div className="space-y-3">
                {tracked.map((c) => (
                  <div key={c.course_id}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="font-semibold text-slate-800">{c.code}</span>
                      <span className="text-slate-600">
                        {c.attended}/{c.attended + c.missed} · {c.attendance_pct}%
                      </span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${c.attendance_pct < 75 ? "bg-rose-500" : "bg-blue-600"}`}
                        style={{ width: `${Math.min(100, c.attendance_pct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">CT, Assignment and Lab Report Status ({taskTotal})</h2>
            {taskTotal === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">No items added yet.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 text-center">
                {TASK_LABELS.map(([key, label]) => (
                  <div key={key} className="rounded-xl bg-slate-50 p-3">
                    <p className={`text-xl font-bold ${key === "missed" && data.task_status[key] ? "text-rose-600" : "text-slate-900"}`}>
                      {data.task_status[key] ?? 0}
                    </p>
                    <p className="text-[11px] text-slate-500">{label}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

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
