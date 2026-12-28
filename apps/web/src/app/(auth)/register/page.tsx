"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import type { TokenBundle } from "@unitracker/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/app/providers";

export default function RegisterPage() {
  const router = useRouter();
  const { setSession, startDemo } = useAuth();
  const [form, setForm] = useState({
    full_name: "",
    student_id: "",
    email: "",
    password: "",
    programme: "B.Sc. in CSE",
    batch: "",
    section: "",
    timezone: "Asia/Dhaka",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const bundle = await api.post<TokenBundle>("/auth/register", {
        ...form,
        device_label: "Web Browser",
      });
      setSession(bundle);
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-blue-50 px-4 py-10">
      <div className="card w-full max-w-lg p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-600">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Create Student Profile</h1>
            <p className="text-xs text-slate-500">Transcripts &amp; grades are strictly tenant-isolated</p>
          </div>
        </div>

        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Full Name</label>
            <input
              className="input"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Student ID</label>
            <input
              className="input"
              required
              value={form.student_id}
              onChange={(e) => setForm({ ...form, student_id: e.target.value })}
              placeholder="2023-3-60-001"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Timezone</label>
            <input
              className="input"
              value={form.timezone}
              onChange={(e) => setForm({ ...form, timezone: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Email</label>
            <input
              type="email"
              className="input"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Password (min 8 chars)</label>
            <input
              type="password"
              className="input"
              minLength={8}
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Batch</label>
            <input
              className="input"
              value={form.batch}
              onChange={(e) => setForm({ ...form, batch: e.target.value })}
              placeholder="36th"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Section</label>
            <input
              className="input"
              value={form.section}
              onChange={(e) => setForm({ ...form, section: e.target.value })}
              placeholder="EVE-A"
            />
          </div>
          {error && (
            <p className="sm:col-span-2 rounded-lg bg-rose-100 px-3 py-2 text-xs text-rose-700">
              {error.includes("404")
                ? "Backend API (/api/v1) is not running on this Mac yet. Start Docker Compose for real accounts, or click Try Demo Mode below."
                : error}
            </p>
          )}
          <button type="submit" disabled={busy} className="btn-primary sm:col-span-2">
            {busy ? "Creating account..." : "Create Account"}
          </button>
          <button
            type="button"
            onClick={async () => {
              await startDemo();
              router.replace("/");
            }}
            className="btn-secondary sm:col-span-2 border-amber-200 text-amber-800 hover:bg-amber-50"
          >
            Try Demo Mode (Preview Every Screen Now)
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-500">
          Already registered?{" "}
          <Link href="/login" className="font-semibold text-blue-600 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
