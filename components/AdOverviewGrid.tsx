"use client";

const L = { surface: "#ffffff", border: "#e2e8f0", text: "#0f172a", muted: "#64748b", dimmed: "#94a3b8" };

interface BestCreative {
  name: string;
  imageUrl: string | null;
  leads: number | null;
  costPerLead: number | null;
  spend: number;
}

export type ClientCardData = {
  id: string;
  name: string;
  owner: string | null;
  nextPaymentDueDate: string | null;
  lastPaidAt: string | null;
  monthlyFee: number | null;
} & (
  | { hasAdAccount: false }
  | { hasAdAccount: true; error: string }
  | {
      hasAdAccount: true;
      spend7d: number;
      leads7d: number;
      spend30d: number;
      leads30d: number;
      flagged: boolean;
      flagReason: string | null;
      bestCreative: BestCreative | null;
    }
);

function todayISODate(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());
}

function daysBetween(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split("-").map(Number);
  const [ty, tm, td] = toIso.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

function paymentStatus(dueDate: string | null, today: string): { label: string; bg: string; color: string } {
  if (!dueDate) return { label: "No due date set", bg: "#f1f5f9", color: L.dimmed };
  const days = daysBetween(today, dueDate);
  if (days < 0) return { label: `Overdue ${-days}d`, bg: "#fef2f2", color: "#b91c1c" };
  if (days === 0) return { label: "Due today", bg: "#fff7ed", color: "#c2410c" };
  if (days <= 3) return { label: `Due in ${days}d`, bg: "#fffbeb", color: "#b45309" };
  return { label: `Due ${dueDate}`, bg: "#f0fdf4", color: "#15803d" };
}

export default function AdOverviewGrid({ clients }: { clients: ClientCardData[] }) {
  const today = todayISODate();
  const flaggedClients = clients.filter((c) => c.hasAdAccount && "flagged" in c && c.flagged);
  const erroredClients = clients.filter((c) => c.hasAdAccount && "error" in c);

  return (
    <div style={{ padding: "0 28px 60px" }}>
      {(flaggedClients.length > 0 || erroredClients.length > 0) && (
        <div style={{ marginBottom: 20, display: "flex", flexDirection: "column", gap: 8 }}>
          {flaggedClients.map((c) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "#b91c1c" }}>⚠ {c.name}</span>
              <span style={{ fontSize: 12.5, color: "#991b1b" }}>{"flagReason" in c ? c.flagReason : ""}</span>
            </div>
          ))}
          {erroredClients.map((c) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "#b45309" }}>⚠ {c.name}</span>
              <span style={{ fontSize: 12.5, color: "#92400e" }}>{"error" in c ? c.error : ""}</span>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
        {clients.map((c) => {
          const pay = paymentStatus(c.nextPaymentDueDate, today);
          return (
            <div key={c.id} style={{ background: L.surface, border: `1px solid ${c.hasAdAccount && "flagged" in c && c.flagged ? "#fecaca" : L.border}`, borderRadius: 12, overflow: "hidden" }}>
              <div style={{ padding: "14px 16px", borderBottom: `1px solid ${L.border}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontSize: 14.5, fontWeight: 800, color: L.text }}>{c.name}</p>
                  {c.owner && <p style={{ fontSize: 10.5, color: L.dimmed, fontWeight: 600 }}>Run by {c.owner}</p>}
                </div>
                {c.hasAdAccount && "flagged" in c && c.flagged && (
                  <span style={{ fontSize: 10, fontWeight: 700, color: "#b91c1c", background: "#fef2f2", borderRadius: 20, padding: "3px 8px" }}>NEEDS ATTENTION</span>
                )}
              </div>

              <div style={{ padding: 16 }}>
                {!c.hasAdAccount ? (
                  <p style={{ fontSize: 12.5, color: L.dimmed }}>No Meta ad account connected yet.</p>
                ) : "error" in c ? (
                  <p style={{ fontSize: 12.5, color: "#b45309" }}>Couldn&apos;t load ad data: {c.error}</p>
                ) : (
                  <>
                    <div style={{ display: "flex", gap: 20, marginBottom: 10 }}>
                      <div>
                        <p style={{ fontSize: 10, color: L.dimmed, textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 700 }}>Leads (7d)</p>
                        <p style={{ fontSize: 17, fontWeight: 800, color: c.leads7d === 0 ? "#b91c1c" : L.text }}>{c.leads7d}</p>
                      </div>
                      <div>
                        <p style={{ fontSize: 10, color: L.dimmed, textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 700 }}>CPL (7d)</p>
                        <p style={{ fontSize: 17, fontWeight: 800, color: L.text }}>{c.leads7d > 0 ? `$${(c.spend7d / c.leads7d).toFixed(2)}` : "—"}</p>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 20, marginBottom: 14, paddingTop: 10, borderTop: `1px dashed ${L.border}` }}>
                      <div>
                        <p style={{ fontSize: 10, color: L.dimmed, textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 700 }}>Leads (30d)</p>
                        <p style={{ fontSize: 15, fontWeight: 700, color: L.text }}>{c.leads30d}</p>
                      </div>
                      <div>
                        <p style={{ fontSize: 10, color: L.dimmed, textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 700 }}>CPL (30d)</p>
                        <p style={{ fontSize: 15, fontWeight: 700, color: L.text }}>{c.leads30d > 0 ? `$${(c.spend30d / c.leads30d).toFixed(2)}` : "—"}</p>
                      </div>
                    </div>

                    <p style={{ fontSize: 10, color: L.dimmed, textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 700, marginBottom: 6 }}>Best creative (30d)</p>
                    {c.bestCreative && c.bestCreative.leads ? (
                      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                        {c.bestCreative.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={c.bestCreative.imageUrl} alt={c.bestCreative.name} style={{ width: 52, height: 52, borderRadius: 8, objectFit: "cover", border: `1px solid ${L.border}`, flexShrink: 0 }} />
                        ) : (
                          <div style={{ width: 52, height: 52, borderRadius: 8, background: "#f1f5f9", flexShrink: 0 }} />
                        )}
                        <div style={{ minWidth: 0 }}>
                          <p style={{ fontSize: 12.5, fontWeight: 600, color: L.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 200 }}>{c.bestCreative.name}</p>
                          <p style={{ fontSize: 11.5, color: L.muted }}>
                            {c.bestCreative.leads} leads{c.bestCreative.costPerLead ? ` · $${c.bestCreative.costPerLead.toFixed(2)}/lead` : ""}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p style={{ fontSize: 12.5, color: L.dimmed }}>No creative with a tracked lead in the last 30 days.</p>
                    )}
                  </>
                )}
              </div>

              <div style={{ padding: "12px 16px", borderTop: `1px solid ${L.border}`, background: "#f8fafc", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontSize: 10, color: L.dimmed, textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 700 }}>Payment</p>
                  <p style={{ fontSize: 11.5, color: L.muted }}>
                    {c.monthlyFee ? `$${c.monthlyFee}/mo` : "Fee not set"} · last paid {c.lastPaidAt || "—"}
                  </p>
                </div>
                <span style={{ fontSize: 11, fontWeight: 700, color: pay.color, background: pay.bg, padding: "4px 10px", borderRadius: 20, whiteSpace: "nowrap" }}>{pay.label}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
