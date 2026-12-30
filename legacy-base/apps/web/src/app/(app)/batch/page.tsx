"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Users } from "lucide-react";
import { api } from "@/lib/api";

interface BatchGroup {
  id: string;
  join_code: string;
  name: string;
  programme: string;
  batch: string;
  section: string;
}

export default function BatchSharePage() {
  const qc = useQueryClient();
  const [joinCode, setJoinCode] = useState("");
  const [newBatch, setNewBatch] = useState({
    join_code: "",
    name: "",
    programme: "B.Sc. in CSE",
    batch: "36th",
    section: "EVE-A",
  });

  const { data: batches = [] } = useQuery({
    queryKey: ["batches"],
    queryFn: () => api.get<BatchGroup[]>("/batches"),
  });

  const join = useMutation({
    mutationFn: () => api.post("/batches/join", { join_code: joinCode }),
    onSuccess: () => {
      setJoinCode("");
      qc.invalidateQueries({ queryKey: ["batches"] });
    },
  });

  const create = useMutation({
    mutationFn: () => api.post("/batches", newBatch),
    onSuccess: () => {
      setNewBatch({ ...newBatch, join_code: "", name: "" });
      qc.invalidateQueries({ queryKey: ["batches"] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Optional Batch Sharing</h1>
        <p className="text-xs text-slate-500">
          Pull shared routines, verified Meet links, or notice feeds from your section code.
        </p>
      </div>

      <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
        <Lock className="h-4 w-4 shrink-0" />
        <span>
          <strong>Strict Privacy Boundary:</strong> Transcripts, CGPA, supples/retakes, attendance, and personal
          grades remain <strong>100% private</strong> and are never exposed to batch groups.
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="card p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Join Batch Code</h2>
          <input
            className="input"
            placeholder="e.g., 36th-CSE-EVE-A"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
          />
          <button onClick={() => join.mutate()} disabled={!joinCode.trim()} className="btn-primary w-full">
            Join Batch
          </button>
        </div>

        <div className="card p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Create Batch Group</h2>
          <input
            className="input"
            placeholder="Join code (e.g., 36th-CSE-EVE-A)"
            value={newBatch.join_code}
            onChange={(e) => setNewBatch({ ...newBatch, join_code: e.target.value })}
          />
          <input
            className="input"
            placeholder="Group Name"
            value={newBatch.name}
            onChange={(e) => setNewBatch({ ...newBatch, name: e.target.value })}
          />
          <button
            onClick={() => create.mutate()}
            disabled={!newBatch.join_code || !newBatch.name}
            className="btn-secondary w-full"
          >
            Create Shared Code
          </button>
        </div>
      </div>

      <div className="space-y-2.5">
        {batches.map((b) => (
          <div key={b.id} className="card flex items-center justify-between p-4">
            <div className="flex items-center gap-3">
              <Users className="h-5 w-5 text-blue-600" />
              <div>
                <p className="text-sm font-bold text-slate-900">{b.name}</p>
                <p className="text-xs text-slate-500">
                  Code: <strong className="text-blue-700">{b.join_code}</strong> · {b.programme} ({b.batch} {b.section})
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
