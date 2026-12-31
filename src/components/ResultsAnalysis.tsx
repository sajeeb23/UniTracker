"use client";

import React from "react";

export interface Course {
  id: string;
  course_code: string;
  course_title: string;
  credit_hours: number | null;
  letter_grade: string | null;
  grade_point: number | null;
  attempt_tag: string;
  semester_label: string;
}

export interface Semester {
  name: string;
  courses: Course[];
  sgpa: number | null;
  cgpa: number | null;
  credits: number;
  points: number;
  not_passed: number;
}

export interface Results {
  semesters: Semester[];
  cgpa: number | null;
  credits: number;
  points: number;
  pending: Course[];
  grades: { letter: string; gp: number }[];
  target_cgpa: number | null;
}

export const gpa = (value: number | null) => (value === null ? "—" : value.toFixed(2));

function Bars({ items, max }: { items: { label: string; value: number | null; text: string }[]; max: number }) {
  return (
    <div className="flex h-44 items-end gap-3 overflow-x-auto pt-2">
      {items.map((item) => (
        <div key={item.label} className="flex min-w-[44px] flex-1 flex-col items-center gap-1">
          <span className="text-xs font-bold text-blue-700">{item.text}</span>
          <div className="flex h-28 w-full max-w-[48px] items-end rounded-t-lg bg-slate-100">
            <div className="w-full rounded-t-lg bg-blue-600" style={{ height: `${((item.value ?? 0) / max) * 100}%` }} />
          </div>
          <span className="w-full truncate text-center text-[10px] text-slate-500" title={item.label}>
            {item.label}
          </span>
        </div>
      ))}
    </div>
  );
}

export function CgpaTrend({ semesters, target }: { semesters: Semester[]; target: number | null }) {
  const points = semesters.filter((s) => s.cgpa !== null);
  const x = (i: number) => (points.length === 1 ? 160 : 20 + (i * 280) / (points.length - 1));
  const y = (value: number) => 130 - (value / 4) * 110;

  return (
    <svg viewBox="0 0 320 150" className="h-44 w-full" role="img" aria-label="CGPA after each semester">
      {[0, 1, 2, 3, 4].map((v) => (
        <g key={v}>
          <line x1="16" x2="310" y1={y(v)} y2={y(v)} stroke="#e2e8f0" />
          <text x="2" y={y(v) + 3} fontSize="9" fill="#94a3b8">
            {v}
          </text>
        </g>
      ))}
      {target !== null && <line x1="16" x2="310" y1={y(target)} y2={y(target)} stroke="#f59e0b" strokeDasharray="4 3" />}
      <polyline fill="none" stroke="#2563eb" strokeWidth="2" points={points.map((s, i) => `${x(i)},${y(s.cgpa!)}`).join(" ")} />
      {points.map((s, i) => (
        <g key={s.name}>
          <circle cx={x(i)} cy={y(s.cgpa!)} r="3" fill="#2563eb" />
          <text x={x(i)} y={y(s.cgpa!) - 7} fontSize="9" textAnchor="middle" fill="#1e3a8a">
            {s.cgpa!.toFixed(2)}
          </text>
          <text x={x(i)} y="145" fontSize="8" textAnchor="middle" fill="#64748b">
            {s.name.split(" ")[0]}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function ResultsAnalysis({ data }: { data: Results }) {
  const graded = data.semesters.filter((s) => s.sgpa !== null);
  if (graded.length === 0) return null;
  const best = graded.reduce((a, b) => (b.sgpa! > a.sgpa! ? b : a));
  const worst = graded.reduce((a, b) => (b.sgpa! < a.sgpa! ? b : a));
  const change = graded.length > 1 ? graded[graded.length - 1].sgpa! - graded[graded.length - 2].sgpa! : null;
  const all = data.semesters.flatMap((s) => s.courses);
  const distribution = data.grades.map((g) => ({
    label: g.letter,
    value: all.filter((c) => (c.grade_point === null ? "F*" : c.letter_grade) === g.letter).length,
  })).filter((d) => d.value > 0);
  const most = Math.max(1, ...distribution.map((d) => d.value));
  const weak = all.filter((c) => c.grade_point !== null && c.grade_point <= 2.5);

  return (
    <>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-2 text-sm font-semibold text-slate-900">Semester GPA</h2>
          <Bars max={4} items={graded.map((s) => ({ label: s.name, value: s.sgpa, text: gpa(s.sgpa) }))} />
        </section>
        <section className="card p-5">
          <h2 className="mb-2 text-sm font-semibold text-slate-900">CGPA over time</h2>
          <CgpaTrend semesters={data.semesters} target={data.target_cgpa} />
          {data.target_cgpa !== null && <p className="text-[11px] text-slate-500">Dashed line: your target {data.target_cgpa.toFixed(2)}</p>}
        </section>
        <section className="card p-5">
          <h2 className="mb-2 text-sm font-semibold text-slate-900">Grades you got</h2>
          <Bars max={most} items={distribution.map((d) => ({ ...d, text: String(d.value) }))} />
        </section>
        <section className="card p-5 text-sm text-slate-700">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">What this shows</h2>
          <ul className="space-y-2">
            <li>
              Best semester: <strong>{best.name}</strong> ({gpa(best.sgpa)})
            </li>
            <li>
              Lowest semester: <strong>{worst.name}</strong> ({gpa(worst.sgpa)})
            </li>
            {change !== null && (
              <li>
                Latest semester: <strong>{change >= 0 ? "up" : "down"} {Math.abs(change).toFixed(2)}</strong> from the one before
              </li>
            )}
            <li>
              Still to clear: <strong>{data.pending.length ? data.pending.map((c) => c.course_code).join(", ") : "none"}</strong>
            </li>
            <li>
              Low grades (2.50 or less): <strong>{weak.length ? weak.map((c) => `${c.course_code} ${c.letter_grade}`).join(", ") : "none"}</strong>
            </li>
          </ul>
        </section>
      </div>

      <section className="card overflow-x-auto p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Semester summary</h2>
        <table className="w-full text-left text-xs">
          <thead className="text-slate-500">
            <tr>
              {["Semester", "Courses", "Credits", "Not passed", "Points", "SGPA", "CGPA"].map((h) => (
                <th key={h} className="py-2 pr-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-800">
            {data.semesters.map((s) => (
              <tr key={s.name}>
                <td className="py-2 pr-3">{s.name}</td>
                <td className="pr-3">{s.courses.length}</td>
                <td className="pr-3">{s.credits}</td>
                <td className="pr-3">{s.not_passed}</td>
                <td className="pr-3">{s.points}</td>
                <td className="pr-3 font-semibold">{gpa(s.sgpa)}</td>
                <td className="font-semibold">{gpa(s.cgpa)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
