"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/app/providers";
import { AppShell } from "@/components/AppShell";

export default function ProtectedAppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, noLogin } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user && !noLogin) {
      router.replace("/login");
    }
  }, [loading, user, noLogin, router]);

  if (!loading && !user && noLogin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-blue-50 p-6 text-center text-sm text-slate-600">
        Could not load your data. Check that the API and database are running, then refresh.
      </div>
    );
  }

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-blue-50 text-sm text-slate-500">
        Loading command center...
      </div>
    );
  }

  return <AppShell>{children}</AppShell>;
}
