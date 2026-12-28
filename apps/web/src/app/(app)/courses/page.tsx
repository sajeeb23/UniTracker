"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Plus, RotateCcw } from "lucide-react";
import type { CourseLane, CourseMetrics, CourseType } from "@unitracker/shared";
import { api } from "@/lib/api";
import { CommandGridCard } from "@/components/CommandGridCard";

interface SemesterItem {
  id: string;
  label: string;
  status: string;
  target_gpa: number | null;
  credit_cap: number | null;
}

interface CourseItem {
  id: string;
  semester_id: string;
  code: string;
  title: string;
  credit_hours: number;
  type: CourseType;
  lane: CourseLane;
  is_cleared: boolean;
  metrics: CourseMetrics;
}

export default function CoursesPage() {
  const qc = useQueryClient();
  const [semLabel, setSemLabel] = useState("");
  const [semTarget, setSemTarget] = useState("3.75");
  const [courseForm, setCourseForm] = useState({
    semester_id: "",
    code: "",
    title: "",
    credit_hours: "3",
    type: "theory" as CourseType,
    instructor_name: "",
    target_ca_score: "55",
    classroom_url: "",
  });

  const { data: semesters = [] } = useQuery({
    queryKey: ["semesters"],
    queryFn: () => api.get<SemesterItem[]>("/semesters"),
  });

  const { data: courses = [] } = useQuery({
    queryKey: ["courses"],
    queryFn: () => api.get<CourseItem[]>("/courses"),
  });

  const createSemester = useMutation({
    mutationFn: () =>
      api.post("/semesters", {
        label: semLabel,
        status: "active",
        target_gpa: semTarget ? Number(semTarget) : null,
      }),
    onSuccess: () => {
      setSemLabel("");
      qc.invalidateQueries({ queryKey: ["semesters"] });
    },
  });

  const createCourse = useMutation({
    mutationFn: () =>
      api.post("/courses", {
        ...courseForm,
        semester_id: courseForm.semester_id || semesters[0]?.id,
        credit_hours: Number(courseForm.credit_hours),
        target_ca_score: Number(courseForm.target_ca_score),
        classroom_url: courseForm.classroom_url || null,
      }),
    onSuccess: () => {
      setCourseForm({
        ...courseForm,
        code: "",
        title: "",
        instructor_name: "",
        classroom_url: "",
      });
      qc.invalidateQueries({ queryKey: ["courses"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const clearRecovery = useMutation({
    mutationFn: (id: string) => api.post(`/courses/${id}/mark-cleared`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["courses"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const activeCourses = courses.filter((c) => c.lane === "active");
  const recoveryCourses = courses.filter((c) => c.lane === "recovery");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Semester Planner &amp; Recovery Lane</h1>
        <p className="text-xs text-slate-400">
          Keep active semester 4.00 pacing clean and track Supples / Lab Retakes separately.
        </p>
      </div>

      {/* Create Semester + Add Course Forms */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="card p-5">
          <h2 className="mb-3 text-sm font-bold text-white">1. New Semester</h2>
          <div className="space-y-3">
            <input
              className="input"
              placeholder="e.g., 3.1, 3.2, Thesis"
              value={semLabel}
              onChange={(e) => setSemLabel(e.target.value)}
            />
            <input
              className="input"
              type="number"
              step="0.05"
              placeholder="Target GPA (e.g. 3.75)"
              value={semTarget}
              onChange={(e) => setSemTarget(e.target.value)}
            />
            <button
              onClick={() => createSemester.mutate()}
              disabled={!semLabel.trim() || createSemester.isPending}
              className="btn-primary w-full"
            >
              <Plus className="h-4 w-4" /> Add Semester
            </button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {semesters.map((s) => (
              <span
                key={s.id}
                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200"
              >
                {s.label} {s.target_gpa ? `· ${Number(s.target_gpa).toFixed(2)}` : ""}
              </span>
            ))}
          </div>
        </div>

        <div className="card p-5 lg:col-span-2">
          <h2 className="mb-3 text-sm font-bold text-white">2. Add Course (40/60)</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select
              className="input"
              value={courseForm.semester_id || semesters[0]?.id || ""}
              onChange={(e) => setCourseForm({ ...courseForm, semester_id: e.target.value })}
            >
              {semesters.length === 0 && <option value="">Create a semester first</option>}
              {semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  Semester {s.label}
                </option>
              ))}
            </select>
            <input
              className="input"
              placeholder="Code (e.g., CSE-3101)"
              value={courseForm.code}
              onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })}
            />
            <select
              className="input"
              value={courseForm.type}
              onChange={(e) => setCourseForm({ ...courseForm, type: e.target.value as CourseType })}
            >
              <option value="theory">Theory (Active)</option>
              <option value="lab">Lab (Active)</option>
              <option value="thesis">Thesis (Active)</option>
              <option value="supple">Supple (Recovery Lane)</option>
              <option value="retake">Retake (Recovery Lane)</option>
            </select>
            <input
              className="input sm:col-span-2"
              placeholder="Course Title"
              value={courseForm.title}
              onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })}
            />
            <input
              className="input"
              type="number"
              step="0.5"
              placeholder="Credits (3.0)"
              value={courseForm.credit_hours}
              onChange={(e) => setCourseForm({ ...courseForm, credit_hours: e.target.value })}
            />
            <input
              className="input"
              placeholder="Instructor Name"
              value={courseForm.instructor_name}
              onChange={(e) => setCourseForm({ ...courseForm, instructor_name: e.target.value })}
            />
            <input
              className="input"
              type="number"
              placeholder="Target CA /60 (55)"
              value={courseForm.target_ca_score}
              onChange={(e) => setCourseForm({ ...courseForm, target_ca_score: e.target.value })}
            />
            <button
              onClick={() => createCourse.mutate()}
              disabled={!semesters.length || !courseForm.code || !courseForm.title}
              className="btn-primary"
            >
              <Plus className="h-4 w-4" /> Save Course
            </button>
          </div>
        </div>
      </div>

      {/* Active Courses */}
      <section>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-300">
          Active Semester Courses ({activeCourses.length})
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {activeCourses.map((c) => (
            <CommandGridCard key={c.id} course={c.metrics} />
          ))}
        </div>
      </section>

      {/* Recovery Lane */}
      <section className="card border-amber-500/30 p-5">
        <div className="mb-4 flex items-center gap-2">
          <RotateCcw className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-amber-300">
            Recovery Lane — Supple / Lab Retake Queue ({recoveryCourses.length})
          </h2>
        </div>
        {recoveryCourses.length === 0 ? (
          <p className="text-xs text-slate-400">
            No supple or retake courses queued. Add a course with type Supple or Retake to track clearance separately.
          </p>
        ) : (
          <div className="space-y-2.5">
            {recoveryCourses.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-slate-950/60 px-4 py-3"
              >
                <div>
                  <span className="text-xs font-bold uppercase text-amber-400">
                    {c.code} · {c.type} · {c.credit_hours} CH
                  </span>
                  <p className="text-sm font-semibold text-white">{c.title}</p>
                </div>
                {c.is_cleared ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Cleared
                  </span>
                ) : (
                  <button onClick={() => clearRecovery.mutate(c.id)} className="btn-secondary text-xs">
                    Mark Cleared
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
