"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import clsx from "clsx";
import type { DashboardPayload } from "@unitracker/shared";
import { api } from "@/lib/api";

interface AssessmentItem {
  id: string;
  course_id: string;
  category: string;
  title: string;
  raw_score: number | null;
  max_score: number;
  weight: number;
  status: string;
  due_at: string | null;
}

export default function CurrentSemesterAnalyticsPage() {
  const { data: dashboard, isLoading } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.get<DashboardPayload>("/dashboard"),
  });

  const { data: assessments = [] } = useQuery({
    queryKey: ["assessments"],
    queryFn: () => api.get<AssessmentItem[]>("/assessments"),
  });

  if (isLoading || !dashboard) {
    return <div className="py-12 text-center text-sm text-slate-500">Loading current semester analytics...</div>;
  }

  const courses = dashboard.command_grid;
  const totalCredits = courses.reduce((s, c) => s + c.credit_hours, 0);
  const avgEarnedCa =
    courses.length > 0 ? courses.reduce((s, c) => s + c.earned_ca, 0) / courses.length : 0;
  const avgProjectedCa =
    courses.length > 0 ? courses.reduce((s, c) => s + c.projected_ca_pace, 0) / courses.length : 0;
  const avgAttendance =
    courses.length > 0
      ? courses.reduce((s, c) => s + c.attendance.attendance_pct, 0) / courses.length
      : 100;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Current Semester Analytics</h1>
          <p className="text-xs text-slate-500">
            Active 40/60 continuous assessment, attendance, CTs, quizzes, and expected marks for your current courses only.
          </p>
        </div>
        <Link href="/courses" className="btn-secondary text-xs">
          Manage Courses →
        </Link>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Courses &amp; Credits</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{courses.length}</p>
          <p className="text-xs text-slate-500">{totalCredits} total credits</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Avg CA Earned</p>
          <p className="mt-1 text-2xl font-extrabold text-blue-700">{avgEarnedCa.toFixed(1)}</p>
          <p className="text-xs text-slate-500">out of 60</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Expected CA Pace</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700">{avgProjectedCa.toFixed(1)}</p>
          <p className="text-xs text-slate-500">projected / 60</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Avg Attendance</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{avgAttendance.toFixed(0)}%</p>
          <p className="text-xs text-slate-500">
            {dashboard.at_risk_count > 0 ? `${dashboard.at_risk_count} course at risk` : "All courses on track"}
          </p>
        </div>
      </div>

      {/* Visual Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 40/60 CA & Expected Pace Graph */}
        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
              CA Earned vs. Expected Pace (Out of 60)
            </h2>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" /> Earned
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-200" /> Expected
              </span>
            </div>
          </div>
          <div className="space-y-3">
            {courses.map((c) => {
              const earnedPct = Math.min(100, (c.earned_ca / Math.max(c.ca_weight, 1)) * 100);
              const projPct = Math.min(100, (c.projected_ca_pace / Math.max(c.ca_weight, 1)) * 100);
              return (
                <div key={c.course_id}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold text-slate-900">
                      {c.title} <span className="text-[11px] font-medium text-blue-600">{c.code}</span>
                    </span>
                    <span className="shrink-0 text-slate-600">
                      <strong>{c.earned_ca.toFixed(1)}</strong> earned ·{" "}
                      <span className="text-blue-700">{c.projected_ca_pace.toFixed(1)}</span> exp / {c.ca_weight}
                    </span>
                  </div>
                  <div className="relative h-3 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="absolute inset-y-0 left-0 rounded-full bg-blue-200"
                      style={{ width: `${projPct}%` }}
                    />
                    <div
                      className={clsx(
                        "absolute inset-y-0 left-0 rounded-full",
                        c.is_at_risk ? "bg-amber-500" : "bg-blue-600"
                      )}
                      style={{ width: `${earnedPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Attendance Graph */}
        <section className="card p-5">
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wider text-slate-700">
            Course Attendance &amp; Safe Skips
          </h2>
          <div className="space-y-3">
            {courses.map((c) => (
              <div key={c.course_id}>
                <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-semibold text-slate-900">
                    {c.title}{" "}
                    <span className="text-[11px] font-medium text-blue-600">{c.code}</span>{" "}
                    <span className="font-normal text-slate-500">
                      ({c.attendance.attended}/{c.attendance.held_classes} held)
                    </span>
                  </span>
                  <span
                    className={clsx(
                      "font-semibold",
                      c.attendance.attendance_pct < 75 ? "text-rose-600" : "text-emerald-700"
                    )}
                  >
                    {c.attendance.attendance_pct.toFixed(0)}% · {c.attendance.safe_skips_remaining} skips left
                  </span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={clsx(
                      "h-full rounded-full",
                      c.attendance.attendance_pct < 75 ? "bg-rose-500" : "bg-emerald-500"
                    )}
                    style={{ width: `${Math.min(100, c.attendance.attendance_pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Course-by-Course Breakdown: Attendance, CTs, Quizzes, Expected Marks */}
      <div className="space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
          Course Breakdown (CT, Quiz, Attendance &amp; Final Exam Floor)
        </h2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {courses.map((c) => {
            const courseAssessments = assessments.filter((a) => a.course_id === c.course_id);
            return (
              <div key={c.course_id} className="card p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
                      {c.code} · {c.credit_hours} cr · {c.type.toUpperCase()}
                    </p>
                    <Link
                      href={`/courses/${c.course_id}`}
                      className="mt-0.5 block text-base font-bold text-slate-900 hover:underline"
                    >
                      {c.title}
                    </Link>
                  </div>
                  <span
                    className={clsx(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                      c.is_at_risk ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700"
                    )}
                  >
                    {c.is_at_risk ? <AlertTriangle className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                    {c.is_at_risk ? "At Risk" : "On Track"}
                  </span>
                </div>

                {/* Metrics Row */}
                <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                  <div>
                    <p className="text-[10px] uppercase text-slate-500">Earned / 60</p>
                    <p className="font-bold text-slate-900">
                      {c.earned_ca.toFixed(1)} <span className="font-normal text-slate-500">/ {c.ca_weight}</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-slate-500">Expected Pace</p>
                    <p className="font-bold text-blue-700">
                      {c.projected_ca_pace.toFixed(1)} <span className="font-normal text-slate-500">/ {c.ca_weight}</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-slate-500">Need for A+ / A</p>
                    <p className="font-bold text-slate-900">
                      {c.final_floor_a_plus.projected_needed.toFixed(0)} / {c.final_floor_a.projected_needed.toFixed(0)}
                      <span className="font-normal text-slate-500"> (40)</span>
                    </p>
                  </div>
                </div>

                {/* CTs / Quizzes / Assignments */}
                <div className="mt-3">
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    CTs, Quizzes &amp; Tasks
                  </p>
                  {courseAssessments.length === 0 ? (
                    <p className="text-xs text-slate-400">No CTs or quizzes logged yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {courseAssessments.map((a) => (
                        <li
                          key={a.id}
                          className="flex items-center justify-between rounded-lg border border-slate-100 px-2.5 py-1.5 text-xs"
                        >
                          <span className="flex items-center gap-2 text-slate-800">
                            <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-blue-700">
                              {a.category}
                            </span>
                            <span>{a.title}</span>
                          </span>
                          <span className="shrink-0 font-semibold text-slate-700">
                            {a.raw_score != null ? (
                              `${a.raw_score}/${a.max_score}`
                            ) : (
                              <span className="inline-flex items-center gap-1 text-amber-700">
                                <Clock className="h-3 w-3" /> {a.weight}% wt
                              </span>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
