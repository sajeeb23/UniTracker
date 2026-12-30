"use client";

import React, { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { api } from "@/lib/api";
import { ResultRows, type ResultRow } from "@/components/ResultRows";

interface SnapshotDetail {
  id: string;
  original_filename: string | null;
  status: string;
  is_draft: boolean;
  draft_disclaimer_text: string | null;
  computed_cgpa: number | null;
  computed_credits: number | null;
  diff_summary_json: {
    new_courses_count?: number;
    changed_grades_count?: number;
    cleared_supples_count?: number;
    preserved_manual_overrides_count?: number;
    cgpa_delta?: number | null;
  };
  parser_warnings_json?: { code: string; message: string }[];
  records: ResultRow[];
}

export default function TranscriptReviewPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const [overwriteOverrides, setOverwriteOverrides] = useState(false);

  const { data: snap } = useQuery({
    queryKey: ["snapshot", id],
    queryFn: () => api.get<SnapshotDetail>(`/transcripts/snapshots/${id}`),
  });

  const commit = useMutation({
    mutationFn: () =>
      api.post(`/transcripts/snapshots/${id}/commit`, {
        overwrite_manual_overrides: overwriteOverrides,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["transcript-snapshots"] });
      qc.invalidateQueries({ queryKey: ["cgpa-summary"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      router.push("/transcripts");
    },
  });

  if (!snap) return <div className="py-12 text-center text-sm text-slate-500">Loading results...</div>;
  const diff = snap.diff_summary_json || {};

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Check your results</h1>
          <p className="text-xs text-slate-500">
            {snap.original_filename} · Computed CGPA: {snap.computed_cgpa ?? "—"} ({snap.computed_credits ?? "—"} CH)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={overwriteOverrides}
              onChange={(e) => setOverwriteOverrides(e.target.checked)}
            />
            Replace my earlier corrections
          </label>
          <button onClick={() => commit.mutate()} disabled={commit.isPending} className="btn-primary">
            <CheckCircle2 className="h-4 w-4" /> Save results
          </button>
        </div>
      </div>

      {snap.parser_warnings_json
        ?.filter((w) => w.code === "totals_mismatch")
        .map((w) => (
          <p key={w.code} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
            <strong>Check the rows.</strong> {w.message} (at the time of upload).
          </p>
        ))}

      {commit.isError && <p className="text-xs text-rose-600">{commit.error.message}</p>}

      {snap.is_draft && (
        <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800">
          <AlertTriangle className="h-4 w-4" />
          <span>
            <strong>Draft / Unverified Transcript:</strong> {snap.draft_disclaimer_text}
          </span>
        </div>
      )}

      {/* Delta Diff Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="card p-3 text-center">
          <p className="text-[10px] uppercase text-slate-500">New Courses</p>
          <p className="text-lg font-bold text-emerald-700">+{diff.new_courses_count ?? 0}</p>
        </div>
        <div className="card p-3 text-center">
          <p className="text-[10px] uppercase text-slate-500">Changed Grades</p>
          <p className="text-lg font-bold text-amber-700">{diff.changed_grades_count ?? 0}</p>
        </div>
        <div className="card p-3 text-center">
          <p className="text-[10px] uppercase text-slate-500">Supples Cleared</p>
          <p className="text-lg font-bold text-blue-700">{diff.cleared_supples_count ?? 0}</p>
        </div>
        <div className="card p-3 text-center">
          <p className="text-[10px] uppercase text-slate-500">Overrides Kept</p>
          <p className="text-lg font-bold text-blue-700">{diff.preserved_manual_overrides_count ?? 0}</p>
        </div>
        <div className="card p-3 text-center">
          <p className="text-[10px] uppercase text-slate-500">CGPA Delta</p>
          <p className="text-lg font-bold text-slate-900">
            {diff.cgpa_delta != null ? `${diff.cgpa_delta >= 0 ? "+" : ""}${diff.cgpa_delta.toFixed(2)}` : "—"}
          </p>
        </div>
      </div>

      <ResultRows snapshotId={id} records={snap.records} />
    </div>
  );
}
