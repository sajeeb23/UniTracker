"use client";

import React from "react";

export interface Confirm {
  title: string;
  message: string;
  action: () => Promise<void> | void;
}

export function ConfirmDialog({ confirm, onClose }: { confirm: Confirm | null; onClose: () => void }) {
  if (!confirm) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4" onClick={onClose}>
      <div role="alertdialog" aria-modal="true" aria-label={confirm.title} className="card w-full max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-base font-bold text-slate-900">{confirm.title}</h2>
        <p className="mt-2 text-sm text-slate-600">{confirm.message}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button autoFocus onClick={onClose} className="btn-secondary text-xs">
            Cancel
          </button>
          <button
            onClick={async () => {
              onClose();
              await confirm.action();
            }}
            className="btn-primary text-xs"
          >
            Yes, archive
          </button>
        </div>
      </div>
    </div>
  );
}
