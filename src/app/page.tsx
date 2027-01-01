"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  Check,
  Clock,
  ExternalLink,
  Layers,
  Plus,
  Video,
  X,
} from "lucide-react";
import {
  WEEKDAY_NAMES,
  type AttendanceStatus,
  type CourseMarksSummary,
  type DashboardResponse,
  type ManualNotice,
} from "@/lib/types";
import { AppShell } from "@/components/AppShell";
import { CourseManagerDrawer } from "@/components/CourseManagerDrawer";
import { CourseDetailDrawer } from "@/components/CourseDetailDrawer";
import { OnboardingWizard } from "@/components/OnboardingWizard";

function formatNextCountdown(minutes: number, daysAway: number): string {
  if (minutes <= 0) return "Live now";
  if (minutes < 60) return `In ${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (daysAway === 0) return `In ${h}h ${m}m`;
  if (daysAway === 1) return "Tomorrow";
  return `In ${daysAway} days`;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [showManager, setShowManager] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<CourseMarksSummary | null>(null);
  const [showRecovery, setShowRecovery] = useState(false);
  const [selectedDate, setSelectedDate] = useState("");

  const [noticeText, setNoticeText] = useState("");
  const [noticeSource, setNoticeSource] = useState("whatsapp");
  const [addingNotice, setAddingNotice] = useState(false);

  const load = useCallback(async () => {
    try {
      const q = selectedDate ? `?date=${selectedDate}` : "";
      const resp = await fetch(`/api/dashboard${q}`, { cache: "no-store" });
      if (resp.ok) setData((await resp.json()) as DashboardResponse);
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    load();
  }, [load]);

  const markAttendance = async (slotId: string, status: AttendanceStatus) => {
    if (!data) return;
    await fetch("/api/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slot_id: slotId, class_date: data.today_date, status }),
    });
    await load();
  };

  const toggleCleared = async (courseId: string, current: boolean) => {
    await fetch(`/api/courses/${courseId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_cleared: !current }),
    });
    await load();
  };

  const submitQuickNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeText.trim()) return;
    setAddingNotice(true);
    try {
      await fetch("/api/notices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raw_text: noticeText.trim(), source: noticeSource }),
      });
      setNoticeText("");
      await load();
    } finally {
      setAddingNotice(false);
    }
  };

  const confirmNotice = async (n: ManualNotice) => {
    const fallbackCourseId = n.course_id || data?.marks_table[0]?.course_id || data?.recovery_courses[0]?.course_id;
    if (!fallbackCourseId) return;
    await fetch(`/api/notices/${n.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "confirm", course_id: fallbackCourseId }),
    });
    await load();
  };

  const dismissNotice = async (id: string) => {
    await fetch(`/api/notices/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "dismiss" }),
    });
    await load();
  };

  const markAssessmentDone = async (id: string) => {
    await fetch(`/api/assessments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "submitted" }),
    });
    await load();
  };

  if (loading || !data) {
    return (
      <AppShell title="Dashboard">
        <div className="py-16 text-center text-sm text-slate-500">Loading dashboard...</div>
      </AppShell>
    );
  }

  const next = data.next_class;
  const att = data.attendance_overview;
  const perf = data.academic_performance;

  return (
    <AppShell
      title="Dashboard"
      subtitle={
        data.active_semester
          ? `${data.active_semester.name} · ${WEEKDAY_NAMES[data.today_weekday]}, ${data.today_date} · ${data.timezone}`
          : `${WEEKDAY_NAMES[data.today_weekday]}, ${data.today_date} · ${data.timezone}`
      }
      alertCount={data.counts.unread_alerts}
      rightAction={
        <button onClick={() => setShowManager(true)} className="btn-secondary py-1.5 text-xs">
          <Layers className="h-3.5 w-3.5" /> Quick Manage
        </button>
      }
    >
      {data.needs_onboarding ? (
        <OnboardingWizard settings={data.settings} onComplete={load} />
      ) : (
        <div className="space-y-5">
          {/* Top KPI Strip: Next Class + Attendance Overview + Academic Performance */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Next Class */}
            <div
              className={`card p-4 ${
                next?.is_live
                  ? "border-blue-500 bg-blue-50/70"
                  : next?.is_soon
                  ? "border-blue-300 bg-blue-50/40"
                  : ""
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Next Class
                </span>
                {next && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      next.is_live
                        ? "bg-blue-600 text-white"
                        : "bg-blue-50 text-blue-700"
                    }`}
                  >
                    {formatNextCountdown(next.minutes_until, next.days_away)}
                  </span>
                )}
              </div>
              {next ? (
                <div className="mt-2">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {next.course_code} · {next.course_title}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {WEEKDAY_NAMES[next.day_of_week]} {next.start_time}–{next.end_time} · {next.mode}
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    {next.meet_url && (
                      <a
                        href={next.meet_url}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-primary py-1.5 text-xs"
                      >
                        <Video className="h-3.5 w-3.5" /> Join Meet
                      </a>
                    )}
                    <Link href="/routine" className="btn-ghost text-xs">
                      Timetable <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="mt-2">
                  <p className="text-sm text-slate-500">No weekly classes added yet.</p>
                  <Link href="/routine" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline">
                    Add routine <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              )}
            </div>

            {/* Attendance Overview */}
            <div className="card p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Attendance Overview
                </span>
                {att.at_risk_courses > 0 && (
                  <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-600">
                    {att.at_risk_courses} at risk
                  </span>
                )}
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {att.total_held > 0 ? `${att.overall_pct}%` : "—"}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {att.total_held > 0
                  ? `${att.total_attended} attended · ${att.total_missed} missed (${att.total_held} logged)`
                  : "Log your first class below to track attendance"}
              </p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${
                    att.overall_pct < 75 && att.total_held > 0 ? "bg-rose-500" : "bg-blue-600"
                  }`}
                  style={{ width: `${att.total_held > 0 ? att.overall_pct : 0}%` }}
                />
              </div>
            </div>

            {/* Academic Performance */}
            <div className="card p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Academic Performance
                </span>
                {perf.is_manual_override && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                    Override
                  </span>
                )}
              </div>
              <div className="mt-2 flex items-baseline gap-3">
                <div>
                  <p className="text-2xl font-bold text-slate-900">
                    {perf.effective_cgpa !== null ? perf.effective_cgpa.toFixed(2) : "—"}
                  </p>
                  <p className="text-[11px] text-slate-500">CGPA</p>
                </div>
                <div className="h-8 w-px bg-slate-200" />
                <div>
                  <p className="text-xl font-bold text-blue-700">
                    {perf.avg_ca_pct !== null ? `${perf.avg_ca_pct}%` : "—"}
                  </p>
                  <p className="text-[11px] text-slate-500">Avg Internal</p>
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {perf.required_gpa_remaining !== null && perf.target_cgpa !== null
                  ? `Need ${perf.required_gpa_remaining.toFixed(2)} avg GPA for ${perf.target_cgpa.toFixed(2)} target`
                  : `${perf.active_credits} active credits`}
              </p>
            </div>
          </div>

          {/* Today's Classes Strip */}
          <section className="card p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-blue-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  {selectedDate ? `Classes on ${data.today_date}` : "Today's Classes"} ({data.today_slots.length})
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  aria-label="Select class date"
                  className="input w-auto py-1 text-xs"
                  value={selectedDate || data.today_date}
                  onChange={(e) => setSelectedDate(e.target.value)}
                />
                {selectedDate && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate("")}
                    className="btn-secondary py-1 text-xs"
                  >
                    Today
                  </button>
                )}
                <Link href="/routine" className="text-xs font-medium text-blue-600 hover:underline">
                  Full weekly routine →
                </Link>
              </div>
            </div>

            {data.today_slots.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 text-sm text-slate-500">
                <span>No classes scheduled for {WEEKDAY_NAMES[data.today_weekday]}.</span>
                <Link href="/routine" className="text-xs font-semibold text-blue-600 hover:underline">
                  + Add class slot
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {data.today_slots.map((slot) => (
                  <div
                    key={slot.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700">
                          <Clock className="h-3 w-3" />
                          {slot.start_time}–{slot.end_time}
                        </span>
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-blue-700">
                          {slot.mode}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Skips: {slot.safe_skips_left ?? 0}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm font-semibold text-slate-900">
                        {slot.course_code} · {slot.course_title}
                      </p>
                      {slot.room_or_platform && (
                        <p className="truncate text-xs text-slate-500">{slot.room_or_platform}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {slot.meet_url && (
                        <a href={slot.meet_url} target="_blank" rel="noreferrer" className="btn-primary py-1.5 text-xs">
                          <Video className="h-3.5 w-3.5" /> Join
                        </a>
                      )}
                      {slot.backup_url && (
                        <a href={slot.backup_url} target="_blank" rel="noreferrer" className="btn-secondary py-1.5 text-xs">
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        onClick={() => markAttendance(slot.id, "attended")}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                          slot.today_attendance === "attended"
                            ? "bg-emerald-600 text-white"
                            : "border border-slate-200 bg-white text-slate-600 hover:border-emerald-300"
                        }`}
                      >
                        Attended
                      </button>
                      <button
                        onClick={() => markAttendance(slot.id, "missed")}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                          slot.today_attendance === "missed"
                            ? "bg-rose-600 text-white"
                            : "border border-slate-200 bg-white text-slate-600 hover:border-rose-300"
                        }`}
                      >
                        Missed
                      </button>
                      <button
                        onClick={() => markAttendance(slot.id, "pending")}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                          slot.today_attendance === "pending"
                            ? "bg-slate-700 text-white"
                            : "border border-slate-200 bg-white text-slate-600 hover:border-slate-400"
                        }`}
                      >
                        Cancelled
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 2-Card Bottom Grid: Marks & Target + Upcoming Deadlines & Quick Capture */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <section className="card overflow-hidden lg:col-span-2">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Marks &amp; Required Final</h2>
                  <p className="text-xs text-slate-500">Click a course to add CT, Quiz, Assignment, Lab, or Final marks</p>
                </div>
                <div className="flex items-center gap-2">
                  {data.recovery_courses.length > 0 && (
                    <button
                      onClick={() => setShowRecovery(!showRecovery)}
                      className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700"
                    >
                      Recovery ({data.recovery_courses.length})
                    </button>
                  )}
                  <Link href="/marks" className="text-xs font-medium text-blue-600 hover:underline">
                    Calculator →
                  </Link>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5">Course</th>
                      <th className="px-3 py-2.5">Internal</th>
                      <th className="px-3 py-2.5">Buffer</th>
                      <th className="px-3 py-2.5">Final Needed</th>
                      <th className="px-3 py-2.5 text-right">Skips</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.marks_table.map((c) => (
                      <tr
                        key={c.course_id}
                        onClick={() => setSelectedCourse(c)}
                        className="cursor-pointer transition hover:bg-blue-50/40"
                      >
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                c.status_tone === "danger"
                                  ? "bg-rose-500"
                                  : c.status_tone === "watch"
                                  ? "bg-amber-400"
                                  : "bg-emerald-500"
                              }`}
                            />
                            <div>
                              <p className="font-semibold text-slate-900">{c.code}</p>
                              <p className="line-clamp-1 text-xs text-slate-500">{c.title}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 font-medium text-slate-900">
                          {c.earned_ca.toFixed(1)}
                          <span className="text-xs text-slate-400"> / {c.ca_weight}</span>
                        </td>
                        <td className="px-3 py-3 text-xs font-semibold">
                          {c.target_buffer === null ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <span className={c.target_buffer >= 0 ? "text-emerald-600" : "text-amber-600"}>
                              {c.target_buffer >= 0 ? "+" : ""}
                              {c.target_buffer.toFixed(1)}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs">
                          {c.final_status === "no_scale" ? (
                            <Link href="/settings" onClick={(e) => e.stopPropagation()} className="text-blue-600 underline">
                              Set scale
                            </Link>
                          ) : c.final_status === "secured" ? (
                            <span className="font-semibold text-emerald-600">
                              Secured ({c.target_grade_label})
                            </span>
                          ) : c.final_status === "unreachable" ? (
                            <span className="font-semibold text-rose-600">
                              &gt;{c.final_weight} ({c.target_grade_label})
                            </span>
                          ) : (
                            <span className="font-semibold text-blue-700">
                              {c.final_needed_projected?.toFixed(1)}/{c.final_weight} ({c.target_grade_label})
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right text-xs font-semibold text-slate-700">
                          {c.max_absences > 0 ? c.safe_skips_left : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {showRecovery && data.recovery_courses.length > 0 && (
                <div className="border-t border-slate-200 bg-blue-50/40 px-5 py-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                    Supplementary &amp; Retake Lane
                  </p>
                  <div className="space-y-1.5">
                    {data.recovery_courses.map((rc) => (
                      <div key={rc.course_id} className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800">
                          {rc.code} · {rc.title} ({rc.type})
                        </span>
                        <button
                          onClick={() => toggleCleared(rc.course_id, rc.is_cleared)}
                          className={`rounded-full px-2.5 py-0.5 font-semibold ${
                            rc.is_cleared
                              ? "bg-emerald-100 text-emerald-700"
                              : "border border-slate-300 bg-white text-slate-600"
                          }`}
                        >
                          {rc.is_cleared ? "Cleared" : "Mark cleared"}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Upcoming Deadlines + Quick Add Notice */}
            <section className="card flex flex-col justify-between p-5">
              <div className="space-y-4">
                <div>
                  <div className="mb-2.5 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">Upcoming Deadlines</h2>
                    {data.counts.overdue > 0 && (
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-600">
                        {data.counts.overdue} overdue
                      </span>
                    )}
                  </div>
                  {data.next_deadlines.length === 0 ? (
                    <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
                      No upcoming deadlines.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {data.next_deadlines.map((a) => (
                        <div
                          key={a.id}
                          className="flex items-start justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              {a.course_code} · {a.title}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {a.due_at ? new Date(a.due_at).toLocaleString() : a.category}
                            </p>
                          </div>
                          <button
                            onClick={() => markAssessmentDone(a.id)}
                            className="rounded-lg p-1 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600"
                            title="Mark submitted"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {data.pending_notices.length > 0 && (
                  <div>
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                      Needs Confirmation ({data.pending_notices.length})
                    </p>
                    <div className="space-y-2">
                      {data.pending_notices.map((n) => (
                        <div key={n.id} className="rounded-xl border border-blue-200 bg-blue-50/50 p-2.5">
                          <p className="line-clamp-2 text-xs text-slate-800">{n.raw_text}</p>
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <span className="text-[10px] font-medium uppercase text-blue-700">
                              {n.source} {n.course_code ? `· ${n.course_code}` : ""}
                            </span>
                            <div className="flex gap-1">
                              <button
                                onClick={() => confirmNotice(n)}
                                className="rounded bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white"
                              >
                                Confirm
                              </button>
                              <button
                                onClick={() => dismissNotice(n.id)}
                                className="rounded p-0.5 text-slate-400 hover:text-slate-700"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <form onSubmit={submitQuickNotice} className="mt-4 border-t border-slate-100 pt-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Add Notice / Task</span>
                  <select
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 outline-none"
                    value={noticeSource}
                    onChange={(e) => setNoticeSource(e.target.value)}
                  >
                    <option value="whatsapp">WhatsApp</option>
                    <option value="classroom">Classroom</option>
                    <option value="messenger">Messenger</option>
                    <option value="verbal">Verbal</option>
                  </select>
                </div>
                <div className="flex gap-1.5">
                  <input
                    className="input py-1.5 text-xs"
                    placeholder="Paste announcement..."
                    value={noticeText}
                    onChange={(e) => setNoticeText(e.target.value)}
                  />
                  <button type="submit" disabled={addingNotice || !noticeText.trim()} className="btn-primary px-3 py-1.5">
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </form>
            </section>
          </div>
        </div>
      )}

      <CourseManagerDrawer
        open={showManager}
        onClose={() => setShowManager(false)}
        settings={data.settings}
        onChanged={load}
      />

      <CourseDetailDrawer
        course={selectedCourse}
        settings={data.settings}
        onClose={() => setSelectedCourse(null)}
        onChanged={load}
      />
    </AppShell>
  );
}
