"use client";

import React, { useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import type { CourseMetrics } from "@unitracker/shared";
import { useAuth } from "@/app/providers";

const FINAL_PASS_SHARE = 16 / 40;
const DEFAULT_GOALS = [
  { letter: "A+", min_mark: 80 },
  { letter: "A", min_mark: 75 },
  { letter: "A-", min_mark: 70 },
  { letter: "B+", min_mark: 65 },
  { letter: "B", min_mark: 60 },
];

function Row({ course, goals }: { course: CourseMetrics; goals: { letter: string; min_mark: number }[] }) {
  const storageKey = `ut_goal_${course.course_id}`;
  const [goal, setGoal] = useState(() => {
    try {
      return window.localStorage.getItem(storageKey) || goals[0].letter;
    } catch {
      return goals[0].letter;
    }
  });
  const target = goals.find((g) => g.letter === goal) ?? goals[0];
  const minFinal = course.final_weight * FINAL_PASS_SHARE;
  const counted = course.graded_ca_weight > 0;
  // where the 60 ends up if the rest goes like the marks so far
  const pace = Math.min(course.ca_weight, course.projected_ca_pace);
  const needed = Math.max(minFinal, target.min_mark - pace);
  const pct = Math.min(100, (course.earned_ca / Math.max(course.ca_weight, 1)) * 100);
  const gap = pace - course.target_ca_score;

  const choose = (value: string) => {
    setGoal(value);
    try {
      window.localStorage.setItem(storageKey, value);
    } catch {
      // storage blocked: the choice lasts until reload
    }
  };

  return (
    <li>
      <div className="flex items-center justify-between gap-2 text-sm">
        <Link href={`/courses/${course.course_id}`} className="font-semibold text-slate-900 hover:underline">
          {course.code}: {course.title}
        </Link>
        <span className="flex shrink-0 items-center gap-2">
          {counted && (
            <span
              className={clsx(
                "rounded px-1.5 py-0.5 text-[10px] font-bold",
                course.has_estimates ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"
              )}
            >
              {course.has_estimates ? "~Est." : "Confirmed"}
            </span>
          )}
          <strong>
            {course.earned_ca.toFixed(1)}/{course.ca_weight.toFixed(0)}
          </strong>
        </span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-blue-100">
        <div className="h-full rounded-full bg-blue-600" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span>Goal</span>
        <select className="input !w-auto py-0.5 text-xs" aria-label={`Grade goal for ${course.code}`} value={target.letter} onChange={(e) => choose(e.target.value)}>
          {goals.map((g) => (
            <option key={g.letter} value={g.letter}>
              {g.letter}
            </option>
          ))}
        </select>
        <span>
          {!counted
            ? "No marks yet"
            : needed > course.final_weight
              ? "Out of reach at your current rate"
              : `Final: ${needed.toFixed(1)} / ${course.final_weight} at your current rate`}
        </span>
        {counted && (
          <span className="ml-auto">
            {gap >= 0 ? `${gap.toFixed(1)} above` : `${Math.abs(gap).toFixed(1)} short of`} your {course.target_ca_score.toFixed(0)} target
          </span>
        )}
      </div>
    </li>
  );
}

export function Performance({ courses }: { courses: CourseMetrics[] }) {
  const { user } = useAuth();
  const scale = (user?.grading_policy_json as { scale?: { letter: string; min_mark: number }[] } | undefined)?.scale;
  const goals = scale?.filter((g) => g.min_mark >= 40) ?? DEFAULT_GOALS;

  return (
    <section className="card p-5">
      <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-700">Continuous performance (out of 60)</h2>
      {courses.length === 0 ? (
        <p className="text-sm text-slate-500">No courses yet.</p>
      ) : (
        <ul className="space-y-4">
          {courses.map((c) => (
            <Row key={c.course_id} course={c} goals={goals.length ? goals : DEFAULT_GOALS} />
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-slate-500">
        ~Est. includes your own expected marks or attendance estimated from your log. The final needs at least 16 of 40 to pass.
      </p>
    </section>
  );
}
