"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Archive, ExternalLink, Plus, RotateCcw } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CourseDetailDrawer } from "@/components/CourseDetailDrawer";
import { gpa, type Results } from "@/components/ResultsAnalysis";
import type { CourseTrackerItem, Semester, UserSettings } from "@/lib/types";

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

interface ArchivedPayload {
  semesters: Semester[];
  courses: Array<{
    id: string;
    code: string;
    title: string;
    credit_hours: number;
    semester_name: string;
  }>;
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

function needed(c: CoursePerf, target: number) {
  const n = Math.max(round(target), 0);
  return n > c.final_weight ? "Not possible" : String(n);
}

export default function CurrentSemesterPage() {
  const [tab, setTab] = useState<"courses" | "analytics" | "recovery" | "manage">("courses");
  const [courses, setCourses] = useState<CourseTrackerItem[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [filterSem, setFilterSem] = useState<string>("");
  const [selected, setSelected] = useState<CourseTrackerItem | null>(null);

  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [archived, setArchived] = useState<ArchivedPayload>({ semesters: [], courses: [] });
  const [showArchived, setShowArchived] = useState(false);

  // Manage Semester state
  const [semName, setSemName] = useState("");
  const [semTarget, setSemTarget] = useState("");
  const [newCourse, setNewCourse] = useState({
    semester_id: "",
    code: "",
    title: "",
    credit_hours: "3",
    type: "theory",
  });
  const [gradesByCourse, setGradesByCourse] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const q = filterSem ? `?semester_id=${filterSem}` : "";
    const [trackerData, analyticsData, resultsData, archiveData] = await Promise.all([
      fetch(`/api/courses-tracker${q}`, { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/analytics", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/results", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/archive", { cache: "no-store" }).then((r) => r.json()).catch(() => ({ semesters: [], courses: [] })),
    ]);

    const activeCourses: CourseTrackerItem[] = trackerData.courses || [];
    const activeSemesters: Semester[] = trackerData.semesters || [];
    setCourses(activeCourses);
    setSemesters(activeSemesters);
    setSettings(trackerData.settings);
    setAnalytics(analyticsData);
    setResults(resultsData);
    setArchived(archiveData);

    setNewCourse((prev) =>
      prev.semester_id || !activeSemesters[0]?.id
        ? prev
        : { ...prev, semester_id: activeSemesters[0].id }
    );

    setGradesByCourse((prev) => {
      const next = { ...prev };
      for (const c of activeCourses) {
        if (!next[c.course_id] && c.projected_letter) {
          next[c.course_id] = c.projected_letter;
        }
      }
      return next;
    });
  }, [filterSem]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleCleared = async (id: string, isCleared: boolean) => {
    await fetch(`/api/courses/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_cleared: !isCleared }),
    });
    await load();
  };

  const addSemester = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!semName.trim()) return;
    setError(null);
    const res = await fetch("/api/semesters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: semName.trim(),
        target_gpa: semTarget ? Number(semTarget) : null,
        status: "active",
      }),
    });
    if (!res.ok) {
      setError("Could not create semester.");
      return;
    }
    setSemName("");
    setSemTarget("");
    setMessage("New semester added.");
    await load();
  };

  const addCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    const semesterId = newCourse.semester_id || semesters[0]?.id;
    if (!semesterId) {
      setError("Create a semester first before adding a course.");
      return;
    }
    setError(null);
    setMessage(null);
    const res = await fetch("/api/courses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        semester_id: semesterId,
        code: newCourse.code.trim(),
        title: newCourse.title.trim(),
        credit_hours: Number(newCourse.credit_hours),
        type: newCourse.type,
        ca_weight: settings?.default_ca_weight ?? 60,
        final_weight: settings?.default_final_weight ?? 40,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Could not add course.");
      return;
    }
    setNewCourse((prev) => ({ ...prev, code: "", title: "" }));
    setMessage(`Added ${json.code} · ${json.title}.`);
    await load();
  };

  const archiveSingleCourse = async (c: CourseTrackerItem) => {
    const letter = gradesByCourse[c.course_id];
    if (!letter) {
      setError(`Choose an earned grade for ${c.code} before archiving.`);
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ course_id: c.course_id, letter_grade: letter }],
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not archive course.");
        return;
      }
      setMessage(
        `${c.code} (${letter}) archived and sent to Entire Varsity Analytics. Overall CGPA: ${gpa(json.cgpa)}.`
      );
      await load();
    } finally {
      setBusy(false);
    }
  };

  const archiveSemester = async (sem: Semester, semCourses: CourseTrackerItem[]) => {
    for (const c of semCourses) {
      if (!gradesByCourse[c.course_id]) {
        setError(`Choose an earned grade for every course in ${sem.name} (missing ${c.code}).`);
        return;
      }
    }
    if (
      !window.confirm(
        `End and archive ${sem.name} (${semCourses.length} course(s)) and send grades to Entire Varsity Analytics?`
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          semester_id: sem.id,
          items: semCourses.map((c) => ({
            course_id: c.course_id,
            letter_grade: gradesByCourse[c.course_id],
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not archive semester.");
        return;
      }
      setMessage(
        `${sem.name} archived and ${json.archived_count} course(s) sent to Entire Varsity Analytics. Overall CGPA: ${gpa(json.cgpa)}.`
      );
      await load();
    } finally {
      setBusy(false);
    }
  };

  const restoreItem = async (type: "course" | "semester", id: string) => {
    await fetch("/api/archive", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, id }),
    });
    setMessage("Restored to active courses.");
    await load();
  };

  const recoveryCourses = courses.filter((c) => c.is_recovery);
  const retakeRule = settings?.retake_rule || "best_grade";
  const gradeList = results?.grades || [];

  const scoredCourses = analytics?.course_performance.filter((c) => c.ca_pct !== null) ?? [];
  const attended = analytics?.course_performance.reduce((n, c) => n + c.attended, 0) ?? 0;
  const held = attended + (analytics?.course_performance.reduce((n, c) => n + c.missed, 0) ?? 0);
  const attendance = held ? Math.round((attended / held) * 100) : null;
  const marked = analytics?.course_performance.filter((c) => !c.is_recovery && c.graded_ca_weight > 0) ?? [];
  const tracked = analytics?.course_performance.filter((c) => c.attended + c.missed > 0) ?? [];
  const taskTotal = analytics ? Object.values(analytics.task_status).reduce((a, b) => a + b, 0) : 0;
  const goals = analytics
    ? [
        ["CGPA", results?.cgpa, analytics.settings.target_cgpa],
        ["Credits", results?.credits, analytics.settings.target_total_credits],
      ].filter((g): g is [string, number, number] => typeof g[1] === "number" && !!g[2])
    : [];

  return (
    <AppShell
      title="Current Semester Analytics"
      subtitle="Current semester courses, assessments, progress, analytics, recovery, and semester management"
    >
      <div className="space-y-5">
        {/* View Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "courses", label: `Courses (${courses.length})` },
              { id: "analytics", label: "Analytics" },
              { id: "recovery", label: `Recovery (${recoveryCourses.length})` },
              { id: "manage", label: "Manage Semester" },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id as "courses" | "analytics" | "recovery" | "manage")}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  tab === item.id
                    ? "bg-blue-600 text-white"
                    : "border border-slate-200 bg-white text-slate-600"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === "courses" && semesters.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setFilterSem("")}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  filterSem === ""
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-600"
                }`}
              >
                All Semesters
              </button>
              {semesters.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setFilterSem(s.id)}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    filterSem === s.id
                      ? "bg-slate-900 text-white"
                      : "border border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {tab === "courses" && (
          <>
            {courses.length === 0 ? (
              <div className="card p-10 text-center">
                <p className="text-sm font-medium text-slate-700">No courses tracked yet.</p>
                <button onClick={() => setTab("manage")} className="btn-primary mt-4 text-xs">
                  <Plus className="h-3.5 w-3.5" /> Add Semester &amp; Course
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {courses.map((c) => {
                  const caPct = Math.min(100, Math.round((c.earned_ca / Math.max(c.ca_weight, 1)) * 100));
                  return (
                    <div
                      key={c.course_id}
                      onClick={() => setSelected(c)}
                      className="card cursor-pointer p-5 transition hover:border-blue-300"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold uppercase text-blue-600">{c.code}</span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600">
                              {c.type}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {c.semester_name} · {c.credit_hours} CH
                            </span>
                          </div>
                          <h2 className="mt-1 truncate text-base font-bold text-slate-900">{c.title}</h2>
                          {c.instructor && <p className="text-xs text-slate-500">{c.instructor}</p>}
                        </div>
                        <div className="text-right">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              c.status_tone === "danger"
                                ? "bg-rose-50 text-rose-600"
                                : c.status_tone === "watch"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {c.projected_letter || c.status_tone}
                          </span>
                          <p className="mt-1 text-[11px] text-slate-400">{c.slot_count} slot(s)</p>
                        </div>
                      </div>

                      <div className="mt-4">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-500">Internal Marks</span>
                          <span className="font-semibold text-slate-900">
                            {c.earned_ca.toFixed(1)} / {c.ca_weight}
                          </span>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-blue-600" style={{ width: `${caPct}%` }} />
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                        <span className="text-slate-600">
                          Attendance:{" "}
                          <strong className="text-slate-900">
                            {c.attended + c.missed > 0 ? `${c.attendance_pct}%` : "Not logged"}
                          </strong>{" "}
                          ({c.attended}P / {c.missed}A)
                        </span>
                        <span
                          className={`font-semibold ${
                            c.max_absences > 0 && c.safe_skips_left <= 0 ? "text-rose-600" : "text-slate-700"
                          }`}
                        >
                          {c.max_absences > 0 ? `${c.safe_skips_left} skips left` : "No cap"}
                        </span>
                      </div>

                      {c.categories_progress.length > 0 && (
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          {c.categories_progress.map((cp) => (
                            <div key={cp.category} className="rounded-lg border border-slate-100 px-2.5 py-1.5 text-xs">
                              <div className="flex items-center justify-between">
                                <span className="truncate font-medium text-slate-700">{cp.category}</span>
                                <span className="font-semibold text-blue-700">
                                  {cp.earned.toFixed(1)}/{cp.weight || "—"}
                                </span>
                              </div>
                              <p className="text-[10px] text-slate-400">
                                {cp.completed_count}/{cp.total_count} item(s) done
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                        <span>
                          {c.graded_assessments}/{c.total_assessments} graded · {c.upcoming_assessments} pending
                        </span>
                        {c.classroom_url && (
                          <a
                            href={c.classroom_url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                          >
                            Classroom <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === "analytics" && analytics && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                ["Active courses", String(analytics.course_performance.length)],
                ["Attendance", attendance === null ? "—" : `${attendance}%`],
                ["Tasks logged", String(taskTotal)],
                ["Weak subjects", String(analytics.weak_subjects.length)],
              ].map(([label, value]) => (
                <div key={label} className="card p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
                </div>
              ))}
            </div>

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
                            <td>{complete ? needed(c, analytics.a_plus_min - c.earned_ca) : "After all marks"}</td>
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
                        <p className={`text-xl font-bold ${key === "missed" && analytics.task_status[key] ? "text-rose-600" : "text-slate-900"}`}>
                          {analytics.task_status[key] ?? 0}
                        </p>
                        <p className="text-[11px] text-slate-500">{label}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            <section className="card p-5">
              <div className="mb-3 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-500" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Weak Subjects Attention ({analytics.weak_subjects.length})
                </h2>
              </div>
              {analytics.weak_subjects.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No weak subjects flagged based on your current scores and attendance logs.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {analytics.weak_subjects.map((ws) => (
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

            <section className="card p-5">
              <h2 className="mb-4 text-sm font-semibold text-slate-900">Course Performance (%)</h2>
              {scoredCourses.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  Add assessment scores inside Courses to populate this chart.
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

            <section className="card p-5">
              <h2 className="mb-4 text-sm font-semibold text-slate-900">Attendance Trend (Logged Days)</h2>
              {analytics.attendance_trend.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  Log attendance on Today&apos;s Classes to view your attendance trend.
                </p>
              ) : (
                <div className="flex h-40 items-end gap-2 overflow-x-auto pb-1">
                  {analytics.attendance_trend.map((d) => (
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
        )}

        {tab === "recovery" && (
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
        )}

        {tab === "manage" && (
          <div className="space-y-5">
            {error && (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
                {error}
              </p>
            )}
            {message && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
                <span>{message}</span>
                <Link href="/results" className="font-semibold text-emerald-900 underline">
                  View Entire Varsity Analytics →
                </Link>
              </div>
            )}

            <section className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Start a New Semester</h2>
                  <p className="text-xs text-slate-500">Create an active semester, then add courses to it below.</p>
                </div>
                <form onSubmit={addSemester} className="flex flex-wrap items-center gap-2">
                  <input
                    className="input w-44 py-1.5 text-xs"
                    placeholder="e.g. 2:1 Spring 2026"
                    required
                    value={semName}
                    onChange={(e) => setSemName(e.target.value)}
                  />
                  <input
                    className="input w-24 py-1.5 text-xs"
                    type="number"
                    step="0.05"
                    placeholder="Target GPA"
                    value={semTarget}
                    onChange={(e) => setSemTarget(e.target.value)}
                  />
                  <button type="submit" className="btn-primary py-1.5 text-xs">
                    <Plus className="h-3.5 w-3.5" /> Add Semester
                  </button>
                </form>
              </div>
            </section>

            <section className="card p-5">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Add New Course</h2>
              <form onSubmit={addCourse} className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                <select
                  aria-label="Semester"
                  className="input text-xs"
                  value={newCourse.semester_id || semesters[0]?.id || ""}
                  onChange={(e) => setNewCourse({ ...newCourse, semester_id: e.target.value })}
                >
                  {semesters.length === 0 && <option value="">No active semester</option>}
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <input
                  className="input text-xs"
                  placeholder="Code, e.g. CSE 321"
                  required
                  value={newCourse.code}
                  onChange={(e) => setNewCourse({ ...newCourse, code: e.target.value })}
                />
                <input
                  className="input text-xs sm:col-span-2"
                  placeholder="Course title"
                  required
                  value={newCourse.title}
                  onChange={(e) => setNewCourse({ ...newCourse, title: e.target.value })}
                />
                <input
                  className="input text-xs"
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="12"
                  placeholder="Credits"
                  required
                  value={newCourse.credit_hours}
                  onChange={(e) => setNewCourse({ ...newCourse, credit_hours: e.target.value })}
                />
                <select
                  aria-label="Course type"
                  className="input text-xs"
                  value={newCourse.type}
                  onChange={(e) => setNewCourse({ ...newCourse, type: e.target.value })}
                >
                  <option value="theory">Theory</option>
                  <option value="lab">Lab</option>
                  <option value="project">Project</option>
                  <option value="thesis">Thesis</option>
                  <option value="supple">Supple (Recovery)</option>
                  <option value="retake">Retake (Recovery)</option>
                </select>
                <div className="col-span-2 flex justify-end sm:col-span-6">
                  <button type="submit" disabled={semesters.length === 0} className="btn-primary py-1.5 text-xs disabled:opacity-50">
                    <Plus className="h-3.5 w-3.5" /> Add Course
                  </button>
                </div>
              </form>
            </section>

            {semesters.length === 0 ? (
              <div className="card p-8 text-center text-sm text-slate-500">
                No active semesters yet. Create one above to start adding courses.
              </div>
            ) : (
              semesters.map((sem) => {
                const semCourses = courses.filter((c) => c.semester_id === sem.id);
                const totalCredits = semCourses.reduce((sum, c) => sum + c.credit_hours, 0);

                return (
                  <section key={sem.id} className="card p-5">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900">{sem.name}</h2>
                        <p className="text-xs text-slate-500">
                          {semCourses.length} active course(s) · {totalCredits} credits
                          {sem.target_gpa ? ` · Target GPA ${sem.target_gpa}` : ""}
                        </p>
                      </div>
                      <button
                        disabled={busy}
                        onClick={() => archiveSemester(sem, semCourses)}
                        className="btn-primary py-1.5 text-xs disabled:opacity-50"
                      >
                        <Archive className="h-3.5 w-3.5" /> End &amp; Archive Semester
                      </button>
                    </div>

                    {semCourses.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-500">
                        No active courses in this semester.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {semCourses.map((c) => (
                          <div
                            key={c.course_id}
                            className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold uppercase text-blue-600">{c.code}</span>
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600">
                                  {c.type}
                                </span>
                                <span className="text-xs text-slate-400">{c.credit_hours} CH</span>
                              </div>
                              <p className="truncate font-medium text-slate-900">{c.title}</p>
                            </div>

                            <div className="flex items-center gap-2">
                              <select
                                aria-label={`Earned grade for ${c.code}`}
                                className="input w-36 py-1.5 text-xs"
                                value={gradesByCourse[c.course_id] ?? ""}
                                onChange={(e) =>
                                  setGradesByCourse((prev) => ({
                                    ...prev,
                                    [c.course_id]: e.target.value,
                                  }))
                                }
                              >
                                <option value="">Earned grade</option>
                                {gradeList.map((g) => (
                                  <option key={g.letter} value={g.letter}>
                                    {g.letter === "F*" ? "F* (not passed)" : `${g.letter} (${g.gp.toFixed(2)})`}
                                  </option>
                                ))}
                              </select>
                              <button
                                disabled={busy}
                                onClick={() => archiveSingleCourse(c)}
                                className="btn-secondary py-1.5 text-xs disabled:opacity-50"
                              >
                                <Archive className="h-3.5 w-3.5" /> Archive
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })
            )}

            {(archived.semesters.length > 0 || archived.courses.length > 0) && (
              <section className="card p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Archived Semesters &amp; Courses ({archived.courses.length})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Ended courses whose grades were sent to{" "}
                      <Link href="/results" className="font-semibold text-blue-600 hover:underline">
                        Entire Varsity Analytics
                      </Link>
                      .
                    </p>
                  </div>
                  <button
                    onClick={() => setShowArchived(!showArchived)}
                    className="btn-secondary py-1.5 text-xs"
                  >
                    {showArchived ? "Hide Archive" : "Show Archive"}
                  </button>
                </div>

                {showArchived && (
                  <div className="mt-4 space-y-2 divide-y divide-slate-100">
                    {archived.semesters.map((s) => (
                      <div key={s.id} className="flex items-center justify-between pt-2 text-xs">
                        <span className="font-semibold text-slate-800">Semester: {s.name}</span>
                        <button
                          onClick={() => restoreItem("semester", s.id)}
                          className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
                        >
                          <RotateCcw className="h-3 w-3" /> Restore Semester
                        </button>
                      </div>
                    ))}
                    {archived.courses.map((c) => (
                      <div key={c.id} className="flex items-center justify-between pt-2 text-xs">
                        <span>
                          <strong className="text-slate-900">{c.code}</strong> · {c.title}{" "}
                          <span className="text-slate-400">({c.semester_name})</span>
                        </span>
                        <button
                          onClick={() => restoreItem("course", c.id)}
                          className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
                        >
                          <RotateCcw className="h-3 w-3" /> Restore
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>

      {settings && (
        <CourseDetailDrawer
          course={selected}
          settings={settings}
          onClose={() => setSelected(null)}
          onChanged={load}
        />
      )}
    </AppShell>
  );
}
