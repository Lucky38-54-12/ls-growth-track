"use client";

import { useState } from "react";
import { CalendarClock, StickyNote, Send } from "lucide-react";
import { Lead } from "@/lib/types";

const L = { surface: "#ffffff", border: "#e2e8f0", text: "#0f172a", muted: "#64748b", dimmed: "#94a3b8" };

function htmlToPlain(html: string): string {
  return html
    .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .trim();
}

function plainToHtml(text: string): string {
  return `<p>${text.trim().replace(/\n\n+/g, "</p><p>").replace(/\n/g, "<br/>")}</p>`;
}

// Inline version of the /dashboard/cold-call page's generate → review →
// send flow: generate a draft first (never sends), let Lucky read/edit it,
// then send only once he's happy with it — same two-step shape, just
// scoped to a lead that already exists instead of a brand-new cold call.
export default function InlineCallLogger({ lead, onSaved }: { lead: Lead; onSaved: (lead: Lead) => void }) {
  const [open, setOpen] = useState(false);
  const [callNotes, setCallNotes] = useState("");
  const [meetingDateTime, setMeetingDateTime] = useState("");
  const [generating, setGenerating] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ subject: string; bodyText: string } | null>(null);

  async function handleGenerate(e: React.MouseEvent) {
    e.stopPropagation();
    setGenerating(true);
    setResult(null);
    try {
      const res = await fetch(`/api/leads/${lead.lead_id}/generate-followup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callNotes }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResult(data.error || "Couldn't generate an email.");
        return;
      }
      setDraft({ subject: data.subject, bodyText: htmlToPlain(data.bodyHtml) });
    } catch {
      setResult("Couldn't generate an email, try again.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleSend(e: React.MouseEvent) {
    e.stopPropagation();
    if (!draft) return;
    setSending(true);
    setResult(null);
    try {
      const res = await fetch(`/api/leads/${lead.lead_id}/followup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callNotes,
          subject: draft.subject,
          bodyHtml: plainToHtml(draft.bodyText),
          meetingDateTime: meetingDateTime || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResult(data.error || "Couldn't send.");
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
      if (data.meetingBooked) parts.push(`Booked meeting on calendar${data.meetingLink ? " with Meet link" : ""}.`);
      if (data.meetingError) parts.push(`Calendar booking failed: ${data.meetingError}`);
      if (data.sendError) parts.push(`Email failed to send: ${data.sendError}`);
      else if (data.sent) parts.push("Email sent.");
      setResult(parts.join(" ") || "Saved.");
      setDraft(null);
      setCallNotes("");
      setMeetingDateTime("");
    } catch {
      setResult("Something went wrong sending that.");
    } finally {
      setSending(false);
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

      {draft && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label style={{ fontSize: 10.5, fontWeight: 700, color: L.muted }}>FOLLOW-UP EMAIL (review before sending)</label>
          <input
            value={draft.subject}
            onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
            style={{ fontSize: 12, padding: "6px 8px", border: `1px solid ${L.border}`, borderRadius: 6, fontWeight: 700 }}
          />
          {draft.bodyText.includes("[MEETING LINK]") && (
            <p style={{ fontSize: 10.5, color: L.dimmed, margin: 0 }}>
              "[MEETING LINK]" gets swapped for the real Google Meet link automatically once you send — it's not booked yet, so there's nothing to show here.
            </p>
          )}
          <textarea
            value={draft.bodyText}
            onChange={(e) => setDraft({ ...draft, bodyText: e.target.value })}
            rows={6}
            style={{ fontSize: 11.5, padding: "6px 8px", border: `1px solid ${L.border}`, borderRadius: 6, resize: "vertical", fontFamily: "inherit" }}
          />
        </div>
      )}

      {result && <p style={{ fontSize: 11, color: L.muted, margin: 0 }}>{result}</p>}

      <div style={{ display: "flex", gap: 6 }}>
        {draft ? (
          <button
            onClick={handleSend}
            disabled={sending}
            style={{
              flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 5,
              fontSize: 11.5, fontWeight: 700, color: "#fff", background: "#15803d",
              border: "none", borderRadius: 6, padding: "7px 10px", cursor: "pointer", opacity: sending ? 0.6 : 1,
            }}
          >
            <Send style={{ width: 11, height: 11 }} /> {sending ? "Sending…" : meetingDateTime ? "Send & book meeting" : "Yeah, send it"}
          </button>
        ) : (
          <button
            onClick={handleGenerate}
            disabled={generating}
            style={{
              flex: 1, fontSize: 11.5, fontWeight: 700, color: "#fff", background: "#0f172a",
              border: "none", borderRadius: 6, padding: "7px 10px", cursor: "pointer", opacity: generating ? 0.6 : 1,
            }}
          >
            {generating ? "Generating…" : "Generate follow-up email"}
          </button>
        )}
        <button
          onClick={(e) => { e.stopPropagation(); setOpen(false); setResult(null); setDraft(null); }}
          style={{ fontSize: 11.5, fontWeight: 700, color: L.muted, background: "none", border: `1px solid ${L.border}`, borderRadius: 6, padding: "7px 10px", cursor: "pointer" }}
        >
          Close
        </button>
      </div>
    </div>
  );
}
