"use client";

import React, { Suspense, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Clock, FileWarning, Plus, RefreshCw } from "lucide-react";
import type { DashboardPayload } from "@unitracker/shared";
import { api } from "@/lib/api";
import { HeroLiveClassCard } from "@/components/HeroLiveClassCard";
import { CommandGridCard } from "@/components/CommandGridCard";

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

  const submitMutation = useMutation({
    mutationFn: (id: string) => api.post(`/assessments/${id}/submit`, { verified: true }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["dashboard"] }),
  });

  if (isLoading || !data) {
    return <div className="py-12 text-center text-sm text-slate-400">Syncing live academic status...</div>;
  }

  const cgpa = data.cgpa_summary;
  const actionCount =
    data.action_queue.overdue.length +
    data.action_queue.due_48h.length +
    data.action_queue.unverified_notices.length;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Command Center</h1>
          <p className="text-xs text-slate-400">
            Timezone: {data.timezone} · {data.at_risk_count} At Risk · {actionCount} active queue item(s)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {cgpa && (
            <Link
              href="/transcripts"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold"
            >
              <span>CGPA: {cgpa.effective_cgpa?.toFixed(2) ?? "—"}</span>
              {cgpa.is_manual_override && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                  Manual Override
                </span>
              )}
              {cgpa.is_draft && (
                <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-300">Draft</span>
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

      {/* Pending Attendance Gate Banner */}
      {data.pending_attendance_count > 0 && (
        <Link
          href="/routine"
          className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-sm text-amber-200 transition hover:bg-amber-950/60"
        >
          <span className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4" />
            {data.pending_attendance_count} ended class slot(s) waiting for Attended / Missed confirmation
          </span>
          <span className="text-xs font-semibold underline">Log Now →</span>
        </Link>
      )}

      {/* Hero Live / Next Class Card */}
      <HeroLiveClassCard hero={data.hero_class} />

      {/* Action Queue: Overdue, 48h, Unverified Notices */}
      <section className="card p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">
            Action Queue (Overdue · 48h · Unverified)
          </h2>
          <span className="text-xs text-slate-400">Completed items auto-collapse</span>
        </div>

        {actionCount === 0 ? (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
            <CheckCircle2 className="h-4 w-4" /> Zero overdue or urgent deadlines right now. Stay sharp.
          </div>
        ) : (
          <div className="space-y-2.5">
            {data.action_queue.overdue.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3"
              >
                <div>
                  <span className="mr-2 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                    OVERDUE
                  </span>
                  <span className="text-sm font-semibold text-white">
                    {item.course_code}: {item.title}
                  </span>
                  <p className="mt-0.5 text-xs text-rose-200/80">
                    Due {new Date(item.due_at).toLocaleString()} · Weight {item.weight}
                  </p>
                </div>
                <button
                  onClick={() => submitMutation.mutate(item.id)}
                  className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-400"
                >
                  Mark Submitted
                </button>
              </div>
            ))}

            {data.action_queue.due_48h.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-950/20 px-4 py-3"
              >
                <div>
                  <span className="mr-2 inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                    <Clock className="h-3 w-3" /> DUE &lt;48H
                  </span>
                  <span className="text-sm font-semibold text-white">
                    {item.course_code}: {item.title}
                  </span>
                  <p className="mt-0.5 text-xs text-slate-300">
                    Due {new Date(item.due_at).toLocaleString()} ·{" "}
                    {item.draft_url || item.draft_checked_at ? "Draft checked ✓" : "⚠ No draft link"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Link href={`/courses/${item.course_id}`} className="btn-secondary py-1.5 text-xs">
                    Open
                  </Link>
                  <button
                    onClick={() => submitMutation.mutate(item.id)}
                    className="btn-primary py-1.5 text-xs"
                  >
                    Submitted
                  </button>
                </div>
              </div>
            ))}

            {data.action_queue.unverified_notices.map((n) => (
              <Link
                key={n.id}
                href="/notices"
                className="flex items-center justify-between gap-3 rounded-xl border border-sky-500/30 bg-sky-950/20 px-4 py-3 transition hover:bg-sky-950/35"
              >
                <div className="min-w-0">
                  <span className="mr-2 inline-flex items-center gap-1 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                    <FileWarning className="h-3 w-3" /> UNVERIFIED NOTICE
                  </span>
                  <p className="mt-1 truncate text-sm text-slate-100">{n.raw_text}</p>
                </div>
                <span className="shrink-0 text-xs font-semibold text-sky-300">Review →</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* 40/60 Command Grid */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">
            40/60 Command Grid ({data.command_grid.length})
          </h2>
          <Link href="/courses" className="text-xs font-semibold text-indigo-400 hover:underline">
            Manage Semesters &amp; Courses →
          </Link>
        </div>

        {data.command_grid.length === 0 ? (
          <div className="card p-8 text-center">
            <p className="text-sm text-slate-300">No active courses yet.</p>
            <Link href="/courses" className="btn-primary mt-4">
              Create Semester &amp; Add Courses
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.command_grid.map((course) => (
              <CommandGridCard key={course.course_id} course={course} />
            ))}
          </div>
        )}
      </section>

      {/* Recovery Lane Preview */}
      {data.recovery_queue.length > 0 && (
        <section className="card border-amber-500/30 p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-amber-300">
                Recovery Lane · Supple / Lab Retake Queue ({data.recovery_queue.length})
              </h2>
              <p className="text-xs text-slate-400">
                Tracked separately so retakes never distort your active semester 4.00 pacing.
              </p>
            </div>
            <Link href="/courses" className="text-xs font-semibold text-amber-300 hover:underline">
              Open Queue →
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-slate-400">Loading command center...</div>}>
      <DashboardContent />
    </Suspense>
  );
}
