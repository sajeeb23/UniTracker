"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import type { CategoryRule, GradeScaleEntry, UserSettings } from "@/lib/types";

export default function SettingsPage() {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [form, setForm] = useState({
    full_name: "",
    student_id: "",
    university_name: "",
    programme: "",
    batch: "",
    section: "",
    timezone: "Asia/Dhaka",
    default_ca_weight: "60",
    default_final_weight: "40",
    default_target_grade: "",
    retake_rule: "best_grade",
    supple_grade_cap: "",
    snooze_cap: "2",
  });
  const [scale, setScale] = useState<GradeScaleEntry[]>([]);
  const [categories, setCategories] = useState<CategoryRule[]>([]);
  const [tagsText, setTagsText] = useState("");
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(async () => {
    const s = (await fetch("/api/settings", { cache: "no-store" }).then((r) => r.json())) as UserSettings;
    setSettings(s);
    setForm({
      full_name: s.full_name || "",
      student_id: s.student_id || "",
      university_name: s.university_name || "",
      programme: s.programme || "",
      batch: s.batch || "",
      section: s.section || "",
      timezone: s.timezone || "Asia/Dhaka",
      default_ca_weight: String(s.default_ca_weight),
      default_final_weight: String(s.default_final_weight),
      default_target_grade: s.default_target_grade || "",
      retake_rule: s.retake_rule || "best_grade",
      supple_grade_cap: s.supple_grade_cap != null ? String(s.supple_grade_cap) : "",
      snooze_cap: String(s.snooze_cap ?? 2),
    });
    setScale(s.grade_scale || []);
    setCategories(s.default_categories || []);
    setTagsText((s.post_mortem_tags || []).join(", "));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        default_ca_weight: Number(form.default_ca_weight) || 60,
        default_final_weight: Number(form.default_final_weight) || 40,
        snooze_cap: Number(form.snooze_cap) || 2,
        supple_grade_cap: form.supple_grade_cap ? Number(form.supple_grade_cap) : null,
        grade_scale: scale.filter((g) => g.letter.trim()),
        default_categories: categories.filter((c) => c.name.trim()),
        post_mortem_tags: tagsText.split(",").map((t) => t.trim()).filter(Boolean),
        is_configured: true,
      }),
    });
    setSaved("Settings saved.");
    setTimeout(() => setSaved(null), 2500);
    await load();
  };

  if (!settings) {
    return (
      <AppShell title="Settings">
        <div className="py-12 text-center text-sm text-slate-500">Loading settings...</div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title="Settings"
      subtitle="Configure your university, semester structure, grading split, and grade scale"
      rightAction={
        <button onClick={save} className="btn-primary py-1.5 text-xs">
          Save Changes
        </button>
      }
    >
      <div className="space-y-5">
        {saved && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-700">
            {saved}
          </div>
        )}

        <section className="card grid grid-cols-1 gap-3 p-5 sm:grid-cols-3">
          <div>
            <label className="label">University Name</label>
            <input className="input" value={form.university_name} onChange={(e) => setForm({ ...form, university_name: e.target.value })} />
          </div>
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
            <label className="label">Batch</label>
            <input className="input" value={form.batch} onChange={(e) => setForm({ ...form, batch: e.target.value })} />
          </div>
          <div>
            <label className="label">Section</label>
            <input className="input" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} />
          </div>
          <div>
            <label className="label">Timezone</label>
            <input className="input" value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} />
          </div>
          <div>
            <label className="label">Internal Weight (default 60)</label>
            <input type="number" className="input" value={form.default_ca_weight} onChange={(e) => setForm({ ...form, default_ca_weight: e.target.value })} />
          </div>
          <div>
            <label className="label">Final Weight (default 40)</label>
            <input type="number" className="input" value={form.default_final_weight} onChange={(e) => setForm({ ...form, default_final_weight: e.target.value })} />
          </div>
        </section>

        <section className="card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Assessment Categories</h2>
            <button
              onClick={() => setCategories([...categories, { name: "", weight: 10, is_final: false, drop_lowest: 0 }])}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600"
            >
              <Plus className="h-3.5 w-3.5" /> Add Category
            </button>
          </div>
          <div className="space-y-2">
            {categories.map((cat, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-2">
                <input
                  className="input col-span-5 py-1.5 text-xs"
                  placeholder="Name (e.g. CT, Quiz, Lab)"
                  value={cat.name}
                  onChange={(e) => {
                    const n = [...categories];
                    n[idx] = { ...cat, name: e.target.value };
                    setCategories(n);
                  }}
                />
                <input
                  type="number"
                  className="input col-span-2 py-1.5 text-xs"
                  placeholder="Wt"
                  value={cat.weight}
                  onChange={(e) => {
                    const n = [...categories];
                    n[idx] = { ...cat, weight: Number(e.target.value) };
                    setCategories(n);
                  }}
                />
                <input
                  type="number"
                  className="input col-span-2 py-1.5 text-xs"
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
        </section>

        <section className="card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Grade Scale Table</h2>
            <button
              onClick={() => setScale([...scale, { letter: "", min_mark: 0, gp: 0 }])}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600"
            >
              <Plus className="h-3.5 w-3.5" /> Add Grade
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {scale.map((g, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-1.5">
                <input
                  className="input col-span-4 py-1.5 text-xs"
                  placeholder="Letter"
                  value={g.letter}
                  onChange={(e) => {
                    const n = [...scale];
                    n[idx] = { ...g, letter: e.target.value };
                    setScale(n);
                  }}
                />
                <input
                  type="number"
                  className="input col-span-4 py-1.5 text-xs"
                  placeholder="Min %"
                  value={g.min_mark}
                  onChange={(e) => {
                    const n = [...scale];
                    n[idx] = { ...g, min_mark: Number(e.target.value) };
                    setScale(n);
                  }}
                />
                <input
                  type="number"
                  step="0.05"
                  className="input col-span-3 py-1.5 text-xs"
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
          <div className="max-w-xs pt-2">
            <label className="label">Post-Mortem Tags (comma separated)</label>
            <input className="input" value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
          </div>
        </section>
      </div>
    </AppShell>
  );
}
