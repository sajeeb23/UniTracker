"use client";

import React from "react";
import Link from "next/link";
import clsx from "clsx";
import type { CourseMetrics } from "@unitracker/shared";

export function CommandGridCard({ course }: { course: CourseMetrics }) {
  const pct = Math.min(100, Math.round((course.earned_ca / Math.max(course.ca_weight, 1)) * 100));
  const lightClass =
    course.traffic_light === "danger"
      ? "bg-rose-500/20 text-rose-300 ring-rose-500/40"
      : course.traffic_light === "watch"
      ? "bg-amber-500/20 text-amber-300 ring-amber-500/40"
      : "bg-emerald-500/20 text-emerald-300 ring-emerald-500/40";

  const dotClass =
    course.traffic_light === "danger"
      ? "bg-rose-400"
      : course.traffic_light === "watch"
      ? "bg-amber-400"
      : "bg-emerald-400";

  const aPlus = course.final_floor_a_plus;
  const gradeA = course.final_floor_a;

  return (
    <Link
      href={`/courses/${course.course_id}`}
      className="card group block p-5 transition hover:border-indigo-500/50 hover:bg-slate-900"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-400">
            {course.code} · {course.type} · {course.credit_hours} CH
          </p>
          <h3 className="mt-1 line-clamp-1 text-base font-semibold text-white group-hover:text-indigo-200">
            {course.title}
          </h3>
        </div>
        <span className={clsx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1", lightClass)}>
          <span className={clsx("h-1.5 w-1.5 rounded-full", dotClass)} />
          {course.traffic_light.toUpperCase()}
        </span>
      </div>

      {/* Earned / 60 Progress */}
      <div className="mt-4">
        <div className="flex items-baseline justify-between text-xs">
          <span className="text-slate-400">Continuous Earned</span>
          <span className="font-bold text-white">
            {course.earned_ca.toFixed(1)} / {course.ca_weight.toFixed(0)}
          </span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-800">
          <div
            className={clsx(
              "h-full rounded-full transition-all",
              course.traffic_light === "danger"
                ? "bg-rose-500"
                : course.traffic_light === "watch"
                ? "bg-amber-400"
                : "bg-emerald-400"
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Buffer & Final Exam Floors */}
      <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-950/60 p-3 text-center">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-slate-400">vs {course.target_ca_score.toFixed(0)} Target</p>
          <p
            className={clsx(
              "mt-0.5 text-sm font-bold",
              course.buffer_vs_target >= 0 ? "text-emerald-300" : "text-amber-300"
            )}
          >
            {course.buffer_vs_target >= 0 ? "+" : ""}
            {course.buffer_vs_target.toFixed(1)}
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-slate-400">A+ Floor /40</p>
          <p
            className={clsx(
              "mt-0.5 text-sm font-bold",
              aPlus.projected_status === "unreachable"
                ? "text-rose-400"
                : aPlus.locked_status === "secured"
                ? "text-emerald-300"
                : "text-white"
            )}
          >
            {aPlus.locked_status === "secured"
              ? "Secured"
              : aPlus.projected_status === "unreachable"
              ? `>${course.final_weight}`
              : `${aPlus.projected_needed.toFixed(1)}`}
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-slate-400">A Floor /40</p>
          <p
            className={clsx(
              "mt-0.5 text-sm font-bold",
              gradeA.projected_status === "unreachable" ? "text-rose-400" : "text-slate-100"
            )}
          >
            {gradeA.locked_status === "secured"
              ? "Secured"
              : gradeA.projected_status === "unreachable"
              ? `>${course.final_weight}`
              : `${gradeA.projected_needed.toFixed(1)}`}
          </p>
        </div>
      </div>

      {/* Footer Guardrails */}
      <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
        <span>
          Safe skips left:{" "}
          <strong
            className={clsx(
              course.attendance.safe_skips_remaining <= 0 ? "text-rose-400" : "text-slate-200"
            )}
          >
            {course.attendance.safe_skips_remaining}
          </strong>
        </span>
        <span>Attendance: {course.attendance.attendance_pct}%</span>
      </div>

      {course.risk_reasons.length > 0 && (
        <p className="mt-2 truncate text-[11px] font-medium text-amber-300/90">
          {course.risk_reasons[0]}
        </p>
      )}
    </Link>
  );
}
