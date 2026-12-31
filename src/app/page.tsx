"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Layers, Video } from "lucide-react";
import { WEEKDAY_NAMES, type AttendanceStatus, type CourseMarksSummary, type DashboardResponse } from "@/lib/types";
import { AppShell } from "@/components/AppShell";
import { CourseManagerDrawer } from "@/components/CourseManagerDrawer";
import { CourseDetailDrawer } from "@/components/CourseDetailDrawer";
import { OnboardingWizard } from "@/components/OnboardingWizard";
import { CgpaTrend, gpa, type Results } from "@/components/ResultsAnalysis";

const round = (n: number) => Math.round(n * 100) / 100;

function Stats({ items }: { items: [string, string][] }) {
  return (
    <div className="grid grid-cols-3 gap-3">
      {items.map(([label, value]) => (
        <div key={label} className="card p-4">
          <p className="text-[11px] font-semibold text-slate-500">{label}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
        </div>
      ))}
    </div>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [tab, setTab] = useState<"semester" | "overall">("semester");
  const [loading, setLoading] = useState(true);
  const [showManager, setShowManager] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<CourseMarksSummary | null>(null);

  const load = useCallback(async () => {
    try {
      const [dash, res] = await Promise.all([
        fetch("/api/dashboard", { cache: "no-store" }),
        fetch("/api/results", { cache: "no-store" }),
      ]);
      if (dash.ok) setData((await dash.json()) as DashboardResponse);
      if (res.ok) setResults((await res.json()) as Results);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markAttendance = async (slotId: string, status: AttendanceStatus) => {
    if (!data) return;
    await fetch("/api/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slot_id: slotId, class_date: data.today_date, status }),
    });
    await load();
  };

  const patch = async (url: string, body: object) => {
    await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    await load();
  };

  if (loading || !data) {
    return (
      <AppShell title="Dashboard">
        <div className="py-16 text-center text-sm text-slate-500">Loading dashboard...</div>
      </AppShell>
    );
  }

  const courses = [...data.marks_table, ...data.recovery_courses.filter((c) => !c.is_cleared)];
  const ids = new Set(courses.map((c) => c.course_id));
  const today = data.today_slots.filter((s) => ids.has(s.course_id));
  const next = data.next_class;
  const attended = courses.reduce((n, c) => n + c.attended, 0);
  const held = attended + courses.reduce((n, c) => n + c.missed, 0);
  const aPlus = data.settings.grade_scale.find((g) => g.letter === "A+")?.min_mark ?? 80;
  const need = (c: CourseMarksSummary, marks: number) => {
    const n = Math.max(round(marks), 0);
    return n > c.final_weight ? "Not possible" : String(n);
  };

  return (
    <AppShell
      title="Dashboard"
      subtitle={`${WEEKDAY_NAMES[data.today_weekday]}, ${data.today_date}`}
      alertCount={data.counts.unread_alerts}
      rightAction={
        <button onClick={() => setShowManager(true)} className="btn-secondary py-1.5 text-xs">
          <Layers className="h-3.5 w-3.5" /> Manage courses
        </button>
      }
    >
      {data.needs_onboarding ? (
        <OnboardingWizard settings={data.settings} onComplete={load} />
      ) : (
        <div className="space-y-4">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
            {(["semester", "overall"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${tab === t ? "bg-blue-600 text-white" : "text-slate-600"}`}
              >
                {t === "semester" ? "This Semester" : "Overall"}
              </button>
            ))}
          </div>

          {tab === "semester" ? (
            <>
              <Stats
                items={[
                  ["Attendance", held ? `${Math.round((attended / held) * 100)}%` : "—"],
                  ["Courses", String(courses.length)],
                  ["Credits", String(round(courses.reduce((n, c) => n + c.credit_hours, 0)))],
                ]}
              />

              <section className="card p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">Today&apos;s classes</h2>
                  <Link href="/routine" className="text-xs font-medium text-blue-600 hover:underline">
                    Routine →
                  </Link>
                </div>
                {today.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No class today.
                    {next && ` Next: ${next.course_code}, ${WEEKDAY_NAMES[next.day_of_week]} ${next.start_time}.`}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {today.map((slot) => (
                      <li key={slot.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {slot.course_code} · {slot.course_title}
                          </p>
                          <p className="text-xs text-slate-500">
                            {slot.start_time}–{slot.end_time} · {slot.mode}
                          </p>
                        </div>
                        <div className="flex gap-1.5">
                          {slot.meet_url && (
                            <a href={slot.meet_url} target="_blank" rel="noreferrer" className="btn-primary py-1.5 text-xs">
                              <Video className="h-3.5 w-3.5" /> Join
                            </a>
                          )}
                          {(["attended", "missed"] as const).map((status) => (
                            <button
                              key={status}
                              onClick={() => markAttendance(slot.id, status)}
                              className={`rounded-lg border px-3 py-1.5 text-xs font-medium capitalize ${
                                slot.today_attendance !== status
                                  ? "border-slate-200 bg-white text-slate-600"
                                  : status === "attended"
                                  ? "border-emerald-600 bg-emerald-600 text-white"
                                  : "border-rose-600 bg-rose-600 text-white"
                              }`}
                            >
                              {status}
                            </button>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {data.next_deadlines.length > 0 && (
                <section className="card p-5">
                  <h2 className="mb-2 text-sm font-semibold text-slate-900">
                    To do{data.counts.overdue > 0 && <span className="text-rose-600"> · {data.counts.overdue} overdue</span>}
                  </h2>
                  <ul className="divide-y divide-slate-100">
                    {data.next_deadlines.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-2 py-2">
                        <div>
                          <p className="text-sm font-medium text-slate-900">
                            {a.course_code} · {a.title}
                          </p>
                          <p className="text-xs text-slate-500">
                            {a.due_at ? new Date(a.due_at).toLocaleString() : a.category}
                          </p>
                        </div>
                        <button
                          onClick={() => patch(`/api/assessments/${a.id}`, { status: "submitted" })}
                          className="btn-secondary py-1.5 text-xs"
                        >
                          <Check className="h-3.5 w-3.5" /> Done
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="card p-5">
                <h2 className="text-sm font-semibold text-slate-900">Courses</h2>
                <p className="mb-2 text-xs text-slate-500">Click a course to add marks.</p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[460px] text-left text-sm">
                    <thead className="text-xs text-slate-500">
                      <tr>
                        <th className="py-2 font-medium">Course</th>
                        <th className="font-medium">Marks</th>
                        <th className="font-medium">Final to pass</th>
                        <th className="font-medium">Final for A+</th>
                        <th className="text-right font-medium">Attendance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {courses.map((c) => {
                        const complete = c.graded_ca_weight >= c.ca_weight;
                        return (
                          <tr key={c.course_id} onClick={() => setSelectedCourse(c)} className="cursor-pointer hover:bg-blue-50/50">
                            <td className="py-2.5 pr-2">
                              <button className="text-left">
                                <span className="block font-semibold text-slate-900">{c.code}</span>
                                <span className="block text-xs text-slate-500">{c.title}</span>
                              </button>
                            </td>
                            <td>
                              {c.graded_ca_weight > 0 ? `${round(c.earned_ca)} / ${c.ca_weight}` : "—"}
                            </td>
                            <td>{c.is_recovery ? "—" : need(c, c.final_weight * 0.4)}</td>
                            <td>{!c.is_recovery && complete ? need(c, aPlus - c.earned_ca) : "—"}</td>
                            <td className={`text-right ${c.attended + c.missed > 0 && c.attendance_pct < 75 ? "font-semibold text-rose-600" : ""}`}>
                              {c.attended + c.missed > 0 ? `${c.attendance_pct}%` : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : results && results.semesters.some((sem) => sem.courses.length > 0) ? (
            <>
              <Stats
                items={[
                  ["CGPA", gpa(results.cgpa)],
                  ["Completed credits", String(results.credits)],
                  ["To clear", String(results.pending.length)],
                ]}
              />
              <section className="card p-5">
                <h2 className="mb-2 text-sm font-semibold text-slate-900">CGPA over time</h2>
                <CgpaTrend semesters={results.semesters} target={results.target_cgpa} />
              </section>
              {results.pending.length > 0 && (
                <section className="card p-5">
                  <h2 className="mb-2 text-sm font-semibold text-slate-900">Courses to clear</h2>
                  <ul className="space-y-1 text-sm text-slate-700">
                    {results.pending.map((c) => (
                      <li key={c.id}>
                        <span className="font-semibold">{c.course_code}</span> · {c.course_title}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <Link href="/analytics" className="inline-block text-sm font-semibold text-blue-600 hover:underline">
                Full analytics →
              </Link>
            </>
          ) : (
            <p className="card p-5 text-sm text-slate-500">
              <Link href="/results" className="font-semibold text-blue-600 hover:underline">
                Add your results
              </Link>{" "}
              to see your overall university numbers.
            </p>
          )}
        </div>
      )}
      <CourseManagerDrawer
        open={showManager}
        onClose={() => setShowManager(false)}
        settings={data.settings}
        onChanged={load}
      />

      <CourseDetailDrawer
        course={selectedCourse}
        settings={data.settings}
        onClose={() => setSelectedCourse(null)}
        onChanged={load}
      />
    </AppShell>
  );
}
