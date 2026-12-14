"use client";

import { useState } from "react";
import { StickyNote } from "lucide-react";
import { Lead } from "@/lib/types";

const L = { surface: "#ffffff", border: "#e2e8f0", text: "#0f172a", muted: "#64748b", dimmed: "#94a3b8" };

// Just notes — nothing else. Dragging the card into "Call Booked" is what
// reads these notes and does the generate-email/book-meeting/review-panel
// work now (see handleDrop + AutoFollowUpPanel in PipelineBoard.tsx), so
// this doesn't need its own booking or send flow at all.
export default function InlineCallLogger({ lead, onSaved }: { lead: Lead; onSaved: (lead: Lead) => void }) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function handleSave(e: React.MouseEvent) {
    e.stopPropagation();
    if (!notes.trim()) return;
    setSaving(true);
    setResult(null);
    const today = new Date().toISOString().split("T")[0];
    const entry = `[${today} call] ${notes.trim()}`;
    const updatedNotes = lead.notes?.trim() ? `${lead.notes}\n${entry}` : entry;
    try {
      const res = await fetch(`/api/leads/${lead.lead_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: updatedNotes }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setResult(data.error || "Couldn't save.");
        return;
      }
      onSaved({ ...lead, notes: updatedNotes });
      setResult("Notes saved.");
      setNotes("");
    } catch {
      setResult("Something went wrong saving that.");
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        style={{
          display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 700,
          color: "#0f172a", background: "#f1f5f9", border: "none", padding: "6px 10px",
          cursor: "pointer", marginTop: 4, width: "100%", justifyContent: "center",
        }}
      >
        <StickyNote style={{ width: 11, height: 11 }} /> Add note
      </button>
    );
  }

  return (
    <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="What did they say? Objections, interest level, next steps..."
        rows={3}
        style={{ fontSize: 12, padding: "6px 8px", border: `1px solid ${L.border}`, borderRadius: 6, resize: "vertical", fontFamily: "inherit" }}
      />
      {result && <p style={{ fontSize: 11, color: L.muted, margin: 0 }}>{result}</p>}
      <div style={{ display: "flex", gap: 6 }}>
        <button
          onClick={handleSave}
          disabled={saving || !notes.trim()}
          style={{
            flex: 1, fontSize: 11.5, fontWeight: 700, color: "#fff", background: "#0f172a",
            border: "none", borderRadius: 6, padding: "7px 10px", cursor: "pointer", opacity: saving ? 0.6 : 1,
          }}
        >
          {saving ? "Saving…" : "Save note"}
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); setOpen(false); setResult(null); }}
          style={{ fontSize: 11.5, fontWeight: 700, color: L.muted, background: "none", border: `1px solid ${L.border}`, borderRadius: 6, padding: "7px 10px", cursor: "pointer" }}
        >
          Close
        </button>
      </div>
    </div>
  );
}
