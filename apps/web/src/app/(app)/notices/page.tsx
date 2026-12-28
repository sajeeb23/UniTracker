"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CloudDownload, Sparkles, X } from "lucide-react";
import type { AssessmentCategory, ManualNoticeItem } from "@unitracker/shared";
import { api } from "@/lib/api";

interface CourseLite {
  id: string;
  code: string;
  title: string;
}

interface ClassroomStatus {
  connected: boolean;
  sync_status: string;
  last_error: string | null;
  fallback_active: boolean;
}

export default function NoticesPage() {
  const qc = useQueryClient();
  const [rawText, setRawText] = useState("");
  const [sourceType, setSourceType] = useState("whatsapp");
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const { data: courses = [] } = useQuery({
    queryKey: ["courses"],
    queryFn: () => api.get<CourseLite[]>("/courses"),
  });

  const { data: notices = [] } = useQuery({
    queryKey: ["notices"],
    queryFn: () => api.get<ManualNoticeItem[]>("/notices"),
  });

  const { data: classroom } = useQuery({
    queryKey: ["classroom-status"],
    queryFn: () => api.get<ClassroomStatus>("/integrations/classroom/status"),
  });

  const parseNotice = useMutation({
    mutationFn: () => api.post("/notices/parse", { raw_text: rawText, source_type: sourceType }),
    onSuccess: () => {
      setRawText("");
      qc.invalidateQueries({ queryKey: ["notices"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const confirmNotice = useMutation({
    mutationFn: (n: ManualNoticeItem) => {
      const courseId = n.matched_course_id || courses[0]?.id;
      return api.post(`/notices/${n.id}/confirm`, {
        course_id: courseId,
        category: (n.parsed_json.type as AssessmentCategory) || "assignment",
        title: n.parsed_json.title || n.raw_text.slice(0, 80),
        due_at: n.parsed_json.due_at || null,
        max_score: n.parsed_json.marks || 10,
        weight: n.parsed_json.marks || 5,
        classroom_url: n.parsed_json.link || null,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notices"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const dismissNotice = useMutation({
    mutationFn: (id: string) => api.post(`/notices/${id}/dismiss`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notices"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const syncClassroom = useMutation({
    mutationFn: () => api.post<{ message: string }>("/integrations/classroom/sync"),
    onSuccess: (res) => {
      setSyncMessage(res.message);
      qc.invalidateQueries({ queryKey: ["classroom-status"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Notice Inbox &amp; Classroom Sync</h1>
          <p className="text-xs text-slate-400">
            Paste messy WhatsApp / Messenger / verbal notices. Items land in Needs Confirmation before arming alerts.
          </p>
        </div>
        <button onClick={() => syncClassroom.mutate()} className="btn-secondary">
          <CloudDownload className="h-4 w-4" /> Sync Classroom
        </button>
      </div>

      {/* Classroom Fallback Banner */}
      <div
        className={`rounded-xl border px-4 py-3 text-xs ${
          classroom?.connected
            ? "border-emerald-500/30 bg-emerald-950/20 text-emerald-200"
            : "border-slate-700 bg-slate-900/70 text-slate-300"
        }`}
      >
        <strong>Google Classroom:</strong>{" "}
        {classroom?.connected
          ? "Connected & syncing published coursework."
          : classroom?.last_error ||
            "Not linked (or Workspace restricted). Graceful fallback active — paste notices below anytime."}
        {syncMessage && <p className="mt-1 font-medium text-indigo-300">{syncMessage}</p>}
      </div>

      {/* Quick Capture Form */}
      <div className="card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white">Quick Capture (AI / Regex Notice Parser)</h2>
          <select
            className="input w-40 py-1.5 text-xs"
            value={sourceType}
            onChange={(e) => setSourceType(e.target.value)}
          >
            <option value="whatsapp">WhatsApp</option>
            <option value="messenger">Messenger</option>
            <option value="verbal">Verbal / In-class</option>
            <option value="email">Email</option>
            <option value="manual">Manual</option>
          </select>
        </div>
        <textarea
          className="input min-h-[100px]"
          placeholder="Example: CSE-3101 CT-2 tomorrow at 8:30pm, 15 marks, syllabus ch 4. Submit PDF at https://classroom.google.com/..."
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
        />
        <div className="mt-3 flex justify-end">
          <button
            onClick={() => parseNotice.mutate()}
            disabled={rawText.trim().length < 4 || parseNotice.isPending}
            className="btn-primary"
          >
            <Sparkles className="h-4 w-4" />
            {parseNotice.isPending ? "Parsing..." : "Parse into Inbox"}
          </button>
        </div>
      </div>

      {/* Needs Confirmation Inbox */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">
          Needs Confirmation ({notices.length})
        </h2>
        {notices.length === 0 ? (
          <div className="card p-6 text-center text-sm text-slate-400">Inbox clear — no unverified notices.</div>
        ) : (
          notices.map((n) => (
            <div key={n.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="rounded bg-sky-500/20 px-2 py-0.5 font-semibold uppercase text-sky-300">
                      {n.source_type}
                    </span>
                    <span className="rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-300">
                      {n.verification_status}
                    </span>
                    {n.parser_confidence !== null && (
                      <span className="text-slate-400">Confidence: {Math.round(n.parser_confidence * 100)}%</span>
                    )}
                  </div>
                  <p className="text-sm text-slate-200">{n.raw_text}</p>
                  <div className="flex flex-wrap gap-2 text-xs text-slate-300">
                    {n.parsed_json.course && (
                      <span className="rounded bg-slate-800 px-2 py-0.5">Course: {n.parsed_json.course}</span>
                    )}
                    {n.parsed_json.type && (
                      <span className="rounded bg-slate-800 px-2 py-0.5">Type: {n.parsed_json.type}</span>
                    )}
                    {n.parsed_json.date && (
                      <span className="rounded bg-slate-800 px-2 py-0.5">Date: {n.parsed_json.date}</span>
                    )}
                    {n.parsed_json.time && (
                      <span className="rounded bg-slate-800 px-2 py-0.5">Time: {n.parsed_json.time}</span>
                    )}
                    {n.parsed_json.marks != null && (
                      <span className="rounded bg-slate-800 px-2 py-0.5">Marks: {n.parsed_json.marks}</span>
                    )}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => confirmNotice.mutate(n)}
                    disabled={!courses.length && !n.matched_course_id}
                    className="btn-primary text-xs"
                  >
                    <Check className="h-3.5 w-3.5" /> Confirm &amp; Arm
                  </button>
                  <button onClick={() => dismissNotice.mutate(n.id)} className="btn-secondary text-xs">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
