"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Archive, Plus, RotateCcw } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CourseManagerDrawer } from "@/components/CourseManagerDrawer";
import { gpa, type Results } from "@/components/ResultsAnalysis";
import type { CourseTrackerItem, Semester, UserSettings } from "@/lib/types";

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

export default function ManageCurrentSemesterPage() {
  const [courses, setCourses] = useState<CourseTrackerItem[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [archived, setArchived] = useState<ArchivedPayload>({ semesters: [], courses: [] });
  const [showArchived, setShowArchived] = useState(false);

  const [semName, setSemName] = useState("");
  const [semTarget, setSemTarget] = useState("");
  const [gradesByCourse, setGradesByCourse] = useState<Record<string, string>>({});
  const [showManager, setShowManager] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [trackerData, resultsData, archiveData] = await Promise.all([
      fetch("/api/courses-tracker", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/results", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/archive", { cache: "no-store" }).then((r) => r.json()).catch(() => ({ semesters: [], courses: [] })),
    ]);

    const activeCourses: CourseTrackerItem[] = trackerData.courses || [];
    setCourses(activeCourses);
    setSemesters(trackerData.semesters || []);
    setSettings(trackerData.settings);
    setResults(resultsData);
    setArchived(archiveData);

    setGradesByCourse((prev) => {
      const next = { ...prev };
      for (const c of activeCourses) {
        if (!next[c.course_id] && c.projected_letter) {
          next[c.course_id] = c.projected_letter;
        }
      }
      return next;
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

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
        `${c.code} (${letter}) archived and sent to Results. Overall CGPA: ${gpa(json.cgpa)}.`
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
        `End and archive ${sem.name} (${semCourses.length} course(s)) and send grades to Entire Varsity Results?`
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
        `${sem.name} archived and ${json.archived_count} course(s) sent to Results. Updated Overall CGPA: ${gpa(json.cgpa)}.`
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

  const gradeList = results?.grades || [];

  return (
    <AppShell
      title="Manage My Current Semester"
      subtitle="Add new semester active courses and archive ended courses with earned grades to Entire Varsity CGPA"
      rightAction={
        <button onClick={() => setShowManager(true)} className="btn-primary py-1.5 text-xs">
          <Plus className="h-3.5 w-3.5" /> Add Course
        </button>
      }
    >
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
              View Entire Varsity CGPA →
            </Link>
          </div>
        )}

        {/* Summary Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ["Active Semesters", String(semesters.length)],
            ["Active Courses", String(courses.length)],
            ["Overall CGPA", gpa(results?.cgpa ?? null)],
            ["Completed Credits", String(results?.credits ?? "—")],
          ].map(([label, value]) => (
            <div key={label} className="card p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
            </div>
          ))}
        </div>

        {/* Add New Semester */}
        <section className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Start a New Semester</h2>
              <p className="text-xs text-slate-500">Create an active semester, then add courses to it.</p>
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

        {/* Active Semesters & End/Archive Flow */}
        {semesters.length === 0 ? (
          <div className="card p-8 text-center text-sm text-slate-500">
            No active semesters yet. Create one above or click <strong>Add Course</strong>.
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
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setShowManager(true)}
                      className="btn-secondary py-1.5 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Course
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => archiveSemester(sem, semCourses)}
                      className="btn-primary py-1.5 text-xs disabled:opacity-50"
                    >
                      <Archive className="h-3.5 w-3.5" /> End &amp; Archive Semester
                    </button>
                  </div>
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

        {/* Archived History */}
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
                    Results &amp; CGPA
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

      {settings && (
        <CourseManagerDrawer
          open={showManager}
          onClose={() => setShowManager(false)}
          settings={settings}
          onChanged={load}
        />
      )}
    </AppShell>
  );
}
