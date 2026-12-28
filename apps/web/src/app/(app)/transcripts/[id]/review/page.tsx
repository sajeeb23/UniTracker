"use client";

import React, { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { api } from "@/lib/api";

interface RecordRow {
  id: string;
  semester_label: string;
  course_code: string;
  course_title: string;
  credit_hours: number | null;
  raw_status_marker: string | null;
  attempt_tag: string;
  letter_grade: string | null;
  grade_point: number | null;
  flags_json: string[];
  is_manual_override: boolean;
  is_duplicate_suppressed: boolean;
}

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
  records: RecordRow[];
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

  if (!snap) return <div className="py-12 text-center text-sm text-slate-400">Loading snapshot review...</div>;
  const diff = snap.diff_summary_json || {};

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Review &amp; Commit Snapshot</h1>
          <p className="text-xs text-slate-400">
            {snap.original_filename} · Computed CGPA: {snap.computed_cgpa ?? "—"} ({snap.computed_credits ?? "—"} CH)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={overwriteOverrides}
              onChange={(e) => setOverwriteOverrides(e.target.checked)}
            />
            Overwrite existing manual overrides
          </label>
          <button onClick={() => commit.mutate()} disabled={commit.isPending} className="btn-primary">
            <CheckCircle2 className="h-4 w-4" /> Commit Snapshot
          </button>
        </div>
      </div>

      {snap.is_draft && (
        <div className="flex items-center gap-2 rounded-xl border border-sky-500/40 bg-sky-950/30 px-4 py-3 text-xs text-sky-200">
          <AlertTriangle className="h-4 w-4" />
          <span>
            <strong>Draft / Unverified Transcript:</strong> {snap.draft_disclaimer_text}
          </span>
        </div>
      )}

      {/* Delta Diff Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="card p-3 text-center">
          <p className="text-[10px] uppercase text-slate-400">New Courses</p>
          <p className="text-lg font-bold text-emerald-300">+{diff.new_courses_count ?? 0}</p>
        </div>
        <div className="card p-3 text-center">
          <p className="text-[10px] uppercase text-slate-400">Changed Grades</p>
          <p className="text-lg font-bold text-amber-300">{diff.changed_grades_count ?? 0}</p>
        </div>
        <div className="card p-3 text-center">
          <p className="text-[10px] uppercase text-slate-400">Supples Cleared</p>
          <p className="text-lg font-bold text-sky-300">{diff.cleared_supples_count ?? 0}</p>
        </div>
        <div className="card p-3 text-center">
          <p className="text-[10px] uppercase text-slate-400">Overrides Kept</p>
          <p className="text-lg font-bold text-indigo-300">{diff.preserved_manual_overrides_count ?? 0}</p>
        </div>
        <div className="card p-3 text-center">
          <p className="text-[10px] uppercase text-slate-400">CGPA Delta</p>
          <p className="text-lg font-bold text-white">
            {diff.cgpa_delta != null ? `${diff.cgpa_delta >= 0 ? "+" : ""}${diff.cgpa_delta.toFixed(2)}` : "—"}
          </p>
        </div>
      </div>

      {/* Extracted Rows Table */}
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-xs">
          <thead className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Sem</th>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">CH</th>
              <th className="px-4 py-3">Marker / Tag</th>
              <th className="px-4 py-3">Grade</th>
              <th className="px-4 py-3">Flags</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {snap.records.map((r) => (
              <tr key={r.id} className={r.is_duplicate_suppressed ? "opacity-45 line-through" : ""}>
                <td className="px-4 py-2.5 text-slate-300">{r.semester_label}</td>
                <td className="px-4 py-2.5 font-semibold text-white">{r.course_code}</td>
                <td className="px-4 py-2.5 text-slate-200">{r.course_title}</td>
                <td className="px-4 py-2.5 text-slate-300">{r.credit_hours ?? "MISSING"}</td>
                <td className="px-4 py-2.5">
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-200">
                    {r.raw_status_marker || r.attempt_tag}
                  </span>
                </td>
                <td className="px-4 py-2.5 font-bold text-indigo-300">
                  {r.letter_grade ?? "—"} ({r.grade_point ?? "—"})
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    {r.flags_json.map((flag) => (
                      <span
                        key={flag}
                        className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300"
                      >
                        {flag}
                      </span>
                    ))}
                    {r.is_manual_override && (
                      <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] text-indigo-300">
                        override
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
