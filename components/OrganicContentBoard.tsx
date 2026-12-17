"use client";

import { useMemo, useRef, useState } from "react";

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
  source?: "manual" | "comment" | "creator";
  source_detail?: string | null;
}

function sourceBadge(item: OrganicContentItem) {
  if (!item.source || item.source === "manual") return null;
  const label = item.source === "comment" ? "From a comment" : "Creator-inspired";
  return (
    <p style={{ fontSize: 10.5, color: "var(--accent)", marginTop: 4, fontWeight: 700 }} title={item.source_detail || undefined}>
      💡 {label}
    </p>
  );
}

export default function OrganicContentBoard({ initialItems }: { initialItems: OrganicContentItem[] }) {
  const [items, setItems] = useState(initialItems);
  const [newTitle, setNewTitle] = useState("");
  const [newPlatform, setNewPlatform] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);
  const draggingId = useRef<string | null>(null);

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

  function dragStart(id: string) {
    return (e: React.DragEvent) => {
      draggingId.current = id;
      e.dataTransfer.setData("text/plain", id);
      e.dataTransfer.effectAllowed = "move";
    };
  }

  function dropOnStage(stageKey: string) {
    const id = draggingId.current;
    draggingId.current = null;
    setDragOverStage(null);
    if (!id) return;
    const item = items.find((i) => i.id === id);
    if (!item || item.status === stageKey) return;
    moveTo(id, stageKey);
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
          <div
            key={stage.key}
            onDragOver={(e) => { e.preventDefault(); setDragOverStage(stage.key); }}
            onDragLeave={() => setDragOverStage((cur) => (cur === stage.key ? null : cur))}
            onDrop={(e) => { e.preventDefault(); dropOnStage(stage.key); }}
            style={{
              background: dragOverStage === stage.key ? "var(--accent-tint)" : L.surface,
              border: dragOverStage === stage.key ? "1px dashed var(--accent)" : `1px solid ${L.border}`,
              borderRadius: 10, overflow: "hidden", transition: "background 0.1s, border 0.1s",
            }}
          >
            <div style={{ padding: "10px 14px", borderBottom: `1px solid ${L.border}`, fontSize: 11, fontWeight: 700, color: L.muted, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              {stage.label} — {byStage[stage.key].length}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, minHeight: 60 }}>
              {byStage[stage.key].length === 0 ? (
                <p style={{ fontSize: 11.5, color: L.dimmed, padding: "6px 4px" }}>Drop a card here.</p>
              ) : (
                byStage[stage.key].map((item) => (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={dragStart(item.id)}
                    className="card-hover"
                    style={{ border: `1px solid ${L.border}`, borderRadius: 8, padding: "10px 12px", cursor: "grab", background: L.surface }}
                  >
                    <p style={{ fontSize: 13, fontWeight: 700, color: L.text }}>{item.title}</p>
                    {item.platform && <p style={{ fontSize: 11, color: L.dimmed, marginTop: 2 }}>{item.platform}</p>}
                    {sourceBadge(item)}
                    <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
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
