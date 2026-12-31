"use client";

import React, { useEffect, useState } from "react";

interface ArchivedCourse {
  id: string;
  code: string;
  title: string;
  credit_hours: number;
  earned_ca: number;
  ca_weight: number;
  attended: number;
  missed: number;
  assessments: { id: string; title: string; category: string; raw_score: number | null; max_score: number }[];
}

interface ArchivedSemester {
  id: string;
  name: string;
  status: string;
  is_archived: boolean;
  courses: ArchivedCourse[];
}

/** Read-only view of past semesters and archived courses, with restore. `version` triggers a reload. */
export function ArchivedSection({ version, onRestored }: { version: unknown; onRestored: () => Promise<void> | void }) {
  const [semesters, setSemesters] = useState<ArchivedSemester[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    fetch("/api/archive", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setSemesters(d.semesters || []))
      .catch(() => {});
  }, [version]);

  const restore = async (url: string, body: object) => {
    await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    await onRestored();
  };

  if (semesters.length === 0) return null;

  return (
    <section className="card p-5">
      <button onClick={() => setOpen(!open)} className="text-sm font-semibold text-slate-900">
        {open ? "▾" : "▸"} Past / Archived
      </button>
      {open && (
        <div className="mt-3 space-y-4">
          {semesters.map((s) => (
            <div key={s.id}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-700">
                  {s.name} {s.is_archived ? "· past semester" : ""}
                </h3>
                {s.is_archived && (
                  <button
                    onClick={() =>
                      restore(`/api/semesters/${s.id}`, {
                        is_archived: false,
                        ...(s.status === "archived" ? { status: "completed" } : {}),
                      })
                    }
                    className="btn-secondary py-1 text-xs"
                  >
                    Restore semester
                  </button>
                )}
              </div>
              <div className="mt-1 divide-y divide-slate-100">
                {s.courses.map((c) => (
                  <div key={c.id} className="flex items-start justify-between gap-2 py-2">
                    <details className="min-w-0 text-xs text-slate-600">
                      <summary className="cursor-pointer">
                        <span className="font-semibold text-slate-900">{c.code}</span> · {c.title} · {c.credit_hours} CH
                      </summary>
                      <p className="mt-1">
                        Marks {Math.round(c.earned_ca * 100) / 100} / {c.ca_weight} · Attended {c.attended}, missed {c.missed}
                      </p>
                      {c.assessments.map((a) => (
                        <p key={a.id}>
                          {a.category}: {a.title} ({a.raw_score ?? "—"} / {a.max_score})
                        </p>
                      ))}
                    </details>
                    {!s.is_archived && (
                      <button onClick={() => restore(`/api/courses/${c.id}`, { is_archived: false })} className="btn-secondary py-1 text-xs">
                        Restore
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
