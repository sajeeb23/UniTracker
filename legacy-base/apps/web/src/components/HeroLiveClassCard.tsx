"use client";

import React from "react";
import { AlertTriangle, ExternalLink, MapPin, Radio, Video } from "lucide-react";
import clsx from "clsx";
import { formatCountdown, type HeroClassInfo } from "@unitracker/shared";

export function HeroLiveClassCard({ hero }: { hero: HeroClassInfo | null }) {
  if (!hero) {
    return (
      <div className="card p-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Live / Next Class</p>
        <p className="mt-2 text-lg font-semibold text-slate-800">No upcoming routine slots scheduled</p>
        <p className="mt-1 text-sm text-slate-500">
          Add your weekday online lectures and weekend physical labs in Routine &amp; Meet to activate Join Class alerts.
        </p>
      </div>
    );
  }

  return (
    <div
      className={clsx(
        "relative overflow-hidden rounded-2xl border p-6 transition",
        hero.is_live
          ? "border-rose-200 bg-gradient-to-br from-rose-50 via-white to-white shadow-lg shadow-rose-100"
          : hero.is_urgent
          ? "border-amber-200 bg-gradient-to-br from-amber-50 via-white to-white"
          : "border-blue-200 bg-gradient-to-br from-blue-50 via-white to-white"
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                hero.is_live
                  ? "bg-rose-100 text-rose-700 ring-1 ring-rose-200"
                  : hero.is_urgent
                  ? "bg-amber-100 text-amber-700 ring-1 ring-amber-200"
                  : "bg-blue-100 text-blue-700"
              )}
            >
              <Radio className={clsx("h-3 w-3", hero.is_live && "animate-pulse")} />
              {hero.is_live ? "LIVE NOW" : formatCountdown(hero.minutes_until_start)}
            </span>
            <span
              className={clsx(
                "rounded-full px-2.5 py-0.5 text-xs font-medium",
                hero.is_lab
                  ? "bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200"
                  : "bg-blue-100 text-blue-700 ring-1 ring-blue-200"
              )}
            >
              {hero.badge}
            </span>
            {hero.link_stale && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                <AlertTriangle className="h-3 w-3" /> Link not verified &gt;14d
              </span>
            )}
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              {hero.course_code} · {hero.course_title}
            </h2>
            <p className="mt-1 text-sm text-slate-700">
              {hero.class_date} · {hero.start_time}–{hero.end_time}
              {hero.instructor_name ? ` · ${hero.instructor_name}` : ""}
            </p>
            {hero.room_location && (
              <p className="mt-1 inline-flex items-center gap-1 text-xs text-emerald-700">
                <MapPin className="h-3.5 w-3.5" /> {hero.room_location}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hero.meet_url && (
            <a
              href={hero.meet_url}
              target="_blank"
              rel="noreferrer"
              className={clsx(
                "inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-slate-900 shadow transition",
                hero.is_live
                  ? "bg-rose-500 hover:bg-rose-400"
                  : hero.is_urgent
                  ? "bg-amber-500 text-white hover:bg-amber-600"
                  : "bg-blue-600 hover:bg-blue-700"
              )}
            >
              <Video className="h-4 w-4" /> Join Meet
            </a>
          )}
          {hero.backup_url && (
            <a
              href={hero.backup_url}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary py-3"
            >
              <ExternalLink className="h-4 w-4" /> Backup Link
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
