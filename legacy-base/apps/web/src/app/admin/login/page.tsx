"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { TokenBundle } from "@unitracker/shared";
import { api } from "@/lib/api";
import { disableDemoMode } from "@/lib/demo";
import { useAuth } from "@/app/providers";

export default function AdminLoginPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    disableDemoMode();
    try {
      const bundle = await api.post<TokenBundle>("/auth/login", {
        email,
        password,
        device_label: "Admin Panel",
      });
      if (bundle.user.role !== "admin") {
        await api.post("/auth/logout", { refresh_token: bundle.refresh_token });
        setError("This account is not an admin.");
        return;
      }
      setSession(bundle);
      router.replace("/admin");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-blue-50 px-4">
      <div className="card w-full max-w-sm p-8">
        <h1 className="text-xl font-bold text-slate-900">Admin Login</h1>
        <p className="mb-6 text-xs text-slate-500">UniTracker administration</p>
        <form onSubmit={onSubmit} className="space-y-4">
          <input
            type="email"
            className="input"
            required
            aria-label="Email"
            placeholder="Admin email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <input
            type="password"
            className="input"
            required
            aria-label="Password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy ? "Signing in..." : "Sign In"}
          </button>
        </form>
        <p className="mt-5 text-center text-xs text-slate-500">
          <Link href="/login" className="font-semibold text-blue-600 hover:underline">
            Back to student login
          </Link>
        </p>
      </div>
    </div>
  );
}
