"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  CalendarClock,
  Inbox,
  LayoutDashboard,
  LogOut,
  Settings,
  ShieldAlert,
  Users,
} from "lucide-react";
import clsx from "clsx";
import type { DashboardPayload } from "@unitracker/shared";
import { useAuth } from "@/app/providers";
import { AlarmWatcher } from "@/components/AlarmWatcher";
import { api } from "@/lib/api";

const NAV_ITEMS = [
  { href: "/", label: "Today", icon: LayoutDashboard },
  { href: "/routine", label: "Routine & Meet", icon: CalendarClock },
  { href: "/courses", label: "Courses & Recovery", icon: BookOpen },
  { href: "/notices", label: "Notice Inbox", icon: Inbox },
  { href: "/batch", label: "Batch Share", icon: Users },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, demo, noLogin, logout } = useAuth();

  const { data: dashboard } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.get<DashboardPayload>("/dashboard"),
    staleTime: 30_000,
  });

  const activeCourses = dashboard?.command_grid ?? [];
  const activeCredits = activeCourses.reduce((sum, c) => sum + c.credit_hours, 0);
  const atRiskCount = dashboard?.at_risk_count ?? 0;
  const avgCaPct =
    activeCourses.length > 0
      ? Math.round(
          (activeCourses.reduce((sum, c) => sum + c.earned_ca / Math.max(c.ca_weight, 1), 0) /
            activeCourses.length) *
            100
        )
      : null;

  const cgpa = dashboard?.cgpa_summary;
  const recoveryCount = (dashboard?.recovery_queue ?? []).filter((c) => !c.is_cleared).length;

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <div className="flex min-h-screen bg-blue-50 text-slate-800">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-blue-100 bg-white p-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto">
        <div className="mb-5 flex items-center gap-2.5 px-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-100 text-blue-600">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight">UniTracker</p>
            <p className="text-[11px] text-slate-500">40/60 Command Center</p>
          </div>
        </div>

        <nav className="space-y-1">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={clsx(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
                  active
                    ? "bg-blue-100 text-blue-700 ring-1 ring-blue-200"
                    : "text-slate-500 hover:bg-blue-50 hover:text-slate-800"
                )}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            );
          })}
        </nav>

        {/* Separate Analytics: Current Semester vs Entire Varsity */}
        <div className="mt-4 space-y-2.5">
          <Link
            href="/analytics/semester"
            className={clsx(
              "block rounded-xl border p-3 transition",
              pathname.startsWith("/analytics/semester")
                ? "border-blue-300 bg-blue-100/80 ring-1 ring-blue-200"
                : "border-blue-100 bg-blue-50/50 hover:border-blue-200 hover:bg-blue-50"
            )}
          >
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Current Semester
              </p>
              <span
                className={clsx(
                  "rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                  atRiskCount > 0 ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700"
                )}
              >
                {atRiskCount > 0 ? `${atRiskCount} at risk` : "On track"}
              </span>
            </div>
            <div className="mt-1.5 flex items-baseline justify-between text-xs">
              <span className="font-semibold text-slate-800">
                {activeCourses.length} {activeCourses.length === 1 ? "course" : "courses"} · {activeCredits} cr
              </span>
              <span className="font-bold text-blue-700">
                {avgCaPct != null ? `${avgCaPct}% CA` : "—"}
              </span>
            </div>
            <p className="mt-1 text-[10px] font-medium text-blue-600">Open semester analytics →</p>
          </Link>

          <Link
            href="/analytics/varsity"
            className={clsx(
              "block rounded-xl border p-3 transition",
              pathname.startsWith("/analytics/varsity")
                ? "border-blue-300 bg-blue-100/80 ring-1 ring-blue-200"
                : "border-slate-200/80 bg-slate-50/60 hover:border-blue-200 hover:bg-blue-50/40"
            )}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Entire Varsity
            </p>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-lg font-extrabold text-slate-900">
                {cgpa?.effective_cgpa != null ? cgpa.effective_cgpa.toFixed(2) : "—"}
                <span className="ml-1 text-[10px] font-medium text-slate-500">CGPA</span>
              </span>
              <span className="text-[11px] text-slate-600">
                {cgpa?.effective_credits != null ? `${cgpa.effective_credits} cr` : "— cr"}
                {recoveryCount > 0 ? ` · ${recoveryCount} retake` : ""}
              </span>
            </div>
            <p className="mt-1 text-[10px] font-medium text-blue-600">Open varsity analytics →</p>
          </Link>
        </div>

        {!noLogin && (
          <div className="mt-auto pt-4">
            <div className="rounded-xl border border-blue-100 bg-white p-3">
            <p className="truncate text-xs font-semibold text-slate-800">{user?.full_name}</p>
            <p className="truncate text-[11px] text-slate-500">
              ID: {user?.student_id} · {user?.timezone}
            </p>
            <button
              onClick={handleLogout}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-blue-100 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-blue-50"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <main className="flex-1 pb-24 lg:pb-10">
        {demo && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
            <span>
              <strong>Demo Mode</strong> — viewing sample 40/60 evening-batch data (no backend running yet).
            </span>
            <button onClick={handleLogout} className="font-semibold underline hover:text-slate-900">
              Exit Demo
            </button>
          </div>
        )}
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          <AlarmWatcher />
          {children}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around border-t border-blue-100 bg-white px-2 py-2 backdrop-blur lg:hidden">
        {NAV_ITEMS.slice(0, 5).map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={clsx(
                "flex flex-col items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-medium",
                active ? "text-blue-600" : "text-slate-500"
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{label.split(" ")[0]}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
