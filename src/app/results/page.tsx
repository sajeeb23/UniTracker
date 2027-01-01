"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { gpa, ResultsAnalysis, type Results, type Semester } from "@/components/ResultsAnalysis";

type Send = (url: string, method: string, body?: unknown) => Promise<boolean>;

function SemesterCard({ semester, send }: { semester: Semester; send: Send }) {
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

      <ul className="divide-y divide-slate-100">
        {semester.courses.map((c) => (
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
        ))}
      </ul>
    </section>
  );
}

export default function ResultsPage() {
  const [data, setData] = useState<Results | null>(null);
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

        {data?.semesters.map((s) => <SemesterCard key={s.name} semester={s} send={send} />)}
        {data && data.semesters.length === 0 && (
          <p className="text-sm text-slate-500">
            No archived semester records yet. End and archive a semester from Current Semester Analytics to add its grades here.
          </p>
        )}
        {data && <ResultsAnalysis data={data} />}
      </div>
    </AppShell>
  );
}
