"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { UserProfile } from "@unitracker/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/app/providers";

type AdminUser = UserProfile & { is_active: boolean };

export default function AdminPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, loading, logout } = useAuth();
  const isAdmin = user?.role === "admin";

  useEffect(() => {
    if (!loading && !isAdmin) router.replace("/admin/login");
  }, [loading, isAdmin, router]);

  const users = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => api.get<AdminUser[]>("/admin/users"),
    enabled: isAdmin,
  });

  const toggle = useMutation({
    mutationFn: (u: AdminUser) => api.patch(`/admin/users/${u.id}`, { is_active: !u.is_active }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-users"] }),
  });

  if (loading || !isAdmin) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading...</div>;
  }

  const list = users.data ?? [];
  const error = users.error ?? toggle.error;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Admin Panel</h1>
          <p className="text-xs text-slate-500">
            {list.length} accounts · {list.filter((u) => u.is_active).length} active
          </p>
        </div>
        <button
          className="btn-secondary"
          onClick={async () => {
            await logout();
            router.replace("/admin/login");
          }}
        >
          Sign Out
        </button>
      </header>

      {error && <p className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error.message}</p>}

      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-blue-100 text-xs text-slate-500">
            <tr>
              {["Name", "Student ID", "Email", "Role", "Status", ""].map((h) => (
                <th key={h} className="px-4 py-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-blue-50">
            {list.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3 font-medium text-slate-900">{u.full_name}</td>
                <td className="px-4 py-3">{u.student_id}</td>
                <td className="px-4 py-3">{u.email}</td>
                <td className="px-4 py-3">{u.role}</td>
                <td className="px-4 py-3">{u.is_active ? "Active" : "Disabled"}</td>
                <td className="px-4 py-3 text-right">
                  {u.id !== user.id && (
                    <button className="btn-secondary py-1 text-xs" disabled={toggle.isPending} onClick={() => toggle.mutate(u)}>
                      {u.is_active ? "Disable" : "Enable"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
