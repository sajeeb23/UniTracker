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
import { Performance } from "@/components/dashboard/Performance";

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
        <Performance courses={courses} />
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
