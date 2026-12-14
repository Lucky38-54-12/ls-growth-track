"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { Building2, ChevronDown, Mail, Phone, Globe, MapPin, StickyNote, ExternalLink, CalendarClock, Sparkles, Clock, Search, Copy, Check, Send, ClipboardList } from "lucide-react";
import FollowUpModal from "@/components/FollowUpModal";
import InlineCallLogger from "@/components/InlineCallLogger";
import { Lead, EngagementSummary, EmailSend } from "@/lib/types";
import { nextStepFor } from "@/lib/leads";
import { cleanNotes, extractMeetingTime } from "@/lib/notes";
import { formatDateTime } from "@/lib/format";
import { stripTrackingForDisplay } from "@/lib/templates";
import { COLD_CALL_STATUS_LABELS, COLD_CALL_STATUS_COLORS } from "@/lib/coldCallStatus";

const L = { surface: "#ffffff", border: "#e2e8f0", text: "#0f172a", muted: "#64748b", dimmed: "#94a3b8" };

function daysAgo(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return `${diff}d ago`;
  if (diff < 30) return `${Math.floor(diff / 7)}w ago`;
  return `${Math.floor(diff / 30)}mo ago`;
}
const NO_CLOSE_STATUSES = new Set(["sequence_complete", "not_interested", "bounced"]);
const COLD_CALL_EMAIL_SENT_STATUSES = new Set(["contacted", "followup_1_sent", "followup_2_sent", "replied"]);
// Contacted/call-done/proposal-out all fold into the single "Qualified"
// column here, matching Meta's own Leads Centre (which doesn't track that
// level of granularity) — "booked" gets its own dedicated column instead.
const META_ADS_QUALIFIED_STATUSES = new Set(["contacted", "discovery_done", "proposal_sent"]);

type Column = { key: string; label: string };
type Section = { key: string; label: string; leads: Lead[] };

function groupByStatus(leads: Lead[], columns: Column[], activeSource: string): Record<string, Lead[]> {
  const grouped: Record<string, Lead[]> = {};
  for (const col of columns) grouped[col.key] = [];
  for (const lead of leads) {
    let key: string;
    if (activeSource === "meta_ads") {
      if (META_ADS_QUALIFIED_STATUSES.has(lead.status)) key = "contacted";
      else if (lead.status === "no_close") key = "not_interested"; // manually dragged "lost" reads the same as Meta's Not Keen
      else key = lead.status;
    } else {
      key = NO_CLOSE_STATUSES.has(lead.status) ? "no_close" : lead.status;
      if (activeSource === "cold_call" && COLD_CALL_EMAIL_SENT_STATUSES.has(key)) key = "contacted";
    }
    if (grouped[key]) grouped[key].push(lead);
    else grouped[columns[0].key].push(lead);
  }
  for (const key in grouped) {
    grouped[key].sort((a, b) => new Date(b.date_added).getTime() - new Date(a.date_added).getTime());
  }
  return grouped;
}

function LeadCard({
  lead, engagement, sends, expanded, onToggle, onDragStart, onFollowUp, onLeadUpdated,
}: {
  lead: Lead; engagement: Record<string, EngagementSummary>; sends: EmailSend[]; expanded: boolean;
  onToggle: () => void; onDragStart: (e: React.DragEvent) => void; onFollowUp: (id: string) => void;
  onLeadUpdated: (lead: Lead) => void;
}) {
  const ev = engagement[lead.lead_id];
  const isDue = nextStepFor(lead) !== null;
  const lastTouchpoint = daysAgo(lead.last_followup || lead.date_contacted);
  // The "[meta_leadgen:XXXX]" marker own-Meta-leads ingestion stores for
  // webhook dedupe (lib/ownMetaLeads.ts) has no real text of its own — left
  // in, it became the "latest note" on every freshly-imported lead with no
  // call logged yet, rendering as a blank sticky-note line that looked like
  // the notes feature itself had broken.
  const noteEntries = cleanNotes(lead.notes).filter((n) => !/^meta_leadgen:/.test(n.label));
  const meetingTime = extractMeetingTime(noteEntries);
  const latestNote = noteEntries[noteEntries.length - 1] || null;
  const olderNotes = noteEntries.slice(0, -1);
  const [showAllNotes, setShowAllNotes] = useState(false);
  const [showRawNotes, setShowRawNotes] = useState(false);
  const [showSends, setShowSends] = useState(false);
  const [noteSummary, setNoteSummary] = useState<string | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [findingDetails, setFindingDetails] = useState(false);
  const [findResult, setFindResult] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const missingDetails = !lead.phone || !lead.email || !lead.website || !lead.contact_name || lead.contact_name === "there";

  function copyToClipboard(e: React.MouseEvent, field: string, value: string) {
    e.stopPropagation();
    navigator.clipboard.writeText(value);
    setCopiedField(field);
    setTimeout(() => setCopiedField((f) => (f === field ? null : f)), 1500);
  }

  function copyAllDetails(e: React.MouseEvent) {
    const lines = [
      lead.company,
      lead.contact_name && lead.contact_name !== "there" ? lead.contact_name : null,
      lead.phone,
      lead.email,
      lead.website,
      lead.location,
    ].filter(Boolean);
    if (noteEntries.length) {
      lines.push("", "Notes:", ...noteEntries.map((n) => (n.label ? `[${n.label}] ${n.text}` : n.text)));
    }
    copyToClipboard(e, "all", lines.join("\n"));
  }

  function copyNotes(e: React.MouseEvent) {
    const text = noteEntries.map((n) => (n.label ? `[${n.label}] ${n.text}` : n.text)).join("\n");
    copyToClipboard(e, "notes", text);
  }

  function copyRawNotes(e: React.MouseEvent) {
    copyToClipboard(e, "rawNotes", lead.notes || "");
  }

  function CopyIcon({ field, value }: { field: string; value: string }) {
    return (
      <button
        onClick={(e) => copyToClipboard(e, field, value)}
        title="Copy"
        style={{
          display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
          width: 18, height: 18, marginLeft: "auto", background: "none", border: "none", cursor: "pointer",
          color: copiedField === field ? "var(--green)" : L.dimmed,
        }}
      >
        {copiedField === field ? <Check style={{ width: 11, height: 11 }} /> : <Copy style={{ width: 11, height: 11 }} />}
      </button>
    );
  }

  async function handleFindDetails(e: React.MouseEvent) {
    e.stopPropagation();
    setFindingDetails(true);
    setFindResult(null);
    try {
      const res = await fetch(`/api/leads/${lead.lead_id}/find-details`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) { setFindResult(data.error || "Couldn't find anything."); return; }
      onLeadUpdated(data.lead);
      setFindResult(data.found.length ? `Found ${data.found.join(", ")}.` : "Nothing new found.");
    } catch {
      setFindResult("Couldn't find anything, try again.");
    } finally {
      setFindingDetails(false);
    }
  }

  useEffect(() => {
    if (!expanded || noteSummary || summaryLoading || !latestNote) return;
    setSummaryLoading(true);
    fetch("/api/summarise-note", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes: noteEntries.map(e => e.text).join("\n") }),
    })
      .then(r => r.json())
      .then(d => setNoteSummary(d.summary || null))
      .finally(() => setSummaryLoading(false));
  }, [expanded]);
  const statusLabel = COLD_CALL_STATUS_LABELS[lead.status];
  const statusColor = COLD_CALL_STATUS_COLORS[lead.status];
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onClick={onToggle}
      className="card-hover"
      style={{ background: L.surface, border: `1px solid ${L.border}`, padding: "12px 14px", cursor: "grab" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 28, height: 28, borderRadius: 8, border: `1px solid ${L.border}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Building2 style={{ width: 12, height: 12, color: L.muted }} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p title={lead.company} style={{ fontSize: 13, fontWeight: 700, color: L.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{lead.company}</p>
          <div title={[lead.trade, lead.location].filter(Boolean).join(" · ")} style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            <span style={{ fontSize: 10, color: L.dimmed }}>{lead.trade || "—"}</span>
            {lead.location && <span style={{ fontSize: 10, color: L.dimmed }}>· {lead.location}</span>}
          </div>
        </div>
        {isDue && <span title="Due now" style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--red)", flexShrink: 0 }} />}
        <ChevronDown style={{ width: 13, height: 13, color: L.dimmed, flexShrink: 0, transform: expanded ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
      </div>

      {(ev?.opens > 0 || ev?.clicks > 0) && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8, paddingTop: 8, borderTop: `1px solid ${L.border}` }}>
          {ev?.opens > 0 && <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 5, background: "#dbeafe", color: "#1e40af" }}>{ev.opens} open{ev.opens !== 1 ? "s" : ""}</span>}
          {ev?.clicks > 0 && <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 5, background: "#fce7f3", color: "#9d174d" }}>{ev.clicks} click{ev.clicks !== 1 ? "s" : ""}</span>}
        </div>
      )}

      {expanded && (
        <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${L.border}`, display: "flex", flexDirection: "column", gap: 6 }}>
          <button
            onClick={copyAllDetails}
            style={{
              display: "flex", alignItems: "center", gap: 5, fontSize: 10.5, fontWeight: 700,
              color: copiedField === "all" ? "var(--green)" : L.muted, background: "#f8fafc", border: `1px solid ${L.border}`,
              padding: "5px 9px", cursor: "pointer", alignSelf: "flex-end",
            }}
          >
            {copiedField === "all" ? <Check style={{ width: 11, height: 11 }} /> : <Copy style={{ width: 11, height: 11 }} />}
            {copiedField === "all" ? "Copied" : "Copy details"}
          </button>
          {(statusLabel || meetingTime) && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {statusLabel && (
                <span style={{
                  fontSize: 10.5, fontWeight: 700, padding: "3px 8px", borderRadius: 5,
                  background: statusColor?.bg || "#f1f5f9", color: statusColor?.text || L.muted,
                }}>{statusLabel}</span>
              )}
              {meetingTime && (
                <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10.5, fontWeight: 700, padding: "3px 8px", borderRadius: 5, background: "#dbeafe", color: "#1e40af" }}>
                  <CalendarClock style={{ width: 11, height: 11 }} /> {meetingTime}
                </span>
              )}
            </div>
          )}
          {lead.contact_name && lead.contact_name !== "there" && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: L.text, fontWeight: 600 }}>
              {lead.contact_name}
              <CopyIcon field="name" value={lead.contact_name} />
            </div>
          )}
          {lead.email && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: L.muted }}>
              <Mail style={{ width: 11, height: 11, flexShrink: 0 }} /> <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{lead.email}</span>
              <CopyIcon field="email" value={lead.email} />
            </div>
          )}
          {lead.phone && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: L.muted }}>
              <Phone style={{ width: 11, height: 11, flexShrink: 0 }} /> {lead.phone}
              <CopyIcon field="phone" value={lead.phone} />
            </div>
          )}
          {lead.website && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: L.muted, overflow: "hidden" }}>
              <Globe style={{ width: 11, height: 11, flexShrink: 0 }} /> <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{lead.website}</span>
            </div>
          )}
          {lead.location && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: L.muted }}>
              <MapPin style={{ width: 11, height: 11, flexShrink: 0 }} /> {lead.location}
            </div>
          )}
          {lastTouchpoint && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: L.dimmed }}>
              <Clock style={{ width: 11, height: 11, flexShrink: 0 }} /> Last contact: {lastTouchpoint}
            </div>
          )}
          {latestNote && (
            <div style={{ display: "flex", alignItems: "flex-start", gap: 6, fontSize: 11.5, color: L.muted }}>
              <StickyNote style={{ width: 11, height: 11, flexShrink: 0, marginTop: 1 }} />
              <span style={{ flex: 1 }}>{summaryLoading ? "Summarising…" : (noteSummary || latestNote.text.slice(0, 120))}</span>
              <CopyIcon field="notes" value={noteEntries.map((n) => (n.label ? `[${n.label}] ${n.text}` : n.text)).join("\n")} />
            </div>
          )}
          {(olderNotes.length > 0 || lead.notes) && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              {olderNotes.length > 0 && (
                <button
                  onClick={(e) => { e.stopPropagation(); setShowAllNotes((s) => !s); }}
                  style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 10.5, fontWeight: 700, color: L.dimmed }}
                >
                  {showAllNotes ? "Hide earlier notes" : `${olderNotes.length} earlier note${olderNotes.length !== 1 ? "s" : ""}`}
                </button>
              )}
              {lead.notes && (
                <button
                  onClick={(e) => { e.stopPropagation(); setShowRawNotes((s) => !s); }}
                  style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 10.5, fontWeight: 700, color: L.dimmed }}
                >
                  {showRawNotes ? "Hide raw notes" : "Raw notes"}
                </button>
              )}
            </div>
          )}
          {showAllNotes && olderNotes.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {olderNotes.map((entry, i) => (
                <span key={i} style={{ fontSize: 11, color: L.dimmed, whiteSpace: "pre-wrap" }}>{entry.text}</span>
              ))}
            </div>
          )}
          {showRawNotes && lead.notes && (
            <div style={{ display: "flex", flexDirection: "column", gap: 4, background: "#f8fafc", border: `1px solid ${L.border}`, padding: "6px 8px" }}>
              <pre style={{ margin: 0, fontFamily: "inherit", fontSize: 11, color: L.dimmed, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{lead.notes}</pre>
              <button
                onClick={copyRawNotes}
                style={{
                  display: "flex", alignItems: "center", gap: 5, fontSize: 10.5, fontWeight: 700,
                  color: copiedField === "rawNotes" ? "var(--green)" : L.muted, background: "#ffffff", border: `1px solid ${L.border}`,
                  padding: "4px 8px", cursor: "pointer", alignSelf: "flex-end",
                }}
              >
                {copiedField === "rawNotes" ? <Check style={{ width: 10, height: 10 }} /> : <Copy style={{ width: 10, height: 10 }} />}
                {copiedField === "rawNotes" ? "Copied" : "Copy raw notes"}
              </button>
            </div>
          )}
          {missingDetails && (
            <button
              onClick={handleFindDetails}
              disabled={findingDetails}
              style={{
                display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 700,
                color: "#1e40af", background: "#dbeafe", border: "none", padding: "6px 10px",
                cursor: findingDetails ? "default" : "pointer", marginTop: 4, width: "100%", justifyContent: "center",
              }}
            >
              <Search style={{ width: 11, height: 11 }} /> {findingDetails ? "Searching…" : "Find contact details"}
            </button>
          )}
          {findResult && (
            <div style={{ fontSize: 11, color: L.muted, textAlign: "center" }}>{findResult}</div>
          )}
          {sends.length > 0 && (
            <div>
              <button
                onClick={(e) => { e.stopPropagation(); setShowSends((s) => !s); }}
                style={{
                  display: "flex", alignItems: "center", gap: 5, background: "none", border: "none", padding: 0,
                  cursor: "pointer", fontSize: 10.5, fontWeight: 700, color: L.dimmed,
                }}
              >
                <Send style={{ width: 11, height: 11 }} /> {sends.length} email{sends.length !== 1 ? "s" : ""} sent{showSends ? " (hide)" : ""}
              </button>
              {showSends && (
                <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 6 }}>
                  {sends.map((s) => (
                    <details key={s.id} onClick={(e) => e.stopPropagation()} style={{ border: `1px solid ${L.border}`, background: "#f8fafc" }}>
                      <summary style={{ padding: "6px 8px", cursor: "pointer", fontSize: 11 }}>
                        <span style={{ fontWeight: 700, color: L.text }}>{s.subject}</span>
                        <span style={{ color: L.dimmed, marginLeft: 6 }}>{formatDateTime(s.sent_at)}</span>
                      </summary>
                      <div
                        style={{ padding: "8px 10px", borderTop: `1px solid ${L.border}`, fontFamily: "Arial,Helvetica,sans-serif", fontSize: 12.5, color: L.text, lineHeight: 1.5 }}
                        dangerouslySetInnerHTML={{ __html: stripTrackingForDisplay(s.body_html) }}
                      />
                    </details>
                  ))}
                </div>
              )}
            </div>
          )}
          {lead.status === "booked" && (
            <Link
              href={`/dashboard/brain?prepLeadId=${lead.lead_id}`}
              onClick={(e) => e.stopPropagation()}
              style={{
                display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 700,
                color: "#15803d", background: "#dcfce7", border: "none", padding: "6px 10px",
                cursor: "pointer", marginTop: 4, width: "100%", justifyContent: "center", textDecoration: "none",
              }}
            >
              <ClipboardList style={{ width: 11, height: 11 }} /> Prep this call
            </Link>
          )}
          <InlineCallLogger lead={lead} onSaved={onLeadUpdated} />
          <button
            onClick={(e) => { e.stopPropagation(); onFollowUp(lead.lead_id); }}
            style={{
              display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 700,
              color: "#7c3aed", background: "#ede9fe", border: "none", padding: "6px 10px",
              cursor: "pointer", marginTop: 4, width: "100%", justifyContent: "center",
            }}
          >
            <Sparkles style={{ width: 11, height: 11 }} /> Craft Follow-Up Email
          </button>
          <Link href={`/dashboard/leads/${lead.lead_id}`} style={{
            display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 700, color: "var(--accent)", marginTop: 4, textDecoration: "none",
          }}>
            Open full record <ExternalLink style={{ width: 11, height: 11 }} />
          </Link>
        </div>
      )}
    </div>
  );
}

function KanbanColumn({
  col, leads, engagement, sends, expandedId, onToggle, onDragStart, onFollowUp, onLeadUpdated, onDrop, dropDisabled, isDragOver, onDragOverColumn, onDragLeaveColumn,
}: {
  col: Column; leads: Lead[]; engagement: Record<string, EngagementSummary>; sends: Record<string, EmailSend[]>;
  expandedId: string | null; onToggle: (id: string) => void; onDragStart: (lead: Lead) => (e: React.DragEvent) => void;
  onFollowUp: (id: string) => void; onLeadUpdated: (lead: Lead) => void;
  onDrop: () => void; dropDisabled: boolean; isDragOver: boolean;
  onDragOverColumn: () => void; onDragLeaveColumn: () => void;
}) {
  return (
    <div
      style={{ flex: "0 0 220px", width: 220, display: "flex", flexDirection: "column", gap: 8 }}
      onDragOver={(e) => { if (dropDisabled) return; e.preventDefault(); onDragOverColumn(); }}
      onDragLeave={onDragLeaveColumn}
      onDrop={(e) => { if (dropDisabled) return; e.preventDefault(); onDragLeaveColumn(); onDrop(); }}
    >
      <div style={{
        background: L.surface, border: `1px solid ${L.border}`,
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "10px 14px",
      }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: L.text }}>{col.label}</span>
        <span style={{ fontSize: 20, fontWeight: 800, color: L.text }}>{leads.length}</span>
      </div>
      <div style={{
        display: "flex", flexDirection: "column", gap: 8, minHeight: 80, padding: 4,
        background: isDragOver ? "var(--accent-tint)" : "transparent",
        border: isDragOver ? "1px dashed var(--accent)" : "1px dashed transparent",
        transition: "background 0.1s, border 0.1s",
      }}>
        {leads.length === 0 ? (
          <div style={{ padding: 20, textAlign: "center", color: L.dimmed, fontSize: 12, background: "#f8fafc", border: `1px dashed ${L.border}` }}>Empty</div>
        ) : (
          leads.map(lead => (
            <LeadCard
              key={lead.lead_id}
              lead={lead}
              engagement={engagement}
              sends={sends[lead.lead_id] || []}
              expanded={expandedId === lead.lead_id}
              onToggle={() => onToggle(lead.lead_id)}
              onDragStart={onDragStart(lead)}
              onFollowUp={onFollowUp}
              onLeadUpdated={onLeadUpdated}
            />
          ))
        )}
      </div>
    </div>
  );
}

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

// Matches the signature sendResendFollowup (lib/email.ts) appends to every
// outgoing email itself — shown in the review panel for an accurate
// preview, stripped back off before the actual send so it isn't doubled.
const SIGN_OFF = "Cheers,\nLucky\nFounder, LS Growth\n021 028 20190 | lsgrowth.agency";

// Slides in from the right the moment a card gets dragged into "Call
// Booked" — reads whatever notes are already on the lead (no extra typing,
// no date picker) and crafts the same kind of follow-up email the
// /dashboard/cold-call page generates, ready to review and send in one
// click. No separate "generate" button to find or click first.
function AutoFollowUpPanel({
  lead, loading, error, draft, meetingDateTime, sending, onChange, onMeetingDateTimeChange, onSend, onClose,
}: {
  lead: Lead; loading: boolean; error: string | null; draft: { subject: string; bodyText: string } | null;
  meetingDateTime: string; sending: boolean; onChange: (draft: { subject: string; bodyText: string }) => void;
  onMeetingDateTimeChange: (value: string) => void;
  onSend: () => void; onClose: () => void;
}) {
  return (
    <div
      style={{
        position: "fixed", top: 0, right: 0, height: "100vh", width: 400, maxWidth: "92vw",
        background: L.surface, borderLeft: `1px solid ${L.border}`, boxShadow: "-8px 0 24px rgba(15,23,42,0.12)",
        zIndex: 1000, display: "flex", flexDirection: "column",
      }}
    >
      <div style={{ padding: "14px 16px", borderBottom: `1px solid ${L.border}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <p style={{ fontSize: 13, fontWeight: 800, color: L.text }}>{lead.company}</p>
          <p style={{ fontSize: 11, color: L.muted, marginTop: 2 }}>Call booked — review the follow-up before it sends</p>
        </div>
        <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 18, color: L.muted, lineHeight: 1 }}>×</button>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        {loading && <p style={{ fontSize: 13, color: L.muted }}>Reading notes and writing the follow-up…</p>}
        {error && <p style={{ fontSize: 13, color: "#dc2626" }}>{error}</p>}
        {draft && (
          <>
            <label style={{ fontSize: 10.5, fontWeight: 700, color: L.muted }}>MEETING DATE/TIME</label>
            <p style={{ fontSize: 10.5, color: L.dimmed, margin: 0 }}>
              The email may have guessed this wrong — set or fix it here, same as the cold-call page. Leave it set to book the real calendar invite when you send.
            </p>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <CalendarClock style={{ width: 13, height: 13, color: L.dimmed, flexShrink: 0 }} />
              <input
                type="datetime-local"
                value={meetingDateTime}
                onChange={(e) => onMeetingDateTimeChange(e.target.value)}
                style={{ fontSize: 12, padding: "6px 8px", border: `1px solid ${L.border}`, borderRadius: 6, flex: 1 }}
              />
            </div>
            <label style={{ fontSize: 10.5, fontWeight: 700, color: L.muted }}>SUBJECT</label>
            <input
              value={draft.subject}
              onChange={(e) => onChange({ ...draft, subject: e.target.value })}
              style={{ fontSize: 13, padding: "8px 10px", border: `1px solid ${L.border}`, borderRadius: 6, fontWeight: 700 }}
            />
            <label style={{ fontSize: 10.5, fontWeight: 700, color: L.muted }}>EMAIL</label>
            <textarea
              value={draft.bodyText}
              onChange={(e) => onChange({ ...draft, bodyText: e.target.value })}
              rows={14}
              style={{ fontSize: 12.5, padding: "8px 10px", border: `1px solid ${L.border}`, borderRadius: 6, resize: "vertical", fontFamily: "inherit", lineHeight: 1.5, flex: 1 }}
            />
          </>
        )}
      </div>
      {draft && (
        <div style={{ padding: 16, borderTop: `1px solid ${L.border}` }}>
          <button
            onClick={onSend}
            disabled={sending}
            style={{
              width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
              fontSize: 13, fontWeight: 700, color: "#fff", background: "#15803d",
              border: "none", borderRadius: 8, padding: "10px 14px", cursor: "pointer", opacity: sending ? 0.6 : 1,
            }}
          >
            <Send style={{ width: 13, height: 13 }} /> {sending ? "Sending…" : "Yeah, send it"}
          </button>
        </div>
      )}
    </div>
  );
}

export default function PipelineBoard({
  sections: initialSections, columns, engagement, sends = {}, activeSource,
}: {
  sections: Section[]; columns: Column[]; engagement: Record<string, EngagementSummary>; sends?: Record<string, EmailSend[]>; activeSource: string;
}) {
  const [sections, setSections] = useState(initialSections);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const draggingId = useRef<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [followUpId, setFollowUpId] = useState<string | null>(null);

  const [autoDraftLead, setAutoDraftLead] = useState<Lead | null>(null);
  const [autoDraft, setAutoDraft] = useState<{ subject: string; bodyText: string } | null>(null);
  const [autoMeetingDateTime, setAutoMeetingDateTime] = useState("");
  const [autoDraftLoading, setAutoDraftLoading] = useState(false);
  const [autoDraftError, setAutoDraftError] = useState<string | null>(null);
  const [autoSending, setAutoSending] = useState(false);

  const followUpLead = followUpId
    ? sections.flatMap(s => s.leads).find(l => l.lead_id === followUpId) || null
    : null;

  function toggle(id: string) {
    setExpandedId(prev => (prev === id ? null : id));
  }

  function handleLeadUpdated(updated: Lead) {
    setSections(prev => prev.map(s => ({
      ...s,
      leads: s.leads.map(l => (l.lead_id === updated.lead_id ? updated : l)),
    })));
  }

  function dragStart(lead: Lead) {
    return (e: React.DragEvent) => {
      draggingId.current = lead.lead_id;
      e.dataTransfer.setData("text/plain", lead.lead_id);
      e.dataTransfer.effectAllowed = "move";
    };
  }

  async function handleDrop(sectionKey: string, columnKey: string) {
    const id = draggingId.current;
    draggingId.current = null;
    if (!id) return;

    // Find the lead BEFORE updating state (setSections updater runs async,
    // so we can't rely on side-effects inside it to know what to save)
    const lead = sections
      .flatMap(s => s.leads)
      .find(l => l.lead_id === id);
    if (!lead || lead.status === columnKey) return;

    // Optimistic UI update
    setSections(prev => prev.map(s => ({
      ...s,
      leads: s.leads.map(l =>
        l.lead_id === id ? { ...l, status: columnKey as Lead["status"] } : l
      ),
    })));

    // Persist to DB
    try {
      const res = await fetch(`/api/leads/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: columnKey }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `HTTP ${res.status}`);
      }
    } catch (err) {
      console.error("Status save failed:", err);
      alert(`Couldn't save: ${err instanceof Error ? err.message : "unknown error"} — refresh and try again.`);
      return;
    }

    if (columnKey === "booked") {
      setAutoDraftLead(lead);
      setAutoDraft(null);
      setAutoMeetingDateTime("");
      setAutoDraftError(null);
      setAutoDraftLoading(true);
      try {
        const genRes = await fetch(`/api/leads/${id}/generate-followup`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ callNotes: "" }),
        });
        const genData = await genRes.json();
        if (!genRes.ok) setAutoDraftError(genData.error || "Couldn't generate an email.");
        // sendResendFollowup (called on send) always appends this exact
        // signature itself — shown here too so what's reviewed matches
        // what actually goes out, and stripped back off in handleAutoSend
        // before sending so it isn't duplicated.
        else setAutoDraft({ subject: genData.subject, bodyText: `${htmlToPlain(genData.bodyHtml)}\n\n${SIGN_OFF}` });
      } catch {
        setAutoDraftError("Couldn't generate an email, try again.");
      } finally {
        setAutoDraftLoading(false);
      }
    }
  }

  async function handleAutoSend() {
    if (!autoDraftLead || !autoDraft) return;
    setAutoSending(true);
    try {
      const bodyWithoutSignOff = autoDraft.bodyText.endsWith(SIGN_OFF)
        ? autoDraft.bodyText.slice(0, -SIGN_OFF.length).trim()
        : autoDraft.bodyText;
      const res = await fetch(`/api/leads/${autoDraftLead.lead_id}/followup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: autoDraft.subject,
          bodyHtml: plainToHtml(bodyWithoutSignOff),
          meetingDateTime: autoMeetingDateTime || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.sendError) {
        setAutoDraftError(data.error || data.sendError || "Send failed.");
        return;
      }
      if (data.meetingError) {
        setAutoDraftError(`Email sent, but calendar booking failed: ${data.meetingError}`);
        return;
      }
      setAutoDraftLead(null);
      setAutoDraft(null);
      setAutoMeetingDateTime("");
    } catch {
      setAutoDraftError("Send failed, try again.");
    } finally {
      setAutoSending(false);
    }
  }

  return (
    <>
    {followUpLead && (
      <FollowUpModal
        leadId={followUpLead.lead_id}
        company={followUpLead.company}
        onClose={() => setFollowUpId(null)}
      />
    )}
    {autoDraftLead && (
      <AutoFollowUpPanel
        lead={autoDraftLead}
        loading={autoDraftLoading}
        error={autoDraftError}
        draft={autoDraft}
        meetingDateTime={autoMeetingDateTime}
        sending={autoSending}
        onChange={setAutoDraft}
        onMeetingDateTimeChange={setAutoMeetingDateTime}
        onSend={handleAutoSend}
        onClose={() => { setAutoDraftLead(null); setAutoDraft(null); setAutoMeetingDateTime(""); setAutoDraftError(null); }}
      />
    )}
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {sections.map(section => {
        const grouped = groupByStatus(section.leads, columns, activeSource);
        const convertedCount = (grouped.closed || []).length;
        const conversionRate = section.leads.length ? Math.round((convertedCount / section.leads.length) * 100) : null;
        return (
          <div key={section.key} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: L.text }}>{section.label}</span>
              <span style={{ fontSize: 10.5, fontWeight: 700, padding: "1px 7px", background: "#e2e8f0", color: L.muted }}>{section.leads.length}</span>
              <div style={{ flex: 1, height: 1, background: L.border }} />
            </div>
            {activeSource === "meta_ads" && (
              <div style={{ display: "flex", gap: 18, fontSize: 11.5, color: L.muted, marginBottom: 2 }}>
                <span>Intake leads: <strong style={{ color: L.text }}>{section.leads.length}</strong></span>
                <span>Converted leads: <strong style={{ color: L.text }}>{convertedCount}</strong></span>
                <span>Conversion rate: <strong style={{ color: L.text }}>{conversionRate === null ? "—" : `${conversionRate}%`}</strong></span>
              </div>
            )}
            <div style={{ display: "flex", gap: 12, alignItems: "start", overflowX: "auto", paddingBottom: 8 }}>
              {columns.map(col => {
                const dropKey = `${section.key}:${col.key}`;
                return (
                  <KanbanColumn
                    key={col.key}
                    col={col}
                    leads={grouped[col.key]}
                    engagement={engagement}
                    sends={sends}
                    expandedId={expandedId}
                    onToggle={toggle}
                    onDragStart={dragStart}
                    onFollowUp={(id) => setFollowUpId(id)}
                    onLeadUpdated={handleLeadUpdated}
                    dropDisabled={false}
                    isDragOver={dragOverKey === dropKey}
                    onDragOverColumn={() => setDragOverKey(dropKey)}
                    onDragLeaveColumn={() => setDragOverKey(prev => (prev === dropKey ? null : prev))}
                    onDrop={() => handleDrop(section.key, col.key)}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
    </>
  );
}
