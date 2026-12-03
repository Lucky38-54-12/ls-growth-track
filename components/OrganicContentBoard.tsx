"use client";

import { useMemo, useState } from "react";

const L = { surface: "#ffffff", border: "#e2e8f0", text: "#0f172a", muted: "#64748b", dimmed: "#94a3b8" };

const STAGES: { key: string; label: string }[] = [
  { key: "idea", label: "Idea" },
  { key: "filming", label: "Filming" },
  { key: "editing", label: "Editing" },
  { key: "posted", label: "Posted" },
];

export interface OrganicContentItem {
  id: string;
  title: string;
  platform: string | null;
  status: string;
  notes: string | null;
  created_at: string;
}

export default function OrganicContentBoard({ initialItems }: { initialItems: OrganicContentItem[] }) {
  const [items, setItems] = useState(initialItems);
  const [newTitle, setNewTitle] = useState("");
  const [newPlatform, setNewPlatform] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const byStage = useMemo(() => {
    const grouped: Record<string, OrganicContentItem[]> = {};
    for (const stage of STAGES) grouped[stage.key] = [];
    for (const item of items) {
      (grouped[item.status] ||= []).push(item);
    }
    return grouped;
  }, [items]);

  async function addItem() {
    const title = newTitle.trim();
    if (!title) return;
    setAdding(true);
    setError(null);
    try {
      const res = await fetch("/api/organic-content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, platform: newPlatform.trim() || null }),
      });
      if (!res.ok) throw new Error();
      const created = await res.json();
      setItems((prev) => [created, ...prev]);
      setNewTitle("");
      setNewPlatform("");
    } catch {
      setError("Couldn't add that item.");
    } finally {
      setAdding(false);
    }
  }

  async function moveTo(id: string, status: string) {
    const previous = items;
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, status } : i)));
    try {
      const res = await fetch(`/api/organic-content/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setItems(previous);
      setError("Couldn't move that item.");
    }
  }

  async function remove(id: string) {
    const previous = items;
    setItems((prev) => prev.filter((i) => i.id !== id));
    try {
      const res = await fetch(`/api/organic-content/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
    } catch {
      setItems(previous);
      setError("Couldn't delete that item.");
    }
  }

  return (
    <div style={{ padding: "0 28px 60px" }}>
      {error && <p style={{ color: "#b91c1c", fontSize: 12.5, marginBottom: 10 }}>{error}</p>}

      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        <input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addItem()}
          placeholder="New content idea…"
          style={{ flex: "1 1 220px", padding: "8px 12px", fontSize: 13, border: `1px solid ${L.border}`, borderRadius: 8 }}
        />
        <input
          value={newPlatform}
          onChange={(e) => setNewPlatform(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addItem()}
          placeholder="Platform (optional)"
          style={{ flex: "0 1 160px", padding: "8px 12px", fontSize: 13, border: `1px solid ${L.border}`, borderRadius: 8 }}
        />
        <button
          onClick={addItem}
          disabled={adding || !newTitle.trim()}
          style={{ padding: "8px 16px", fontSize: 13, fontWeight: 700, color: "#fff", background: "var(--accent)", border: "none", borderRadius: 8, cursor: "pointer", opacity: adding ? 0.6 : 1 }}
        >
          Add
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16 }}>
        {STAGES.map((stage) => (
          <div key={stage.key} style={{ background: L.surface, border: `1px solid ${L.border}`, borderRadius: 10, overflow: "hidden" }}>
            <div style={{ padding: "10px 14px", borderBottom: `1px solid ${L.border}`, fontSize: 11, fontWeight: 700, color: L.muted, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              {stage.label} — {byStage[stage.key].length}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, minHeight: 60 }}>
              {byStage[stage.key].length === 0 ? (
                <p style={{ fontSize: 11.5, color: L.dimmed, padding: "6px 4px" }}>Nothing here.</p>
              ) : (
                byStage[stage.key].map((item) => (
                  <div key={item.id} style={{ border: `1px solid ${L.border}`, borderRadius: 8, padding: "10px 12px" }}>
                    <p style={{ fontSize: 13, fontWeight: 700, color: L.text }}>{item.title}</p>
                    {item.platform && <p style={{ fontSize: 11, color: L.dimmed, marginTop: 2 }}>{item.platform}</p>}
                    <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                      <select
                        value={item.status}
                        onChange={(e) => moveTo(item.id, e.target.value)}
                        style={{ fontSize: 11, padding: "4px 6px", border: `1px solid ${L.border}`, borderRadius: 6 }}
                      >
                        {STAGES.map((s) => (
                          <option key={s.key} value={s.key}>{s.label}</option>
                        ))}
                      </select>
                      <button
                        onClick={() => remove(item.id)}
                        style={{ fontSize: 11, fontWeight: 600, color: "#b91c1c", background: "#fef2f2", border: "none", borderRadius: 6, padding: "4px 8px", cursor: "pointer" }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
