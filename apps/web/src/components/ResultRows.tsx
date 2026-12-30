"use client";

import React, { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface ResultRow {
  id: string;
  semester_label: string;
  course_code: string;
  course_title: string;
  credit_hours: number | null;
  raw_status_marker: string | null;
  attempt_tag: string;
  letter_grade: string | null;
  grade_point: number | null;
  is_included_in_cgpa: boolean;
  is_duplicate_suppressed: boolean;
}

const GRADES = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "D", "F"];
const EMPTY = { semester_label: "", course_code: "", course_title: "", credit_hours: "3", letter_grade: "A" };

/** GPA of the counted rows, cut (not rounded) to two decimals like the university does. */
function semesterGpa(rows: ResultRow[]) {
  let credits = 0;
  let points = 0;
  for (const r of rows) {
    if (!r.is_included_in_cgpa || r.credit_hours == null || r.grade_point == null) continue;
    credits += Number(r.credit_hours);
    points += Number(r.credit_hours) * Number(r.grade_point);
  }
  if (!credits) return "—";
  return (Math.floor((points / credits) * 100 + 1e-6) / 100).toFixed(2);
}

export function ResultRows({ snapshotId, records }: { snapshotId: string; records: ResultRow[] }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const base = `/transcripts/snapshots/${snapshotId}/records`;
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["snapshot", snapshotId] });
    qc.invalidateQueries({ queryKey: ["cgpa-summary"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string; letter_grade?: string; credit_hours?: number }) =>
      api.patch(`${base}/${id}`, body),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: (id: string) => api.del(`${base}/${id}`), onSuccess: refresh });
  const add = useMutation({
    mutationFn: () => api.post(base, { ...form, credit_hours: Number(form.credit_hours) }),
    onSuccess: () => {
      setForm({ ...EMPTY, semester_label: form.semester_label });
      refresh();
    },
  });

  const semesters = [...new Set(records.map((r) => r.semester_label))];
  const error = update.error ?? remove.error ?? add.error;

  return (
    <div className="space-y-4">
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error.message}</p>}

      {semesters.map((sem) => {
        const rows = records.filter((r) => r.semester_label === sem);
        return (
          <div key={sem} className="card overflow-x-auto">
            <div className="flex justify-between border-b border-blue-100 px-4 py-3 text-sm font-bold text-slate-900">
              <span>{sem}</span>
              <span>GPA {semesterGpa(rows)}</span>
            </div>
            <table className="w-full min-w-[640px] text-left text-xs">
              <tbody className="divide-y divide-blue-50">
                {rows.map((r) => (
                  <tr key={r.id} className={r.is_duplicate_suppressed ? "opacity-50" : ""}>
                    <td className="w-24 px-4 py-2 font-semibold text-slate-900">{r.course_code}</td>
                    <td className="px-4 py-2">
                      {r.course_title}
                      {r.raw_status_marker && r.raw_status_marker !== "Regular" && (
                        <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-700">
                          {r.raw_status_marker}
                        </span>
                      )}
                      {!r.is_included_in_cgpa && <span className="ml-2 text-[10px] text-slate-400">not counted</span>}
                    </td>
                    <td className="w-24 px-2 py-2">
                      <input
                        key={`${r.id}-${r.credit_hours}`}
                        type="number"
                        step="0.5"
                        min="0"
                        aria-label={`Credits for ${r.course_code}`}
                        className="input px-2 py-1 text-xs"
                        placeholder="Credit"
                        defaultValue={r.credit_hours == null ? "" : Number(r.credit_hours)}
                        onBlur={(e) => {
                          const value = Number(e.target.value);
                          if (e.target.value && value !== Number(r.credit_hours)) {
                            update.mutate({ id: r.id, credit_hours: value });
                          }
                        }}
                      />
                    </td>
                    <td className="w-24 px-2 py-2">
                      <select
                        aria-label={`Grade for ${r.course_code}`}
                        className="input px-2 py-1 text-xs"
                        value={r.letter_grade ?? ""}
                        onChange={(e) => update.mutate({ id: r.id, letter_grade: e.target.value })}
                      >
                        <option value="" disabled>
                          —
                        </option>
                        {GRADES.map((g) => (
                          <option key={g}>{g}</option>
                        ))}
                      </select>
                    </td>
                    <td className="w-20 px-4 py-2 text-right">
                      <button className="text-rose-600 hover:underline" onClick={() => remove.mutate(r.id)}>
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}

      <form
        className="card grid grid-cols-2 gap-3 p-4 sm:grid-cols-6"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <h2 className="col-span-2 text-sm font-bold text-slate-900 sm:col-span-6">Add a course</h2>
        <input
          className="input"
          required
          placeholder="Semester, e.g. 1:1 Spring 2025"
          list="semester-names"
          value={form.semester_label}
          onChange={(e) => setForm({ ...form, semester_label: e.target.value })}
        />
        <datalist id="semester-names">
          {semesters.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <input
          className="input"
          required
          placeholder="Code, e.g. CSE-125"
          value={form.course_code}
          onChange={(e) => setForm({ ...form, course_code: e.target.value })}
        />
        <input
          className="input"
          placeholder="Title"
          value={form.course_title}
          onChange={(e) => setForm({ ...form, course_title: e.target.value })}
        />
        <input
          className="input"
          required
          type="number"
          step="0.5"
          min="0.5"
          aria-label="Credits"
          value={form.credit_hours}
          onChange={(e) => setForm({ ...form, credit_hours: e.target.value })}
        />
        <select
          className="input"
          aria-label="Grade"
          value={form.letter_grade}
          onChange={(e) => setForm({ ...form, letter_grade: e.target.value })}
        >
          {GRADES.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <button type="submit" className="btn-primary" disabled={add.isPending}>
          Add
        </button>
      </form>
    </div>
  );
}
