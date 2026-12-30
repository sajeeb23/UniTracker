"use client";

import React, { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { PdfCgpaDrawer } from "@/components/PdfCgpaDrawer";

export default function ImporterPage() {
  const [open, setOpen] = useState(true);
  return (
    <AppShell
      title="PDF Importer"
      subtitle="Import university transcripts, verify extracted courses/credits/grades, and manage manual CGPA overrides"
      rightAction={
        <button onClick={() => setOpen(true)} className="btn-primary py-1.5 text-xs">
          Open Importer
        </button>
      }
    >
      <div className="card p-8 text-center">
        <p className="text-sm font-semibold text-slate-900">
          Transcript PDF Snapshot Importer
        </p>
        <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
          Extracts course codes, titles, credit hours, and grades with edge-case flags and manual verification before committing.
        </p>
        <button onClick={() => setOpen(true)} className="btn-primary mt-4 text-xs">
          Launch Importer &amp; CGPA Tool
        </button>
      </div>
      <PdfCgpaDrawer open={open} onClose={() => setOpen(false)} />
    </AppShell>
  );
}
