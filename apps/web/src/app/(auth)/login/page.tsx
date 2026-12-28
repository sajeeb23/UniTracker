"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import type { TokenBundle } from "@unitracker/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/app/providers";

export default function LoginPage() {
  const router = useRouter();
  const { setSession, startDemo } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const bundle = await api.post<TokenBundle>("/auth/login", {
        email,
        password,
        device_label: "Web Browser",
      });
      setSession(bundle);
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#090D16] px-4">
      <div className="card w-full max-w-md p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-400">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">UniTracker</h1>
            <p className="text-xs text-slate-400">40/60 Academic Command Center</p>
          </div>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Email</label>
            <input
              type="email"
              className="input"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@university.edu"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Password</label>
            <input
              type="password"
              className="input"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>
          {error && <p className="rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300">{error}</p>}
          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <button
          type="button"
          onClick={async () => {
            await startDemo();
            router.replace("/");
          }}
          className="btn-secondary mt-3 w-full border-amber-500/40 text-amber-200 hover:bg-amber-950/40"
        >
          Try Demo Mode (No Backend Needed)
        </button>

        <p className="mt-5 text-center text-xs text-slate-400">
          New student?{" "}
          <Link href="/register" className="font-semibold text-indigo-400 hover:underline">
            Create an isolated account
          </Link>
        </p>
      </div>
    </div>
  );
}
