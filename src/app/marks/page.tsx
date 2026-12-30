"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { CourseDetailDrawer } from "@/components/CourseDetailDrawer";
import { findGradeForPercentage } from "@/lib/grading";
import type { CourseTrackerItem, UserSettings } from "@/lib/types";

export default function MarksCalculatorPage() {
  const [courses, setCourses] = useState<CourseTrackerItem[]>([]);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [whatIfFinals, setWhatIfFinals] = useState<Record<string, number>>({});
  const [editing, setEditing] = useState<CourseTrackerItem | null>(null);

  const load = useCallback(async () => {
    const data = await fetch("/api/courses-tracker", { cache: "no-store" }).then((r) => r.json());
    setCourses(data.courses || []);
    setSettings(data.settings);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const scale = settings?.grade_scale || [];

  return (
    <AppShell
      title="Marks Calculator"
      subtitle="Internal marks, final exam what-if simulator, projected grades, and required marks for A+"
    >
      <div className="space-y-4">
        {scale.length === 0 && (
          <div className="card border-blue-200 bg-blue-50/50 p-4 text-sm text-blue-900">
            Configure your university&apos;s grade scale in{" "}
            <Link href="/settings" className="font-semibold underline">
              Settings
            </Link>{" "}
            to calculate projected letter grades and required final marks.
          </div>
        )}

        {courses.length === 0 ? (
          <div className="card p-10 text-center text-sm text-slate-500">
            No courses added yet. Add a course first from{" "}
            <Link href="/courses" className="font-semibold text-blue-600 underline">
              Courses
            </Link>
            .
          </div>
        ) : (
          <div className="space-y-4">
            {courses.map((c) => {
              const totalMax = c.ca_weight + c.final_weight;
              const defaultFinal =
                c.final_earned !== null ? c.final_earned : Math.round(c.final_weight * 0.75 * 10) / 10;
              const simFinal = whatIfFinals[c.course_id] ?? defaultFinal;
              const simTotal = Math.round((c.earned_ca + c.pending_ca_weight + simFinal) * 10) / 10;
              const simPct = (simTotal / Math.max(totalMax, 1)) * 100;
              const lockedTotal = Math.round((c.earned_ca + simFinal) * 10) / 10;
              const lockedPct = (lockedTotal / Math.max(totalMax, 1)) * 100;

              const projGrade = findGradeForPercentage(scale, simPct);
              const lockedGrade = findGradeForPercentage(scale, lockedPct);
              const topGrades = [...scale].sort((a, b) => b.min_mark - a.min_mark).slice(0, 4);

              return (
                <section key={c.course_id} className="card p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase text-blue-600">
                        {c.code} · Internal /{c.ca_weight} · Final /{c.final_weight}
                      </p>
                      <h2 className="text-base font-bold text-slate-900">{c.title}</h2>
                    </div>
                    <button onClick={() => setEditing(c)} className="btn-secondary py-1.5 text-xs">
                      Edit Scores
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
                    {/* Actual Earned */}
                    <div className="rounded-xl bg-slate-50 p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Current Standing
                      </p>
                      <p className="mt-1 text-2xl font-bold text-slate-900">
                        {c.earned_ca.toFixed(1)}
                        <span className="text-sm font-normal text-slate-400"> / {c.ca_weight}</span>
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Pending internal weight: {c.pending_ca_weight}
                        {c.final_earned !== null ? ` · Final recorded: ${c.final_earned}/${c.final_weight}` : ""}
                      </p>
                    </div>

                    {/* Interactive What-If Final Slider */}
                    <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-3.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-blue-800">What-If Final Score</span>
                        <span className="font-bold text-blue-700">
                          {simFinal.toFixed(1)} / {c.final_weight}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={c.final_weight}
                        step={0.5}
                        value={simFinal}
                        onChange={(e) =>
                          setWhatIfFinals((prev) => ({
                            ...prev,
                            [c.course_id]: Number(e.target.value),
                          }))
                        }
                        className="mt-3 w-full accent-blue-600"
                      />
                      <div className="mt-2 flex items-center justify-between text-xs">
                        <span className="text-slate-600">
                          Projected: <strong>{simTotal}</strong> ({projGrade?.letter ?? "—"})
                        </span>
                        <span className="text-slate-500">
                          Locked: {lockedTotal} ({lockedGrade?.letter ?? "—"})
                        </span>
                      </div>
                    </div>

                    {/* Required Final Marks Table */}
                    <div className="rounded-xl border border-slate-200 p-3.5">
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Required Final Marks (/{c.final_weight})
                      </p>
                      {topGrades.length === 0 ? (
                        <p className="text-xs text-slate-400">No grade scale configured</p>
                      ) : (
                        <div className="grid grid-cols-2 gap-1.5 text-xs">
                          {topGrades.map((g) => {
                            const targetTotal = (g.min_mark / 100) * totalMax;
                            const needed = Math.round((targetTotal - (c.earned_ca + c.pending_ca_weight)) * 10) / 10;
                            const unreachable = needed > c.final_weight;
                            const secured = needed <= 0;
                            return (
                              <div
                                key={g.letter}
                                className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5"
                              >
                                <span className="font-semibold text-slate-800">{g.letter}</span>
                                <span
                                  className={`font-bold ${
                                    secured
                                      ? "text-emerald-600"
                                      : unreachable
                                      ? "text-rose-600"
                                      : "text-blue-700"
                                  }`}
                                >
                                  {secured ? "Done" : unreachable ? `>${c.final_weight}` : needed}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {settings && (
        <CourseDetailDrawer
          course={editing}
          settings={settings}
          onClose={() => setEditing(null)}
          onChanged={load}
        />
      )}
    </AppShell>
  );
}
