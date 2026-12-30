"use client";

import React, { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Drawer } from "@/components/Drawer";
import type { CategoryRule, GradeScaleEntry, UserSettings } from "@/lib/types";

export function SettingsDrawer({
  open,
  onClose,
  settings,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  settings: UserSettings;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState({
    full_name: "",
    student_id: "",
    programme: "",
    batch: "",
    section: "",
    timezone: "Asia/Dhaka",
    default_ca_weight: "60",
    default_final_weight: "40",
    default_target_grade: "",
    snooze_cap: "2",
    retake_rule: "best_grade",
    supple_grade_cap: "",
  });
  const [scale, setScale] = useState<GradeScaleEntry[]>([]);
  const [categories, setCategories] = useState<CategoryRule[]>([]);
  const [tagsText, setTagsText] = useState("");
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setForm({
        full_name: settings.full_name || "",
        student_id: settings.student_id || "",
        programme: settings.programme || "",
        batch: settings.batch || "",
        section: settings.section || "",
        timezone: settings.timezone || "Asia/Dhaka",
        default_ca_weight: String(settings.default_ca_weight),
        default_final_weight: String(settings.default_final_weight),
        default_target_grade: settings.default_target_grade || "",
        snooze_cap: String(settings.snooze_cap),
        retake_rule: settings.retake_rule || "best_grade",
        supple_grade_cap: settings.supple_grade_cap != null ? String(settings.supple_grade_cap) : "",
      });
      setScale(settings.grade_scale);
      setCategories(settings.default_categories);
      setTagsText(settings.post_mortem_tags.join(", "));
      setSavedMsg(null);
    }
  }, [open, settings]);

  const save = async () => {
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        default_ca_weight: Number(form.default_ca_weight) || 60,
        default_final_weight: Number(form.default_final_weight) || 40,
        snooze_cap: Number(form.snooze_cap) || 2,
        retake_rule: form.retake_rule,
        supple_grade_cap: form.supple_grade_cap ? Number(form.supple_grade_cap) : null,
        grade_scale: scale.filter((g) => g.letter.trim()),
        default_categories: categories.filter((c) => c.name.trim()),
        post_mortem_tags: tagsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        is_configured: true,
      }),
    });
    await onSaved();
    setSavedMsg("Settings saved.");
    setTimeout(() => setSavedMsg(null), 2000);
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Settings & Grading Rules"
      subtitle="Auth is paused while you build — all settings are still isolated per user_id"
    >
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Full Name</label>
            <input className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          </div>
          <div>
            <label className="label">Student ID</label>
            <input className="input" value={form.student_id} onChange={(e) => setForm({ ...form, student_id: e.target.value })} />
          </div>
          <div>
            <label className="label">Programme</label>
            <input className="input" value={form.programme} onChange={(e) => setForm({ ...form, programme: e.target.value })} />
          </div>
          <div>
            <label className="label">Timezone</label>
            <input className="input" value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} />
          </div>
          <div>
            <label className="label">Batch</label>
            <input className="input" value={form.batch} onChange={(e) => setForm({ ...form, batch: e.target.value })} />
          </div>
          <div>
            <label className="label">Section</label>
            <input className="input" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} />
          </div>
          <div>
            <label className="label">Default Continuous Weight</label>
            <input
              type="number"
              className="input"
              value={form.default_ca_weight}
              onChange={(e) => setForm({ ...form, default_ca_weight: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Default Final Weight</label>
            <input
              type="number"
              className="input"
              value={form.default_final_weight}
              onChange={(e) => setForm({ ...form, default_final_weight: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Retake Replacement Rule</label>
            <select
              className="input"
              value={form.retake_rule}
              onChange={(e) => setForm({ ...form, retake_rule: e.target.value })}
            >
              <option value="best_grade">Best Grade</option>
              <option value="latest_attempt">Latest Attempt</option>
            </select>
          </div>
          <div>
            <label className="label">Supple Grade Cap (opt)</label>
            <input
              type="number"
              step="0.25"
              className="input"
              placeholder="Uncapped if empty"
              value={form.supple_grade_cap}
              onChange={(e) => setForm({ ...form, supple_grade_cap: e.target.value })}
            />
          </div>
        </div>

        {/* Dynamic Categories */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">Default Assessment Categories (drop lowest)</span>
            <button
              onClick={() => setCategories([...categories, { name: "", weight: 10, is_final: false, drop_lowest: 0 }])}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>
          <div className="space-y-2">
            {categories.map((cat, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-2">
                <input
                  className="input col-span-5 py-1.5"
                  placeholder="Name"
                  value={cat.name}
                  onChange={(e) => {
                    const n = [...categories];
                    n[idx] = { ...cat, name: e.target.value };
                    setCategories(n);
                  }}
                />
                <input
                  className="input col-span-2 py-1.5"
                  type="number"
                  placeholder="Wt"
                  value={cat.weight}
                  onChange={(e) => {
                    const n = [...categories];
                    n[idx] = { ...cat, weight: Number(e.target.value) };
                    setCategories(n);
                  }}
                />
                <input
                  className="input col-span-2 py-1.5"
                  type="number"
                  placeholder="Drop"
                  value={cat.drop_lowest ?? 0}
                  onChange={(e) => {
                    const n = [...categories];
                    n[idx] = { ...cat, drop_lowest: Number(e.target.value) };
                    setCategories(n);
                  }}
                />
                <label className="col-span-2 flex items-center gap-1 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={Boolean(cat.is_final)}
                    onChange={(e) => {
                      const n = [...categories];
                      n[idx] = { ...cat, is_final: e.target.checked };
                      setCategories(n);
                    }}
                  />
                  Final
                </label>
                <button
                  onClick={() => setCategories(categories.filter((_, i) => i !== idx))}
                  className="col-span-1 text-slate-400 hover:text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Dynamic Grade Scale */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">Dynamic Grade Scale</span>
            <button
              onClick={() => setScale([...scale, { letter: "", min_mark: 0, gp: 0 }])}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>
          <div className="space-y-2">
            {scale.map((g, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-2">
                <input
                  className="input col-span-4 py-1.5"
                  placeholder="Letter"
                  value={g.letter}
                  onChange={(e) => {
                    const n = [...scale];
                    n[idx] = { ...g, letter: e.target.value };
                    setScale(n);
                  }}
                />
                <input
                  className="input col-span-4 py-1.5"
                  type="number"
                  placeholder="Min mark"
                  value={g.min_mark}
                  onChange={(e) => {
                    const n = [...scale];
                    n[idx] = { ...g, min_mark: Number(e.target.value) };
                    setScale(n);
                  }}
                />
                <input
                  className="input col-span-3 py-1.5"
                  type="number"
                  step="0.05"
                  placeholder="GP"
                  value={g.gp}
                  onChange={(e) => {
                    const n = [...scale];
                    n[idx] = { ...g, gp: Number(e.target.value) };
                    setScale(n);
                  }}
                />
                <button
                  onClick={() => setScale(scale.filter((_, i) => i !== idx))}
                  className="col-span-1 text-slate-400 hover:text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
          {scale.length > 0 && (
            <div className="mt-3 max-w-xs">
              <label className="label">Default Target Grade</label>
              <select
                className="input py-1.5"
                value={form.default_target_grade}
                onChange={(e) => setForm({ ...form, default_target_grade: e.target.value })}
              >
                <option value="">Highest in scale</option>
                {scale.map((g) => (
                  <option key={g.letter} value={g.letter}>
                    {g.letter} ({g.min_mark} / {g.gp})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div>
          <label className="label">Custom Post-Mortem Tags (comma separated)</label>
          <input
            className="input"
            placeholder="e.g. Workload, Concept gap, Tech issue"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
          />
        </div>

        {savedMsg && <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700">{savedMsg}</p>}
        <button onClick={save} className="btn-primary w-full">
          Save Settings
        </button>
      </div>
    </Drawer>
  );
}
