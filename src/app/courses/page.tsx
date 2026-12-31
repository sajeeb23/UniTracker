"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ExternalLink, Plus } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CourseDetailDrawer } from "@/components/CourseDetailDrawer";
import { CourseManagerDrawer } from "@/components/CourseManagerDrawer";
import { ConfirmDialog, type Confirm } from "@/components/ConfirmDialog";
import { ArchivedSection } from "@/components/ArchivedSection";
import type { CourseTrackerItem, Semester, UserSettings } from "@/lib/types";

export default function CourseTrackerPage() {
  const [courses, setCourses] = useState<CourseTrackerItem[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [filterSem, setFilterSem] = useState<string>("");
  const [selected, setSelected] = useState<CourseTrackerItem | null>(null);
  const [showManager, setShowManager] = useState(false);

  const [confirm, setConfirm] = useState<Confirm | null>(null);

  const load = useCallback(async () => {
    const q = filterSem ? `?semester_id=${filterSem}` : "";
    const data = await fetch(`/api/courses-tracker${q}`, { cache: "no-store" }).then((r) => r.json());
    setCourses(data.courses || []);
    setSemesters(data.semesters || []);
    setSettings(data.settings);
  }, [filterSem]);

  useEffect(() => {
    load();
  }, [load]);

  const archive = async (url: string) => {
    await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ is_archived: true }) });
    if (url.startsWith("/api/semesters") && filterSem) setFilterSem("");
    else await load();
  };
  const current = semesters.find((s) => s.id === filterSem) ?? (semesters.length === 1 ? semesters[0] : null);

  return (
    <AppShell
      title="Course Tracker"
      subtitle="Attendance, assignments, CT, quiz, and lab progress per course"
      rightAction={
        <button onClick={() => setShowManager(true)} className="btn-primary py-1.5 text-xs">
          <Plus className="h-3.5 w-3.5" /> Add Course
        </button>
      }
    >
      <div className="space-y-5">
        {semesters.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setFilterSem("")}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                filterSem === ""
                  ? "bg-blue-600 text-white"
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
                    ? "bg-blue-600 text-white"
                    : "border border-slate-200 bg-white text-slate-600"
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
        )}

        {current ? (
          <button
            onClick={() =>
              setConfirm({
                title: `Move ${current.name} to Past?`,
                message: "All its courses leave the dashboard, routine and analytics. You can view or restore it below.",
                action: () => archive(`/api/semesters/${current.id}`),
              })
            }
            className="btn-secondary py-1.5 text-xs"
          >
            Finish semester: move {current.name} to Past
          </button>
        ) : (
          semesters.length > 1 && <p className="text-xs text-slate-500">Select a semester to move it to Past.</p>
        )}

        {courses.length === 0 ? (
          <div className="card p-10 text-center">
            <p className="text-sm font-medium text-slate-700">No active courses.</p>
            <button onClick={() => setShowManager(true)} className="btn-primary mt-4 text-xs">
              <Plus className="h-3.5 w-3.5" /> Create Course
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

                  {/* Overall Internal Bar */}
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

                  {/* Attendance Row */}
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

                  {/* Per-Category Breakdown (CT / Quiz / Assignment / Lab / etc.) */}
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
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirm({
                          title: `Archive ${c.code}?`,
                          message: "It leaves the dashboard, routine and analytics. You can view or restore it below.",
                          action: () => archive(`/api/courses/${c.course_id}`),
                        });
                      }}
                      className="font-semibold text-slate-500 hover:text-rose-600"
                    >
                      Archive
                    </button>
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
        <ArchivedSection version={courses} onRestored={load} />
      </div>

      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />

      {settings && (
        <>
          <CourseDetailDrawer
            course={selected}
            settings={settings}
            onClose={() => setSelected(null)}
            onChanged={load}
          />
          <CourseManagerDrawer
            open={showManager}
            onClose={() => setShowManager(false)}
            settings={settings}
            onChanged={load}
          />
        </>
      )}
    </AppShell>
  );
}
