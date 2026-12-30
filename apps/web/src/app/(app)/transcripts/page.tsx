"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, RotateCcw, Upload } from "lucide-react";
import type { CgpaSummary } from "@unitracker/shared";
import { api } from "@/lib/api";

interface SnapshotRow {
  id: string;
  original_filename: string | null;
  status: string;
  is_active: boolean;
  is_draft: boolean;
  computed_cgpa: number | null;
  manual_cgpa: number | null;
  is_manual_override: boolean;
  imported_at: string;
  page_count: number | null;
}

export default function TranscriptsPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [manualCgpa, setManualCgpa] = useState("");
  const [manualCredits, setManualCredits] = useState("");
  const [manualReason, setManualReason] = useState("");

  const { data: cgpa } = useQuery({
    queryKey: ["cgpa-summary"],
    queryFn: () => api.get<CgpaSummary>("/transcripts/cgpa/summary"),
  });

  const { data: snapshots = [] } = useQuery({
    queryKey: ["transcript-snapshots"],
    queryFn: () => api.get<SnapshotRow[]>("/transcripts/snapshots"),
  });

  const uploadPdf = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return api.post<{ id: string }>("/transcripts/upload", fd);
    },
    onSuccess: (res) => {
      setUploadError(null);
      qc.invalidateQueries({ queryKey: ["transcript-snapshots"] });
      router.push(`/transcripts/${res.id}/review`);
    },
    onError: (err) => setUploadError(err instanceof Error ? err.message : "Upload failed"),
  });

  const manualEntry = useMutation({
    mutationFn: () => api.post<{ id: string }>("/transcripts/snapshots/manual"),
    onSuccess: (res) => router.push(`/transcripts/${res.id}/review`),
    onError: (err) => setUploadError(err instanceof Error ? err.message : "Could not start manual entry"),
  });

  const saveOverride = useMutation({
    mutationFn: () =>
      api.put("/transcripts/cgpa/override", {
        manual_cgpa: Number(manualCgpa),
        manual_credits: manualCredits ? Number(manualCredits) : null,
        reason: manualReason,
      }),
    onSuccess: () => {
      setManualReason("");
      qc.invalidateQueries({ queryKey: ["cgpa-summary"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const resetOverride = useMutation({
    mutationFn: () => api.del("/transcripts/cgpa/override"),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cgpa-summary"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Result PDF Importer &amp; Dual-Mode CGPA</h1>
        <p className="text-xs text-slate-500">
          Uploads never silently overwrite history. Raw PDFs are stored privately under your tenant prefix.
        </p>
      </div>

      {/* Dual-Mode CGPA Card */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card p-6">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Effective CGPA</p>
              <p className="mt-1 text-4xl font-extrabold text-slate-900">
                {cgpa?.effective_cgpa != null ? cgpa.effective_cgpa.toFixed(2) : "—"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Credits: {cgpa?.effective_credits ?? "—"} · PDF Calc:{" "}
                {cgpa?.computed_cgpa != null ? cgpa.computed_cgpa.toFixed(2) : "—"}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              {cgpa?.is_manual_override && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200">
                  Manual Override
                </span>
              )}
              {cgpa?.is_draft && (
                <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                  Draft / Unverified
                </span>
              )}
            </div>
          </div>

          {cgpa?.is_manual_override && (
            <div className="mt-4 flex items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <span>Reason: {cgpa.manual_override_reason}</span>
              <button onClick={() => resetOverride.mutate()} className="inline-flex items-center gap-1 font-semibold underline">
                <RotateCcw className="h-3 w-3" /> Reset to PDF Calculation
              </button>
            </div>
          )}

          <div className="mt-5 grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.01"
              className="input"
              placeholder="Manual CGPA (e.g. 3.68)"
              value={manualCgpa}
              onChange={(e) => setManualCgpa(e.target.value)}
            />
            <input
              type="number"
              step="0.5"
              className="input"
              placeholder="Credits (optional)"
              value={manualCredits}
              onChange={(e) => setManualCredits(e.target.value)}
            />
            <input
              className="input col-span-2"
              placeholder="Override reason (preserved on future PDF re-uploads)"
              value={manualReason}
              onChange={(e) => setManualReason(e.target.value)}
            />
            <button
              onClick={() => saveOverride.mutate()}
              disabled={!manualCgpa || manualReason.trim().length < 2}
              className="btn-secondary col-span-2"
            >
              Save Manual Override
            </button>
          </div>
        </div>

        {/* Upload PDF */}
        <div className="card flex flex-col items-center justify-center border-dashed border-blue-100 p-8 text-center">
          <Upload className="h-9 w-9 text-blue-600" />
          <h2 className="mt-3 text-base font-bold text-slate-900">Upload Draft Academic Record PDF</h2>
          <p className="mt-1 max-w-sm text-xs text-slate-500">
            Detects shifted columns, <code>F*(S)</code>, <code>F*(R)</code>, <code>clear(S)</code>, missing CH, duplicate rows &amp; draft disclaimers before committing.
          </p>
          <label className="btn-primary mt-5 cursor-pointer">
            <span>{uploadPdf.isPending ? "Extracting & Flagging..." : "Select PDF File"}</span>
            <input
              type="file"
              accept="application/pdf"
              className="hidden"
              disabled={uploadPdf.isPending}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadPdf.mutate(file);
              }}
            />
          </label>
          <button onClick={() => manualEntry.mutate()} disabled={manualEntry.isPending} className="btn-secondary mt-3">
            Type results manually
          </button>
          {uploadError && <p className="mt-3 text-xs text-rose-600">{uploadError}</p>}
        </div>
      </div>

      {/* Snapshot History */}
      <section className="card p-5">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-700">
          Versioned Snapshot History ({snapshots.length})
        </h2>
        <div className="space-y-2">
          {snapshots.map((s) => (
            <Link
              key={s.id}
              href={`/transcripts/${s.id}/review`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-100 bg-white px-4 py-3 transition hover:border-blue-200"
            >
              <div className="flex items-center gap-3">
                <FileText className="h-4 w-4 text-slate-500" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {s.original_filename || "Manual Entry Snapshot"}
                  </p>
                  <p className="text-xs text-slate-500">
                    {new Date(s.imported_at).toLocaleString()} · {s.status}
                    {s.computed_cgpa != null ? ` · Computed ${Number(s.computed_cgpa).toFixed(2)}` : ""}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {s.is_active && (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                    ACTIVE
                  </span>
                )}
                {s.is_draft && (
                  <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[10px] font-bold text-blue-700">
                    DRAFT
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
