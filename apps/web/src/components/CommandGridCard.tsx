"use client";

import React from "react";
import Link from "next/link";
import clsx from "clsx";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Minus, Plus } from "lucide-react";
import type { CourseMetrics } from "@unitracker/shared";
import { api } from "@/lib/api";

export interface CourseAssessmentItem {
  id: string;
  course_id: string;
  category: string;
  title: string;
  raw_score: number | null;
  predicted_score?: number | null;
  max_score: number;
  weight: number;
  status: string;
  due_at: string | null;
}

export function CommandGridCard({
  course,
  assessments = [],
}: {
  course: CourseMetrics;
  assessments?: CourseAssessmentItem[];
}) {
  const qc = useQueryClient();
  const adjustAtt = useMutation({
    mutationFn: (payload: { delta_attended?: number; delta_missed?: number }) =>
      api.post(`/courses/${course.course_id}/attendance-adjust`, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["courses"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["course", course.course_id] });
    },
  });

  const attendanceMarks = (course.attendance.attendance_pct / 100) * 10;

  const finalMarks =
    attendanceMarks +
    assessments.reduce((sum, a) => {
      if (a.raw_score == null || a.max_score <= 0) return sum;
      return sum + (a.raw_score / a.max_score) * a.weight;
    }, 0);

  const approxMarks =
    attendanceMarks +
    assessments.reduce((sum, a) => {
      if (a.max_score <= 0) return sum;
      if (a.raw_score != null) return sum + (a.raw_score / a.max_score) * a.weight;
      if (a.predicted_score != null) return sum + (a.predicted_score / a.max_score) * a.weight;
      return sum;
    }, 0);

  const hasAnyMarks = assessments.some((a) => a.raw_score != null || a.predicted_score != null);
  const finalPct = Math.min(100, Math.round((finalMarks / Math.max(course.ca_weight, 1)) * 100));
  const approxPct = Math.min(100, Math.round((approxMarks / Math.max(course.ca_weight, 1)) * 100));
  const lightClass =
    course.traffic_light === "danger"
      ? "bg-rose-100 text-rose-700 ring-rose-200"
      : course.traffic_light === "watch"
      ? "bg-amber-100 text-amber-700 ring-amber-200"
      : "bg-emerald-100 text-emerald-700 ring-emerald-200";

  const dotClass =
    course.traffic_light === "danger"
      ? "bg-rose-400"
      : course.traffic_light === "watch"
      ? "bg-amber-400"
      : "bg-emerald-400";

  const paceDiff = approxMarks - course.target_ca_score;
  const paceSummary = !hasAnyMarks
    ? "No assessments with predicted or final marks yet — add one to track your marks."
    : paceDiff >= 0
    ? `On track: ${approxMarks.toFixed(1)}/60 (+${paceDiff.toFixed(1)} above your ${course.target_ca_score.toFixed(0)} target).`
    : `${approxMarks.toFixed(1)}/60 counted so far (${Math.abs(paceDiff).toFixed(1)} away from your ${course.target_ca_score.toFixed(0)} target).`;

  return (
    <Link
      href={`/courses/${course.course_id}`}
      className="card group flex flex-col justify-between p-5 transition hover:border-blue-200 hover:bg-blue-50/40"
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
              {course.code} · {course.type} · {course.credit_hours} CH
            </p>
            <h3 className="mt-1 line-clamp-1 text-base font-semibold text-slate-900 group-hover:text-blue-800">
              {course.title}
            </h3>
          </div>
          <span
            className={clsx(
              "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1",
              lightClass
            )}
          >
            <span className={clsx("h-1.5 w-1.5 rounded-full", dotClass)} />
            {course.traffic_light.toUpperCase()}
          </span>
        </div>

        {/* Final vs Approximate Progress */}
        <div className="mt-4">
          <div className="flex items-baseline justify-between text-xs">
            <span className="text-slate-500">Final vs. Approx. (out of {course.ca_weight.toFixed(0)})</span>
            <span className="font-bold text-slate-900">
              {finalMarks.toFixed(1)} final ·{" "}
              <span className="text-blue-700">~{approxMarks.toFixed(1)} approx</span>
            </span>
          </div>
          <div className="relative mt-1.5 h-2.5 overflow-hidden rounded-full bg-blue-50">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-blue-200"
              style={{ width: `${approxPct}%` }}
            />
            <div
              className={clsx(
                "absolute inset-y-0 left-0 rounded-full transition-all",
                course.traffic_light === "danger"
                  ? "bg-rose-500"
                  : course.traffic_light === "watch"
                  ? "bg-amber-400"
                  : "bg-emerald-500"
              )}
              style={{ width: `${finalPct}%` }}
            />
          </div>
        </div>

        {/* Final Marks, Approx Marks & Auto Attendance */}
        <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Final Marks</p>
            <p className="mt-0.5 text-sm font-bold text-slate-900">
              {finalMarks.toFixed(1)}/{course.ca_weight.toFixed(0)}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Approx. Marks</p>
            <p className="mt-0.5 text-sm font-bold text-blue-700">
              ~{approxMarks.toFixed(1)}/{course.ca_weight.toFixed(0)}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Attendance (10)</p>
            <p
              className={clsx(
                "mt-0.5 text-sm font-bold",
                course.attendance.attendance_pct < 75 ? "text-rose-600" : "text-emerald-700"
              )}
            >
              {attendanceMarks.toFixed(1)}/10 ({course.attendance.attendance_pct.toFixed(0)}%)
            </p>
          </div>
        </div>

        {/* Assessments (CT, Assignment, Quiz) */}
        <div className="mt-3">
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            CT, Assignment &amp; Quiz
          </p>
          {assessments.length === 0 ? (
            <p className="text-xs text-slate-400">No assessments logged yet.</p>
          ) : (
            <ul className="space-y-1">
              {assessments.slice(0, 4).map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-white px-2.5 py-1.5 text-xs"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="shrink-0 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-blue-700">
                      {a.category}
                    </span>
                    <span className="truncate text-slate-700">{a.title}</span>
                  </span>
                  <span className="ml-2 shrink-0 font-semibold text-slate-800">
                    {a.raw_score != null ? (
                      `${a.raw_score}/${a.max_score} final`
                    ) : a.predicted_score != null ? (
                      <span className="text-blue-700">~{a.predicted_score}/{a.max_score} pred</span>
                    ) : (
                      <span className="text-slate-400">{a.weight}m wt</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Auto-counted Attendance with Live +/- Controls & Brief Expected Summary */}
      <div className="mt-3 border-t border-slate-100 pt-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            Attendance:{" "}
            <strong className="text-slate-800">
              {course.attendance.attended}/{course.attendance.held_classes}
            </strong>{" "}
            · Skips left:{" "}
            <strong
              className={clsx(
                course.attendance.safe_skips_remaining <= 0 ? "text-rose-600" : "text-slate-800"
              )}
            >
              {course.attendance.safe_skips_remaining}
            </strong>
          </span>

          <div
            className="flex items-center gap-2"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <div className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-1.5 py-0.5">
              <span className="text-[10px] font-semibold text-emerald-800">Att</span>
              <button
                type="button"
                aria-label="Decrease attended classes"
                disabled={course.attendance.attended <= 0 || adjustAtt.isPending}
                onClick={() => adjustAtt.mutate({ delta_attended: -1 })}
                className="rounded p-0.5 text-emerald-800 hover:bg-emerald-100 disabled:opacity-30"
              >
                <Minus className="h-3 w-3" />
              </button>
              <button
                type="button"
                aria-label="Increase attended classes"
                disabled={adjustAtt.isPending}
                onClick={() => adjustAtt.mutate({ delta_attended: 1 })}
                className="rounded p-0.5 text-emerald-800 hover:bg-emerald-100 disabled:opacity-30"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>

            <div className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-1.5 py-0.5">
              <span className="text-[10px] font-semibold text-rose-800">Miss</span>
              <button
                type="button"
                aria-label="Decrease missed classes"
                disabled={course.attendance.missed <= 0 || adjustAtt.isPending}
                onClick={() => adjustAtt.mutate({ delta_missed: -1 })}
                className="rounded p-0.5 text-rose-800 hover:bg-rose-100 disabled:opacity-30"
              >
                <Minus className="h-3 w-3" />
              </button>
              <button
                type="button"
                aria-label="Increase missed classes"
                disabled={adjustAtt.isPending}
                onClick={() => adjustAtt.mutate({ delta_missed: 1 })}
                className="rounded p-0.5 text-rose-800 hover:bg-rose-100 disabled:opacity-30"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
        <p
          className={clsx(
            "mt-1.5 text-[11px] font-medium",
            hasAnyMarks && paceDiff < 0 ? "text-amber-700" : "text-slate-600"
          )}
        >
          {paceSummary}
        </p>
      </div>
    </Link>
  );
}
