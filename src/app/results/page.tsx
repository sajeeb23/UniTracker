"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { gpa, ResultsAnalysis, type Results, type Semester } from "@/components/ResultsAnalysis";

type Send = (url: string, method: string, body?: unknown) => Promise<boolean>;

const EMPTY = { course_code: "", course_title: "", credit_hours: "3", letter_grade: "", attempt_tag: "regular" };

function CourseForm({
  grades,
  initial = EMPTY,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  grades: Results["grades"];
  initial?: typeof EMPTY;
  submitLabel: string;
  onSubmit: (values: typeof EMPTY) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [form, setForm] = useState(initial);
  const field = (key: keyof typeof EMPTY) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value }),
  });

  return (
    <form
      className="grid grid-cols-2 gap-2 sm:grid-cols-6"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await onSubmit(form)) setForm({ ...EMPTY, credit_hours: form.credit_hours });
      }}
    >
      <input className="input" placeholder="Code, e.g. CSE-111" aria-label="Course code" required {...field("course_code")} />
      <input className="input sm:col-span-2" placeholder="Course title (optional)" aria-label="Course title" {...field("course_title")} />
      <input className="input" type="number" step="0.5" min="0.5" max="12" aria-label="Credits" required {...field("credit_hours")} />
      <select className="input" aria-label="Grade" required {...field("letter_grade")}>
        <option value="">Grade</option>
        {grades.map((g) => (
          <option key={g.letter} value={g.letter}>
            {g.letter === "F*" ? "F* (not passed)" : `${g.letter} (${g.gp.toFixed(2)})`}
          </option>
        ))}
      </select>
      <select className="input" aria-label="Attempt" {...field("attempt_tag")}>
        <option value="regular">Regular</option>
        <option value="supple">Supple</option>
        <option value="retake">Retake</option>
        <option value="improvement">Improvement</option>
      </select>
      <button type="submit" className="btn-primary sm:col-start-5">
        {submitLabel}
      </button>
      {onCancel && (
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancel
        </button>
      )}
    </form>
  );
}

function SemesterCard({ semester, grades, send }: { semester: Semester; grades: Results["grades"]; send: Send }) {
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <section className="card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">{semester.name}</h2>
        <div className="flex items-center gap-3 text-xs text-slate-600">
          <span>{semester.credits} credits</span>
          <span>
            SGPA <strong className="text-blue-700">{gpa(semester.sgpa)}</strong>
          </span>
          <button
            aria-label={`Delete ${semester.name}`}
            className="p-1 text-slate-400 hover:text-rose-500"
            onClick={() => {
              if (window.confirm(`Delete ${semester.name} and all its courses?`)) {
                send("/api/results/semesters", "DELETE", { name: semester.name });
              }
            }}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <ul className="mb-3 divide-y divide-slate-100">
        {semester.courses.map((c) =>
          editing === c.id ? (
            <li key={c.id} className="py-2">
              <CourseForm
                grades={grades}
                submitLabel="Save"
                initial={{
                  course_code: c.course_code,
                  course_title: c.course_title,
                  credit_hours: String(c.credit_hours ?? ""),
                  letter_grade: c.grade_point === null ? "F*" : c.letter_grade ?? "",
                  attempt_tag: c.attempt_tag,
                }}
                onCancel={() => setEditing(null)}
                onSubmit={async (values) => {
                  const ok = await send(`/api/results/${c.id}`, "PATCH", values);
                  if (ok) setEditing(null);
                  return ok;
                }}
              />
            </li>
          ) : (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0">
                <strong className="text-slate-900">{c.course_code}</strong>{" "}
                <span className="text-slate-500">{c.course_title !== c.course_code && c.course_title}</span>
              </span>
              <span className="flex shrink-0 items-center gap-3 text-xs text-slate-600">
                {c.attempt_tag !== "regular" && <span className="rounded bg-slate-100 px-1.5 py-0.5">{c.attempt_tag.replace("_", " ")}</span>}
                <span>{c.credit_hours ?? "?"} cr</span>
                <strong className={c.grade_point === null ? "text-rose-600" : "text-slate-900"}>
                  {c.grade_point === null ? "F*" : c.letter_grade}
                </strong>
                <button aria-label={`Edit ${c.course_code}`} className="p-1 text-slate-400 hover:text-blue-600" onClick={() => setEditing(c.id)}>
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  aria-label={`Delete ${c.course_code}`}
                  className="p-1 text-slate-400 hover:text-rose-500"
                  onClick={() => {
                    if (window.confirm(`Delete ${c.course_code} from ${semester.name}?`)) send(`/api/results/${c.id}`, "DELETE");
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </span>
            </li>
          )
        )}
      </ul>

      <CourseForm
        grades={grades}
        submitLabel="Add course"
        onSubmit={(values) => send("/api/results", "POST", { ...values, semester_label: semester.name })}
      />
    </section>
  );
}

export default function ResultsPage() {
  const [data, setData] = useState<Results | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/results", { cache: "no-store" });
    if (res.ok) setData(await res.json());
    else setError("Could not load your results.");
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const send: Send = async (url, method, body) => {
    setError(null);
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      setError(json?.error ?? "Not saved. Try again.");
      return false;
    }
    setData(json);
    return true;
  };

  return (
    <AppShell title="Entire Varsity Analytics" subtitle="All-semester courses, grades, CGPA, and performance graphs">
      <div className="space-y-5">
        {error && (
          <p role="alert" className="fixed bottom-20 left-1/2 z-40 -translate-x-1/2 rounded-xl bg-rose-600 px-4 py-2 text-sm text-white shadow lg:bottom-6">
            {error}
          </p>
        )}

        {data && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["CGPA", gpa(data.cgpa)],
              ["Completed credits", String(data.credits)],
              ["Semesters", String(data.semesters.length)],
              ["Courses to clear", String(data.pending.length)],
            ].map(([label, value]) => (
              <div key={label} className="card p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
                <p className="mt-1 text-3xl font-bold text-slate-900">{value}</p>
              </div>
            ))}
          </div>
        )}

        <form
          className="card flex flex-wrap items-center gap-2 p-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await send("/api/results/semesters", "POST", { name })) setName("");
          }}
        >
          <input
            className="input max-w-xs"
            placeholder="Semester, e.g. 1:1 Spring 2025"
            aria-label="New semester name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="btn-primary">
            <Plus className="h-4 w-4" /> Add semester
          </button>
        </form>

        {data?.semesters.map((s) => <SemesterCard key={s.name} semester={s} grades={data.grades} send={send} />)}
        {data && data.semesters.length === 0 && (
          <p className="text-sm text-slate-500">Add your first semester, then add its courses and grades.</p>
        )}
        {data && <ResultsAnalysis data={data} />}
      </div>
    </AppShell>
  );
}
