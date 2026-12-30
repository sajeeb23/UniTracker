"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, FileText, RotateCcw, Upload } from "lucide-react";
import { Drawer } from "@/components/Drawer";

interface CgpaSummary {
  has_snapshot: boolean;
  effective_cgpa: number | null;
  effective_credits: number | null;
  computed_cgpa: number | null;
  computed_credits: number | null;
  is_manual_override: boolean;
  manual_cgpa: number | null;
  manual_credits: number | null;
  manual_override_reason: string | null;
  is_draft: boolean;
  retake_rule: string;
}

interface SnapshotSummary {
  id: string;
  original_filename: string;
  status: string;
  is_active: boolean;
  is_draft: boolean;
  computed_cgpa: number | null;
  computed_credits: number | null;
  imported_at: string;
}

interface CourseRecordRow {
  id: string;
  semester_label: string;
  course_code: string;
  course_title: string;
  credit_hours: number | null;
  raw_marker: string | null;
  attempt_tag: string;
  letter_grade: string | null;
  grade_point: number | null;
  flags: string[];
  is_manual_override: boolean;
  is_duplicate_suppressed: boolean;
}

interface SnapshotDetail extends SnapshotSummary {
  draft_disclaimer_text: string | null;
  parser_warnings_json: string[];
  diff_summary_json: {
    new_courses_count?: number;
    changed_grades_count?: number;
    cleared_supples_count?: number;
    preserved_manual_overrides_count?: number;
    cgpa_delta?: number | null;
  };
  records: CourseRecordRow[];
}

export function PdfCgpaDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [cgpa, setCgpa] = useState<CgpaSummary | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotSummary[]>([]);
  const [activeReview, setActiveReview] = useState<SnapshotDetail | null>(null);
  const [overwriteOverrides, setOverwriteOverrides] = useState(false);

  const [manualCgpa, setManualCgpa] = useState("");
  const [manualCredits, setManualCredits] = useState("");
  const [manualReason, setManualReason] = useState("");
  const [pastedText, setPastedText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = async () => {
    const [c, s] = await Promise.all([
      fetch("/api/cgpa").then((r) => r.json()),
      fetch("/api/transcripts").then((r) => r.json()),
    ]);
    setCgpa(c);
    setSnapshots(s);
  };

  useEffect(() => {
    if (open) {
      setError(null);
      loadSummary().catch(() => {});
    }
  }, [open]);

  const uploadPdf = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (pastedText.trim()) fd.append("raw_text", pastedText.trim());
      const resp = await fetch("/api/transcripts", { method: "POST", body: fd });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Upload failed");
      setActiveReview(data);
      setPastedText("");
      await loadSummary();
    } catch (e) {
      setError(e instanceof Error ? e.message : "PDF parse failed");
    } finally {
      setBusy(false);
    }
  };

  const parsePasted = async () => {
    if (!pastedText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const resp = await fetch("/api/transcripts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raw_text: pastedText.trim(), filename: "Pasted Transcript Text" }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Parse failed");
      setActiveReview(data);
      setPastedText("");
      await loadSummary();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Parse failed");
    } finally {
      setBusy(false);
    }
  };

  const openSnapshot = async (id: string) => {
    const data = await fetch(`/api/transcripts/${id}`).then((r) => r.json());
    setActiveReview(data);
  };

  const commitSnapshot = async () => {
    if (!activeReview) return;
    setBusy(true);
    try {
      const data = await fetch(`/api/transcripts/${activeReview.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "commit",
          overwrite_manual_overrides: overwriteOverrides,
        }),
      }).then((r) => r.json());
      setActiveReview(data);
      await loadSummary();
    } finally {
      setBusy(false);
    }
  };

  const toggleDuplicate = async (rec: CourseRecordRow) => {
    if (!activeReview) return;
    const data = await fetch(`/api/transcripts/${activeReview.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_record",
        record_id: rec.id,
        is_duplicate_suppressed: !rec.is_duplicate_suppressed,
        override_reason: "Reviewed in preview",
      }),
    }).then((r) => r.json());
    setActiveReview(data);
    await loadSummary();
  };

  const updateRowCh = async (rec: CourseRecordRow, ch: string) => {
    if (!activeReview || !ch) return;
    const data = await fetch(`/api/transcripts/${activeReview.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_record",
        record_id: rec.id,
        credit_hours: Number(ch),
        override_reason: "Filled missing CH",
      }),
    }).then((r) => r.json());
    setActiveReview(data);
    await loadSummary();
  };

  const saveOverride = async () => {
    setError(null);
    const resp = await fetch("/api/cgpa", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        manual_cgpa: Number(manualCgpa),
        manual_credits: manualCredits ? Number(manualCredits) : null,
        reason: manualReason.trim(),
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      setError(data.error || "Override failed");
      return;
    }
    setCgpa(data);
    setManualReason("");
  };

  const resetOverride = async () => {
    const data = await fetch("/api/cgpa", { method: "DELETE" }).then((r) => r.json());
    setCgpa(data);
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Result PDF Importer & Dual-Mode CGPA"
      subtitle="Upload → Preview & Diff → Commit. Manual overrides persist across re-uploads."
      widthClass="max-w-3xl"
    >
      <div className="space-y-5">
        {/* Dual-Mode CGPA Card */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Effective CGPA
              </p>
              <p className="mt-0.5 text-3xl font-bold text-slate-900">
                {cgpa?.effective_cgpa != null ? Number(cgpa.effective_cgpa).toFixed(2) : "—"}
              </p>
              <p className="text-xs text-slate-500">
                Credits: {cgpa?.effective_credits ?? "—"} · PDF Calc:{" "}
                {cgpa?.computed_cgpa != null ? Number(cgpa.computed_cgpa).toFixed(2) : "—"} · Rule:{" "}
                {cgpa?.retake_rule}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {cgpa?.is_manual_override && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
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
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <span>Override reason: {cgpa.manual_override_reason}</span>
              <button onClick={resetOverride} className="inline-flex items-center gap-1 font-semibold underline">
                <RotateCcw className="h-3 w-3" /> Reset to PDF Calculation
              </button>
            </div>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <input
              type="number"
              step="0.01"
              className="input py-1.5 text-xs"
              placeholder="Manual CGPA"
              value={manualCgpa}
              onChange={(e) => setManualCgpa(e.target.value)}
            />
            <input
              type="number"
              step="0.5"
              className="input py-1.5 text-xs"
              placeholder="Credits (opt)"
              value={manualCredits}
              onChange={(e) => setManualCredits(e.target.value)}
            />
            <input
              className="input col-span-2 py-1.5 text-xs sm:col-span-1"
              placeholder="Reason"
              value={manualReason}
              onChange={(e) => setManualReason(e.target.value)}
            />
            <button
              onClick={saveOverride}
              disabled={!manualCgpa || !manualReason.trim()}
              className="btn-secondary col-span-2 py-1.5 text-xs sm:col-span-1"
            >
              Save Override
            </button>
          </div>
        </div>

        {/* Upload PDF or Paste Text */}
        <div className="rounded-2xl border border-dashed border-blue-200 bg-blue-50/30 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-slate-900">Import New Result Snapshot</p>
              <p className="text-xs text-slate-500">
                Raw PDFs saved privately under <code>users/&#123;user_id&#125;/imports/&#123;snapshot_id&#125;.pdf</code>
              </p>
            </div>
            <label className="btn-primary cursor-pointer text-xs">
              <Upload className="h-3.5 w-3.5" />
              {busy ? "Extracting..." : "Upload PDF"}
              <input
                type="file"
                accept="application/pdf"
                className="hidden"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadPdf(f);
                }}
              />
            </label>
          </div>
          <textarea
            className="input min-h-[76px] text-xs"
            placeholder="Or paste raw transcript rows here (fallback for scanned PDFs)..."
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
          />
          {pastedText.trim() && (
            <div className="flex justify-end">
              <button onClick={parsePasted} disabled={busy} className="btn-secondary text-xs">
                Parse Pasted Text
              </button>
            </div>
          )}
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-600">{error}</p>}
        </div>

        {/* Active Review & Diff Table */}
        {activeReview && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Preview: {activeReview.original_filename}
                </h3>
                <p className="text-xs text-slate-500">
                  Status: {activeReview.status} · Computed CGPA:{" "}
                  {activeReview.computed_cgpa ?? "—"} ({activeReview.computed_credits ?? 0} CH)
                </p>
              </div>
              {activeReview.status !== "committed" && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={overwriteOverrides}
                      onChange={(e) => setOverwriteOverrides(e.target.checked)}
                    />
                    Overwrite overrides
                  </label>
                  <button onClick={commitSnapshot} disabled={busy} className="btn-primary text-xs">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Commit Snapshot
                  </button>
                </div>
              )}
            </div>

            {activeReview.is_draft && (
              <div className="flex items-center gap-2 rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-800">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  <strong>Draft / Unverified:</strong> {activeReview.draft_disclaimer_text}
                </span>
              </div>
            )}

            {/* Diff Summary Bar */}
            {activeReview.diff_summary_json && Object.keys(activeReview.diff_summary_json).length > 0 && (
              <div className="grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-5">
                <div className="rounded-lg bg-emerald-50 p-2">
                  <p className="text-[10px] text-emerald-700">New</p>
                  <p className="font-bold text-emerald-800">+{activeReview.diff_summary_json.new_courses_count ?? 0}</p>
                </div>
                <div className="rounded-lg bg-amber-50 p-2">
                  <p className="text-[10px] text-amber-700">Changed</p>
                  <p className="font-bold text-amber-800">{activeReview.diff_summary_json.changed_grades_count ?? 0}</p>
                </div>
                <div className="rounded-lg bg-blue-50 p-2">
                  <p className="text-[10px] text-blue-700">Supples Cleared</p>
                  <p className="font-bold text-blue-800">{activeReview.diff_summary_json.cleared_supples_count ?? 0}</p>
                </div>
                <div className="rounded-lg bg-slate-100 p-2">
                  <p className="text-[10px] text-slate-600">Overrides Kept</p>
                  <p className="font-bold text-slate-900">
                    {activeReview.diff_summary_json.preserved_manual_overrides_count ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-100 p-2">
                  <p className="text-[10px] text-slate-600">CGPA Delta</p>
                  <p className="font-bold text-slate-900">
                    {activeReview.diff_summary_json.cgpa_delta != null
                      ? `${activeReview.diff_summary_json.cgpa_delta >= 0 ? "+" : ""}${activeReview.diff_summary_json.cgpa_delta}`
                      : "—"}
                  </p>
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="px-2.5 py-2">Sem</th>
                    <th className="px-2.5 py-2">Code</th>
                    <th className="px-2.5 py-2">Title</th>
                    <th className="px-2.5 py-2">CH</th>
                    <th className="px-2.5 py-2">Marker</th>
                    <th className="px-2.5 py-2">Grade</th>
                    <th className="px-2.5 py-2">Flags / Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeReview.records.map((r) => (
                    <tr key={r.id} className={r.is_duplicate_suppressed ? "opacity-45 line-through" : ""}>
                      <td className="px-2.5 py-2 text-slate-600">{r.semester_label}</td>
                      <td className="px-2.5 py-2 font-semibold text-slate-900">{r.course_code}</td>
                      <td className="px-2.5 py-2 text-slate-700">{r.course_title}</td>
                      <td className="px-2.5 py-2">
                        {r.credit_hours !== null ? (
                          r.credit_hours
                        ) : (
                          <input
                            type="number"
                            step="0.5"
                            className="input w-14 py-0.5 text-[11px]"
                            placeholder="CH"
                            onBlur={(e) => updateRowCh(r, e.target.value)}
                          />
                        )}
                      </td>
                      <td className="px-2.5 py-2">{r.raw_marker || r.attempt_tag}</td>
                      <td className="px-2.5 py-2 font-semibold text-blue-700">
                        {r.letter_grade ?? "—"} ({r.grade_point ?? "—"})
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="flex flex-wrap items-center gap-1">
                          {r.flags.map((f) => (
                            <span
                              key={f}
                              className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800"
                            >
                              {f}
                            </span>
                          ))}
                          {r.flags.includes("duplicate_row") && (
                            <button
                              onClick={() => toggleDuplicate(r)}
                              className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                            >
                              {r.is_duplicate_suppressed ? "Restore" : "Suppress"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Snapshot History */}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Versioned Snapshots ({snapshots.length})
          </p>
          <div className="space-y-1.5">
            {snapshots.length === 0 && (
              <p className="text-xs text-slate-500">No snapshots imported yet.</p>
            )}
            {snapshots.map((s) => (
              <button
                key={s.id}
                onClick={() => openSnapshot(s.id)}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-left transition hover:bg-blue-50/40"
              >
                <div className="flex items-center gap-2.5">
                  <FileText className="h-4 w-4 text-slate-400" />
                  <div>
                    <p className="text-sm font-medium text-slate-900">{s.original_filename}</p>
                    <p className="text-xs text-slate-500">
                      {s.status} · Computed {s.computed_cgpa ?? "—"}
                    </p>
                  </div>
                </div>
                {s.is_active && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    Active
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Drawer>
  );
}
