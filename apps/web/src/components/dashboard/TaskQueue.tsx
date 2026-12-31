"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { CourseMetrics, TaskItem } from "@unitracker/shared";
import { api } from "@/lib/api";
import { formatDateTime12h } from "@/lib/time";

const PAGE = 5;

function useRefresh() {
  const qc = useQueryClient();
  return () => {
    for (const key of ["dashboard", "courses", "course", "assessments"]) qc.invalidateQueries({ queryKey: [key] });
  };
}

function TaskRow({ task }: { task: TaskItem }) {
  const refresh = useRefresh();
  const [score, setScore] = useState(task.raw_score?.toString() ?? "");
  const [max, setMax] = useState(task.max_score.toString());
  const [final, setFinal] = useState(task.status === "graded");
  const done = ["submitted", "verified", "graded"].includes(task.status);
  const missed = task.status === "missed";
  const past = task.due_at !== null && Date.parse(task.due_at) < Date.now();
  const invalid = score !== "" && (Number(score) < 0 || Number(max) <= 0 || Number(score) > Number(max));

  const update = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch(`/assessments/${task.id}`, body),
    onSuccess: refresh,
  });

  const save = () =>
    update.mutate(
      final
        ? {
            raw_score: Number(score),
            max_score: Number(max),
            status: "graded",
          }
        : {
            predicted_score: Number(score),
            max_score: Number(max),
            status: "submitted",
          }
    );

  return (
    <li className="rounded-xl border border-blue-100 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href={`/courses/${task.course_id}`} className="text-sm font-semibold text-slate-900 hover:underline">
            {task.title} · {task.course_code}
          </Link>
          <p className={`text-xs ${missed || (past && !done) ? "text-rose-600" : done ? "text-emerald-700" : "text-slate-500"}`}>
            {task.due_at
              ? `${["assignment", "lab_report", "presentation"].includes(task.category) ? "Due" : "Test Date"} ${formatDateTime12h(task.due_at)}`
              : "No date set"}
            {done ? " · Done" : missed ? " · Missed" : past ? " · Past due" : " · Pending"}
          </p>
        </div>
        {!done && !missed && (
          <div className="flex gap-1">
            <button className="btn-primary py-1 text-xs" onClick={() => update.mutate({ status: "submitted" })}>
              Done
            </button>
            <button className="btn-secondary py-1 text-xs" onClick={() => update.mutate({ status: "missed" })}>
              Missed
            </button>
          </div>
        )}
      </div>
      {(done || past) && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span>Expected marks</span>
          <input
            type="number"
            min="0"
            step="0.5"
            aria-label="Expected marks"
            className="input !w-20 py-1 text-xs"
            value={score}
            onChange={(e) => setScore(e.target.value)}
          />
          <span>out of</span>
          <input
            type="number"
            min="1"
            aria-label="Maximum marks"
            className="input !w-20 py-1 text-xs"
            value={max}
            onChange={(e) => setMax(e.target.value)}
          />
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={final} onChange={(e) => setFinal(e.target.checked)} /> Official marks
          </label>
          <button className="btn-secondary py-1 text-xs" disabled={score === "" || invalid || update.isPending} onClick={save}>
            Save
          </button>
          {invalid && <span className="text-rose-600">Marks must be between 0 and the maximum.</span>}
        </div>
      )}
      {update.isError && <p className="mt-1 text-xs text-rose-600">Not saved. Try again.</p>}
    </li>
  );
}

export function TaskQueue({ tasks, courses }: { tasks: TaskItem[]; courses: CourseMetrics[] }) {
  const [all, setAll] = useState(false);
  const upcoming = tasks.filter(
    (t) => !["submitted", "verified", "graded", "missed"].includes(t.status)
  );

  return (
    <section className="card p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
          Upcoming CTs, assignments &amp; lab reports
        </h2>
        <Link href="/courses" className="text-xs font-semibold text-blue-600 hover:underline">
          Manage in Courses →
        </Link>
      </div>
      {upcoming.length === 0 && (
        <p className="mb-3 text-sm text-slate-500">
          No upcoming assessments. Schedule them in{" "}
          <Link href="/courses" className="font-semibold text-blue-600 hover:underline">
            Courses &amp; Recovery
          </Link>
          .
        </p>
      )}
      <ul className="space-y-2">
        {(all ? upcoming : upcoming.slice(0, PAGE)).map((t) => (
          <TaskRow key={t.id} task={t} />
        ))}
      </ul>
      {upcoming.length > PAGE && (
        <button className="mt-2 text-xs font-semibold text-blue-600 hover:underline" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${upcoming.length}`}
        </button>
      )}
      {courses.length === 0 && (
        <p className="mt-3 text-sm text-slate-500">
          <Link href="/courses" className="font-semibold text-blue-600 hover:underline">
            Add a semester and courses
          </Link>{" "}
          first.
        </p>
      )}
    </section>
  );
}
