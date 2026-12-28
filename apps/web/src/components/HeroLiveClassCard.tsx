"use client";

import React from "react";
import { AlertTriangle, ExternalLink, MapPin, Radio, Video } from "lucide-react";
import clsx from "clsx";
import { formatCountdown, type HeroClassInfo } from "@unitracker/shared";

export function HeroLiveClassCard({ hero }: { hero: HeroClassInfo | null }) {
  if (!hero) {
    return (
      <div className="card p-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Live / Next Class</p>
        <p className="mt-2 text-lg font-semibold text-slate-200">No upcoming routine slots scheduled</p>
        <p className="mt-1 text-sm text-slate-400">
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
          ? "border-rose-500/60 bg-gradient-to-br from-rose-950/70 via-slate-900 to-slate-950 shadow-lg shadow-rose-950/30"
          : hero.is_urgent
          ? "border-amber-500/60 bg-gradient-to-br from-amber-950/60 via-slate-900 to-slate-950"
          : "border-indigo-500/30 bg-gradient-to-br from-indigo-950/40 via-slate-900 to-slate-950"
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                hero.is_live
                  ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40"
                  : hero.is_urgent
                  ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                  : "bg-indigo-500/20 text-indigo-300"
              )}
            >
              <Radio className={clsx("h-3 w-3", hero.is_live && "animate-pulse")} />
              {hero.is_live ? "LIVE NOW" : formatCountdown(hero.minutes_until_start)}
            </span>
            <span
              className={clsx(
                "rounded-full px-2.5 py-0.5 text-xs font-medium",
                hero.is_lab
                  ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                  : "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30"
              )}
            >
              {hero.badge}
            </span>
            {hero.link_stale && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                <AlertTriangle className="h-3 w-3" /> Link not verified &gt;14d
              </span>
            )}
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight text-white">
              {hero.course_code} · {hero.course_title}
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              {hero.class_date} · {hero.start_time}–{hero.end_time}
              {hero.instructor_name ? ` · ${hero.instructor_name}` : ""}
            </p>
            {hero.room_location && (
              <p className="mt-1 inline-flex items-center gap-1 text-xs text-emerald-300">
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
                "inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white shadow transition",
                hero.is_live
                  ? "bg-rose-500 hover:bg-rose-400"
                  : hero.is_urgent
                  ? "bg-amber-500 text-slate-950 hover:bg-amber-400"
                  : "bg-indigo-500 hover:bg-indigo-400"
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
