"use client";

import React, { Suspense, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, RefreshCw } from "lucide-react";
import type { DashboardPayload } from "@unitracker/shared";
import { api } from "@/lib/api";
import { TodayClasses } from "@/components/dashboard/TodayClasses";
import { TaskQueue } from "@/components/dashboard/TaskQueue";

function DashboardContent() {
  const qc = useQueryClient();
  const searchParams = useSearchParams();

  // Handle actionable notification deep-links from Service Worker (?notif_id=...&action=...)
  useEffect(() => {
    const notifId = searchParams.get("notif_id");
    const action = searchParams.get("action");
    if (notifId && action) {
      api
        .post(`/notifications/${notifId}/action`, { action })
        .then(() => qc.invalidateQueries({ queryKey: ["dashboard"] }))
        .catch(() => {});
    }
  }, [searchParams, qc]);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.get<DashboardPayload>("/dashboard"),
    refetchInterval: 60_000,
  });

  if (isLoading || !data) {
    return <div className="py-12 text-center text-sm text-slate-500">Syncing live academic status...</div>;
  }

  const cgpa = data.cgpa_summary;
  const notices = data.action_queue.unverified_notices.length;
  const courses = [...data.command_grid, ...data.recovery_queue.filter((c) => !c.is_cleared)];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Today</h1>
          <p className="text-xs text-slate-500">
            Timezone: {data.timezone} · {data.at_risk_count} course(s) at risk
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {cgpa && (
            <Link
              href="/analytics/varsity"
              className="inline-flex items-center gap-2 rounded-xl border border-blue-100 bg-white px-3 py-2 text-xs font-semibold"
            >
              <span>CGPA: {cgpa.effective_cgpa?.toFixed(2) ?? "—"}</span>
              {cgpa.is_manual_override && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-700">
                  Manual Override
                </span>
              )}
              {cgpa.is_draft && (
                <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] text-blue-700">Draft</span>
              )}
            </Link>
          )}
          <button onClick={() => refetch()} className="btn-secondary">
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /> Sync
          </button>
          <Link href="/notices" className="btn-primary">
            <Plus className="h-4 w-4" /> Paste Notice
          </Link>
        </div>
      </div>

      {notices > 0 && (
        <Link
          href="/notices"
          className="flex items-center justify-between rounded-xl border border-blue-200 bg-white px-4 py-3 text-sm text-slate-700"
        >
          <span>{notices} notice(s) need confirmation</span>
          <span className="text-xs font-semibold text-blue-600">Review →</span>
        </Link>
      )}

      {/* Older unlogged classes; today's are answered on their own cards */}
      {data.pending_attendance_count > 0 && (
        <Link href="/routine" className="block text-xs font-semibold text-amber-700 hover:underline">
          {data.pending_attendance_count} class(es) waiting for attendance →
        </Link>
      )}

      <TodayClasses data={data} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <TaskQueue tasks={data.tasks ?? []} courses={courses} />
        <section className="card p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
              Attendance &amp; Safe Skips (10 Marks)
            </h2>
            <Link href="/courses" className="text-xs font-semibold text-blue-600 hover:underline">
              Open Courses →
            </Link>
          </div>
          {data.command_grid.length === 0 ? (
            <p className="text-sm text-slate-500">No active courses yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {data.command_grid.map((c) => {
                const attMarks = (c.attendance.attendance_pct / 100) * 10;
                const low = c.attendance.attendance_pct < 75 || c.attendance.safe_skips_remaining <= 1;
                return (
                  <li
                    key={c.course_id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-blue-100 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/courses/${c.course_id}`}
                        className="block truncate font-semibold text-slate-900 hover:underline"
                      >
                        {c.title}
                      </Link>
                      <span className="text-[11px] font-medium text-blue-600">
                        {c.code} · {c.attendance.attended}/{c.attendance.held_classes} classes
                      </span>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={`font-bold ${low ? "text-rose-600" : "text-emerald-700"}`}>
                        {attMarks.toFixed(1)}/10 ({c.attendance.attendance_pct.toFixed(0)}%)
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {c.attendance.safe_skips_remaining} skips left
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-slate-500">Loading command center...</div>}>
      <DashboardContent />
    </Suspense>
  );
}
