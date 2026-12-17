"use client";

import Link from "next/link";
import { OnboardingClient, SalesCall } from "@/lib/types";

const L = { surface: "#ffffff", border: "#e2e8f0", text: "#0f172a", muted: "#64748b", dimmed: "#94a3b8" };

function pill(bg: string, color: string, label: string) {
  return (
    <span style={{ fontSize: 10.5, fontWeight: 700, padding: "3px 9px", borderRadius: 20, background: bg, color, whiteSpace: "nowrap" }}>
      {label}
    </span>
  );
}

const DONE = { bg: "#dcfce7", color: "#166534" };
const PENDING = { bg: "#fef3c7", color: "#92400e" };
const NONE = { bg: "#f1f5f9", color: "#94a3b8" };

function recapPill(status: SalesCall["recap_status"] | undefined) {
  if (!status || status === "none") return pill(NONE.bg, NONE.color, "No recap");
  if (status === "pending") return pill(PENDING.bg, PENDING.color, "Recap pending");
  return pill(DONE.bg, DONE.color, "Recap sent");
}

function contentEmailPill(status: OnboardingClient["kickoff_email_status"]) {
  if (status === "sent") return pill(DONE.bg, DONE.color, "Content email sent");
  if (status === "pending") return pill(PENDING.bg, PENDING.color, "Content email pending");
  return pill(NONE.bg, NONE.color, "No content email");
}

function creativesPill(receivedAt: string | null) {
  if (receivedAt) return pill(DONE.bg, DONE.color, "Content received");
  return pill(NONE.bg, NONE.color, "Awaiting content");
}

function callPill(completedAt: string | null) {
  if (completedAt) return pill(DONE.bg, DONE.color, "Onboarding call done");
  return pill(PENDING.bg, PENDING.color, "Onboarding call pending");
}

function handoverPill(status: OnboardingClient["handover_status"]) {
  if (status === "sent") return pill(DONE.bg, DONE.color, "Handed over");
  if (status === "failed") return pill(PENDING.bg, PENDING.color, "Handover failed");
  return null;
}

// Deliberately just the list — same row data as the "Overview" tab on
// /dashboard/onboarding (components/onboarding/OnboardingTabs.tsx), minus
// the Client Accounts tab, which stays on the full dashboard. Clicking a row
// still goes to the real detail page; this is a status glance, not a rebuild.
//
// The pill order mirrors the actual post-sales-call pipeline (see the
// "LS Growth Onboarding Flow" board): recap email -> content-request email
// (still "kickoff" in the DB/code, see lib/onboardingKickoffEmail.ts) ->
// content actually received -> onboarding call -> handover. Calendar/Page/
// Ads Manager access isn't shown here since it's handled live on the
// onboarding call now and already has its own detail on the Client
// Accounts tab, not a status worth tracking on this glance view.
export default function OnboardingList({ clients, callsById = {} }: { clients: OnboardingClient[]; callsById?: Record<string, SalesCall> }) {
  if (clients.length === 0) {
    return (
      <div className="surface-card" style={{ padding: 32, textAlign: "center", color: "#94a3b8", fontSize: 13 }}>
        No onboarding clients yet — these get created automatically once a sales call closes a deal.
      </div>
    );
  }

  return (
    <div style={{ background: L.surface, border: `1px solid ${L.border}` }}>
      {clients.map((client) => {
        const call = client.sales_call_id ? callsById[client.sales_call_id] : undefined;
        return (
          <Link
            key={client.id}
            href={`/dashboard/sales-calls/onboarding/${client.id}`}
            className="row-hover"
            style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 18px", borderBottom: `1px solid ${L.border}`, textDecoration: "none", color: "inherit", flexWrap: "wrap" }}
          >
            <div style={{ minWidth: 0, flex: "1 1 200px" }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: L.text }}>{client.company}</div>
              <div style={{ fontSize: 12, color: L.muted }}>{client.name}{client.trade ? ` · ${client.trade}` : ""}</div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, flex: "2 1 420px", justifyContent: "flex-end" }}>
              {recapPill(call?.recap_status)}
              {contentEmailPill(client.kickoff_email_status)}
              {creativesPill(client.creatives_received_at)}
              {callPill(client.onboarding_call_completed_at)}
              {handoverPill(client.handover_status)}
            </div>
          </Link>
        );
      })}
    </div>
  );
}
