"use client";

import { useState } from "react";
import { CalendarClock, StickyNote } from "lucide-react";
import { Lead } from "@/lib/types";

const L = { surface: "#ffffff", border: "#e2e8f0", text: "#0f172a", muted: "#64748b", dimmed: "#94a3b8" };

// Inline version of CallForm's core (app/dashboard/leads/[id]/CallForm.tsx) —
// notes + meeting booking right on the pipeline card, no navigation away.
// Calls the exact same /followup endpoint (real Google Calendar booking via
// createBooking, auto-generated follow-up email, status progression), just
// without the email-subject/body override and builder-video fields CallForm
// exposes — those stay a "open full record" job for now.
export default function InlineCallLogger({ lead, onSaved }: { lead: Lead; onSaved: (lead: Lead) => void }) {
  const [open, setOpen] = useState(false);
  const [callNotes, setCallNotes] = useState("");
  const [meetingDateTime, setMeetingDateTime] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function handleSave(e: React.MouseEvent) {
    e.stopPropagation();
    if (!callNotes.trim() && !meetingDateTime) return;
    setSaving(true);
    setResult(null);
    try {
      const res = await fetch(`/api/leads/${lead.lead_id}/followup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callNotes, meetingDateTime: meetingDateTime || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResult(data.error || "Couldn't save.");
        return;
      }

      const today = new Date().toISOString().split("T")[0];
      const updated: Lead = { ...lead };
      if (callNotes.trim()) {
        const entry = `[${today} call] ${callNotes.trim()}`;
        updated.notes = lead.notes?.trim() ? `${lead.notes}\n${entry}` : entry;
      }
      if (data.meetingBooked) {
        updated.status = (lead.source === "cold_call" ? "meeting_booked" : "booked") as Lead["status"];
        if (!lead.date_contacted) updated.date_contacted = today;
      } else if (lead.source !== "cold_call" && lead.status === "not_contacted" && data.sent) {
        updated.status = "contacted" as Lead["status"];
        updated.date_contacted = today;
      }
      onSaved(updated);

      const parts: string[] = [];
      if (callNotes.trim()) parts.push("Notes saved.");
      if (data.meetingBooked) parts.push("Meeting booked on calendar.");
      if (data.meetingError) parts.push(`Calendar booking failed: ${data.meetingError}`);
      if (data.sent) parts.push("Follow-up email sent.");
      setResult(parts.join(" ") || "Saved.");
      setCallNotes("");
      setMeetingDateTime("");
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
        <StickyNote style={{ width: 11, height: 11 }} /> Log call / book meeting
      </button>
    );
  }

  return (
    <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
      <textarea
        value={callNotes}
        onChange={(e) => setCallNotes(e.target.value)}
        placeholder="What did they say? Objections, interest level, next steps..."
        rows={3}
        style={{ fontSize: 12, padding: "6px 8px", border: `1px solid ${L.border}`, borderRadius: 6, resize: "vertical", fontFamily: "inherit" }}
      />
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <CalendarClock style={{ width: 13, height: 13, color: L.dimmed, flexShrink: 0 }} />
        <input
          type="datetime-local"
          value={meetingDateTime}
          onChange={(e) => setMeetingDateTime(e.target.value)}
          style={{ fontSize: 12, padding: "5px 7px", border: `1px solid ${L.border}`, borderRadius: 6, flex: 1 }}
        />
      </div>
      {result && <p style={{ fontSize: 11, color: L.muted, margin: 0 }}>{result}</p>}
      <div style={{ display: "flex", gap: 6 }}>
        <button
          onClick={handleSave}
          disabled={saving || (!callNotes.trim() && !meetingDateTime)}
          style={{
            flex: 1, fontSize: 11.5, fontWeight: 700, color: "#fff", background: "#0f172a",
            border: "none", borderRadius: 6, padding: "7px 10px", cursor: "pointer", opacity: saving ? 0.6 : 1,
          }}
        >
          {saving ? "Saving…" : meetingDateTime ? "Save & book meeting" : "Save notes"}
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
