"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  CalendarClock,
  FileText,
  Inbox,
  LayoutDashboard,
  LogOut,
  Settings,
  ShieldAlert,
  Users,
} from "lucide-react";
import clsx from "clsx";
import { useAuth } from "@/app/providers";
import { AlarmWatcher } from "@/components/AlarmWatcher";

const NAV_ITEMS = [
  { href: "/", label: "Today", icon: LayoutDashboard },
  { href: "/routine", label: "Routine & Meet", icon: CalendarClock },
  { href: "/courses", label: "Courses & Recovery", icon: BookOpen },
  { href: "/notices", label: "Notice Inbox", icon: Inbox },
  { href: "/transcripts", label: "PDF & CGPA", icon: FileText },
  { href: "/batch", label: "Batch Share", icon: Users },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, demo, noLogin, logout } = useAuth();

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <div className="flex min-h-screen bg-blue-50 text-slate-800">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-blue-100 bg-white p-4 lg:flex">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-100 text-blue-600">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight">UniTracker</p>
            <p className="text-[11px] text-slate-500">40/60 Command Center</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1">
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

        {!noLogin && (
          <div className="mt-4 rounded-xl border border-blue-100 bg-white p-3">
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
