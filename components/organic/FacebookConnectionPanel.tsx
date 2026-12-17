"use client";

import { useState } from "react";

const L = { border: "#e2e8f0", muted: "#64748b", dimmed: "#94a3b8" };

interface Props {
  connectedPageName: string | null;
  pendingId: string | null;
  pendingPages: { id: string; name: string }[];
  justConnected: string | null;
  connectError: string | null;
}

// Connects LS Growth's own Facebook Page so the weekly content-idea job
// (lib/organicContentIdeas.ts) can read recent comments. Separate from any
// client Page connection — this is the agency's own.
export default function FacebookConnectionPanel({ connectedPageName, pendingId, pendingPages, justConnected, connectError }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  async function pickPage(pageId: string) {
    if (!pendingId) return;
    setConfirming(true);
    setConfirmError(null);
    try {
      const res = await fetch("/api/organic-content/facebook-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pendingId, pageId }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Could not confirm");
      window.location.href = "/command/organic";
    } catch (e) {
      setConfirmError(e instanceof Error ? e.message : "Could not confirm Page");
      setConfirming(false);
    }
  }

  if (pendingId && pendingPages.length > 0) {
    return (
      <div style={{ border: `1px solid ${L.border}`, borderRadius: 10, padding: "14px 18px", marginBottom: 16, background: "#fffbeb" }}>
        <p style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Which Page is LS Growth's?</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {pendingPages.map((p) => (
            <button
              key={p.id}
              onClick={() => pickPage(p.id)}
              disabled={confirming}
              style={{ padding: "6px 12px", fontSize: 12, fontWeight: 600, border: `1px solid ${L.border}`, borderRadius: 8, background: "#fff", cursor: "pointer" }}
            >
              {p.name}
            </button>
          ))}
        </div>
        {confirmError && <p style={{ color: "#b91c1c", fontSize: 12, marginTop: 8 }}>{confirmError}</p>}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16, fontSize: 12.5, color: L.muted }}>
      {connectedPageName ? (
        <span>📘 Comment-mining connected to <strong>{connectedPageName}</strong></span>
      ) : (
        <>
          <span style={{ color: L.dimmed }}>Facebook not connected — weekly ideas will only use creator videos, not your own post comments.</span>
          <a
            href="/api/organic-content/facebook-connect"
            style={{ padding: "5px 12px", fontSize: 12, fontWeight: 700, color: "#fff", background: "var(--accent)", borderRadius: 8, textDecoration: "none" }}
          >
            Connect Facebook
          </a>
        </>
      )}
      {justConnected && <span style={{ color: "#166534", fontWeight: 600 }}>Connected to {justConnected} ✓</span>}
      {connectError && <span style={{ color: "#b91c1c" }}>{connectError}</span>}
    </div>
  );
}
