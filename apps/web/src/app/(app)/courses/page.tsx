"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Plus, RotateCcw } from "lucide-react";
import type { CourseLane, CourseMetrics, CourseType } from "@unitracker/shared";
import { api } from "@/lib/api";
import { CommandGridCard, type CourseAssessmentItem } from "@/components/CommandGridCard";

interface SemesterItem {
  id: string;
  label: string;
  status: string;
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
  const [showAddForms, setShowAddForms] = useState(false);
  const [showAddAssessment, setShowAddAssessment] = useState(false);
  const [semLabel, setSemLabel] = useState("");
  const [assForm, setAssForm] = useState({
    course_id: "",
    category: "ct",
    title: "",
    max_score: "20",
    weight: "10",
    predicted_score: "",
    raw_score: "",
  });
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

  const { data: assessments = [] } = useQuery({
    queryKey: ["assessments"],
    queryFn: () => api.get<CourseAssessmentItem[]>("/assessments"),
  });

  const createSemester = useMutation({
    mutationFn: () =>
      api.post("/semesters", {
        label: semLabel,
        status: "active",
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

  const createAssessment = useMutation({
    mutationFn: () =>
      api.post("/assessments", {
        course_id: assForm.course_id || activeCourses[0]?.id,
        category: assForm.category,
        title: assForm.title.trim(),
        max_score: Number(assForm.max_score),
        weight: Number(assForm.weight),
        predicted_score: assForm.predicted_score !== "" ? Number(assForm.predicted_score) : null,
        raw_score: assForm.raw_score !== "" ? Number(assForm.raw_score) : null,
      }),
    onSuccess: () => {
      setAssForm({
        ...assForm,
        title: "",
        predicted_score: "",
        raw_score: "",
      });
      setShowAddAssessment(false);
      qc.invalidateQueries({ queryKey: ["assessments"] });
      qc.invalidateQueries({ queryKey: ["courses"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const activeCourses = courses.filter((c) => c.lane === "active");
  const recoveryCourses = courses.filter((c) => c.lane === "recovery");

  const getAttMarks = (c: CourseItem) => (c.metrics.attendance.attendance_pct / 100) * 10;

  const getFinal = (c: CourseItem) =>
    getAttMarks(c) +
    assessments
      .filter((a) => a.course_id === c.id && a.raw_score != null && a.max_score > 0)
      .reduce((s, a) => s + ((a.raw_score ?? 0) / a.max_score) * a.weight, 0);

  const getApprox = (c: CourseItem) =>
    getAttMarks(c) +
    assessments
      .filter((a) => a.course_id === c.id && a.max_score > 0)
      .reduce((s, a) => {
        if (a.raw_score != null) return s + (a.raw_score / a.max_score) * a.weight;
        if (a.predicted_score != null) return s + (a.predicted_score / a.max_score) * a.weight;
        return s;
      }, 0);

  const avgFinal =
    activeCourses.length > 0
      ? activeCourses.reduce((s, c) => s + getFinal(c), 0) / activeCourses.length
      : 0;
  const avgExpected =
    activeCourses.length > 0
      ? activeCourses.reduce((s, c) => s + getApprox(c), 0) / activeCourses.length
      : 0;
  const coursesWithMarks = activeCourses.filter((c) =>
    assessments.some((a) => a.course_id === c.id && (a.raw_score != null || a.predicted_score != null))
  );
  const behindCourses = coursesWithMarks.filter((c) => getApprox(c) < c.metrics.target_ca_score);
  const onTrackCount = coursesWithMarks.length - behindCourses.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Courses &amp; Recovery</h1>
          <p className="text-xs text-slate-500">
            Track CT, assignment, and quiz performance with approximate and final marks, plus auto-counted attendance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddAssessment((v) => !v)}
            className="btn-secondary text-xs"
          >
            <Plus className="h-4 w-4" /> {showAddAssessment ? "Close Assessment" : "Add Assessment"}
          </button>
          <button
            type="button"
            onClick={() => setShowAddForms((v) => !v)}
            className="btn-primary text-xs"
          >
            <Plus className="h-4 w-4" /> {showAddForms ? "Close" : "Add Semester / Course"}
          </button>
        </div>
      </div>

      {/* Add Assessment (CT / Assignment / Quiz with Predicted & Final Marks) */}
      {showAddAssessment && (
        <div className="card p-5">
          <h2 className="mb-3 text-sm font-bold text-slate-900">Add Assessment (CT, Assignment, Quiz)</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select
              className="input"
              value={assForm.course_id || activeCourses[0]?.id || ""}
              onChange={(e) => setAssForm({ ...assForm, course_id: e.target.value })}
            >
              {activeCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.title}
                </option>
              ))}
            </select>
            <select
              className="input"
              value={assForm.category}
              onChange={(e) => setAssForm({ ...assForm, category: e.target.value })}
            >
              <option value="ct">CT</option>
              <option value="assignment">Assignment</option>
              <option value="quiz">Quiz</option>
              <option value="lab_report">Lab Report</option>
              <option value="presentation">Presentation</option>
            </select>
            <input
              className="input"
              placeholder="Title (e.g. CT-1)"
              value={assForm.title}
              onChange={(e) => setAssForm({ ...assForm, title: e.target.value })}
            />
            <input
              type="number"
              className="input"
              placeholder="Total Marks (e.g. 20)"
              value={assForm.max_score}
              onChange={(e) => setAssForm({ ...assForm, max_score: e.target.value })}
            />
            <input
              type="number"
              className="input"
              placeholder="Weight out of 60 (e.g. 10)"
              value={assForm.weight}
              onChange={(e) => setAssForm({ ...assForm, weight: e.target.value })}
            />
            <input
              type="number"
              step="0.5"
              className="input"
              placeholder="Predicted Marks (e.g. 16)"
              value={assForm.predicted_score}
              onChange={(e) => setAssForm({ ...assForm, predicted_score: e.target.value })}
            />
            <input
              type="number"
              step="0.5"
              className="input"
              placeholder="Final Marks (optional, after result)"
              value={assForm.raw_score}
              onChange={(e) => setAssForm({ ...assForm, raw_score: e.target.value })}
            />
            <button
              onClick={() => createAssessment.mutate()}
              disabled={!assForm.title.trim() || !activeCourses.length || createAssessment.isPending}
              className="btn-primary sm:col-span-2"
            >
              <Plus className="h-4 w-4" /> Save Assessment
            </button>
          </div>
        </div>
      )}

      {/* Brief Expected-Marks Summary */}
      {activeCourses.length > 0 && (
        <div className="card border-blue-200 bg-blue-50/50 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
            What&apos;s Happening With Your Semester
          </p>
          <p className="mt-1 text-sm text-slate-800">
            {coursesWithMarks.length === 0 ? (
              <>No assessment marks logged yet. Click <strong>Add Assessment</strong> to enter your CT, assignment, or quiz marks and predicted scores.</>
            ) : (
              <>
                <strong>{onTrackCount} of {coursesWithMarks.length}</strong> assessed courses are on track (average{" "}
                <strong>~{avgExpected.toFixed(1)}/60</strong> approximate vs. <strong>{avgFinal.toFixed(1)}/60</strong> final marks).
                {behindCourses.length > 0
                  ? ` Watch ${behindCourses.map((c) => c.code).join(", ")} — currently below target.`
                  : " All assessed courses are meeting their targets."}
              </>
            )}
          </p>
        </div>
      )}

      {/* Create Semester + Add Course Forms */}
      {showAddForms && (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="card p-5">
          <h2 className="mb-3 text-sm font-bold text-slate-900">1. New Semester</h2>
          <div className="space-y-3">
            <input
              className="input"
              placeholder="e.g., 3.1, 3.2, Thesis"
              value={semLabel}
              onChange={(e) => setSemLabel(e.target.value)}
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
                className="rounded-lg border border-blue-100 bg-blue-50 px-2.5 py-1 text-xs font-medium text-slate-800"
              >
                {s.label}
              </span>
            ))}
          </div>
        </div>

        <div className="card p-5 lg:col-span-2">
          <h2 className="mb-3 text-sm font-bold text-slate-900">2. Add Course (40/60)</h2>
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
      )}

      {/* Active Courses */}
      <section>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-700">
          Active Semester Courses ({activeCourses.length})
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {activeCourses.map((c) => (
            <CommandGridCard
              key={c.id}
              course={c.metrics}
              assessments={assessments.filter((a) => a.course_id === c.id)}
            />
          ))}
        </div>
      </section>

      {/* Recovery Lane */}
      <section className="card border-amber-200 p-5">
        <div className="mb-4 flex items-center gap-2">
          <RotateCcw className="h-4 w-4 text-amber-600" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-amber-700">
            Recovery Lane — Supple / Lab Retake Queue ({recoveryCourses.length})
          </h2>
        </div>
        {recoveryCourses.length === 0 ? (
          <p className="text-xs text-slate-500">
            No supple or retake courses queued. Add a course with type Supple or Retake to track clearance separately.
          </p>
        ) : (
          <div className="space-y-2.5">
            {recoveryCourses.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white px-4 py-3"
              >
                <div>
                  <span className="text-xs font-bold uppercase text-amber-600">
                    {c.code} · {c.type} · {c.credit_hours} CH
                  </span>
                  <p className="text-sm font-semibold text-slate-900">{c.title}</p>
                </div>
                {c.is_cleared ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">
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
