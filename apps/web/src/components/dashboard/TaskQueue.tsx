"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import type { CourseMetrics, TaskItem } from "@unitracker/shared";
import { api } from "@/lib/api";

const TYPES = [
  ["ct", "CT"],
  ["assignment", "Assignment"],
  ["lab_report", "Lab report"],
  ["quiz", "Quiz"],
  ["lab_performance", "Lab performance"],
  ["viva", "Viva"],
] as const;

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
  const [final, setFinal] = useState(false);
  const done = ["submitted", "verified"].includes(task.status);
  const past = task.due_at !== null && Date.parse(task.due_at) < Date.now();
  const invalid = score !== "" && (Number(score) < 0 || Number(max) <= 0 || Number(score) > Number(max));

  const update = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch(`/assessments/${task.id}`, body),
    onSuccess: refresh,
  });

  const save = () =>
    update.mutate({
      raw_score: Number(score),
      max_score: Number(max),
      // "graded" means official marks; anything else stays an estimate
      status: final ? "graded" : "submitted",
    });

  return (
    <li className="rounded-xl border border-blue-100 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href={`/courses/${task.course_id}`} className="text-sm font-semibold text-slate-900 hover:underline">
            {task.title} · {task.course_code}
          </Link>
          <p className={`text-xs ${past && !done ? "text-rose-600" : "text-slate-500"}`}>
            {task.due_at ? `Due ${new Date(task.due_at).toLocaleString()}` : "No due date"}
            {done ? " · Done" : past ? " · Past due" : " · Pending"}
          </p>
        </div>
        {!done && (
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
  const refresh = useRefresh();
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const empty = { course_id: "", category: "ct", title: "", due: "", max: "20", weight: "10" };
  const [form, setForm] = useState(empty);
  const courseId = form.course_id || courses[0]?.course_id || "";

  const add = useMutation({
    mutationFn: () =>
      api.post("/assessments", {
        course_id: courseId,
        category: form.category,
        title: form.title.trim(),
        due_at: form.due ? new Date(form.due).toISOString() : null,
        max_score: Number(form.max),
        weight: Number(form.weight),
      }),
    onSuccess: () => {
      setForm(empty);
      setAdding(false);
      refresh();
    },
  });

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value }),
  });

  return (
    <section className="card p-5">
      <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-700">CTs, assignments &amp; lab reports</h2>
      {tasks.length === 0 && <p className="mb-3 text-sm text-slate-500">Nothing pending.</p>}
      <ul className="space-y-2">
        {(all ? tasks : tasks.slice(0, PAGE)).map((t) => (
          <TaskRow key={t.id} task={t} />
        ))}
      </ul>
      {tasks.length > PAGE && (
        <button className="mt-2 text-xs font-semibold text-blue-600 hover:underline" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${tasks.length}`}
        </button>
      )}

      {courses.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">
          <Link href="/courses" className="font-semibold text-blue-600 hover:underline">
            Add a semester and courses
          </Link>{" "}
          first.
        </p>
      ) : !adding ? (
        <button className="btn-secondary mt-3 w-full" onClick={() => setAdding(true)}>
          <Plus className="h-4 w-4" /> Add CT, assignment or deadline
        </button>
      ) : (
        <form
          className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <select className="input" aria-label="Course" {...field("course_id")}>
            {courses.map((c) => (
              <option key={c.course_id} value={c.course_id}>
                {c.code}
              </option>
            ))}
          </select>
          <select className="input" aria-label="Type" {...field("category")}>
            {TYPES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <input className="input col-span-2" placeholder="Title, e.g. CT 2" required minLength={2} {...field("title")} />
          <label className="col-span-2">
            Due
            <input type="datetime-local" className="input" {...field("due")} />
          </label>
          <label>
            Total marks
            <input type="number" min="1" required className="input" {...field("max")} />
          </label>
          <label>
            Counts for (of 60)
            <input type="number" min="0" max="60" required className="input" {...field("weight")} />
          </label>
          <button type="submit" className="btn-primary" disabled={add.isPending}>
            Add
          </button>
          <button type="button" className="btn-secondary" onClick={() => setAdding(false)}>
            Cancel
          </button>
          {add.isError && <p className="col-span-2 text-rose-600">Not saved. Check the fields and try again.</p>}
        </form>
      )}
    </section>
  );
}
