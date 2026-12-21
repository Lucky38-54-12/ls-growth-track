import { SalesCall } from "@/lib/types";

const L = { surface: "#ffffff", border: "#e2e8f0", text: "#0f172a", muted: "#64748b" };

// A single, obvious way to get to the agreement doc from the onboarding
// page — the link already existed buried inside ClientCallPanel's
// recap/agreement panel, but Lucky wanted a dedicated section here so he
// doesn't have to go hunting for it while running onboarding.
export default function AgreementCard({ agreementStatus, agreementDocUrl }: { agreementStatus: SalesCall["agreement_status"] | undefined; agreementDocUrl: string | null | undefined }) {
  return (
    <div style={{ background: L.surface, border: `1px solid ${L.border}`, borderRadius: 10, padding: "20px 24px", marginBottom: 20 }}>
      <h3 style={{ fontSize: 13, fontWeight: 700, color: L.text, marginBottom: 4 }}>Agreement</h3>
      {agreementStatus === "generated" && agreementDocUrl ? (
        <>
          <p style={{ fontSize: 12.5, color: L.muted, marginBottom: 14 }}>Drafted and ready — opens in a new tab, doesn't leave this page.</p>
          <a
            href={agreementDocUrl}
            target="_blank"
            rel="noreferrer"
            style={{ display: "inline-block", padding: "9px 16px", background: "var(--accent)", border: "none", borderRadius: 7, color: "#fff", fontSize: 13, fontWeight: 700, textDecoration: "none" }}
          >
            Open agreement →
          </a>
        </>
      ) : agreementStatus === "failed" ? (
        <p style={{ fontSize: 12.5, color: "#991b1b" }}>Agreement doc generation failed — use the agreement maker manually.</p>
      ) : (
        <p style={{ fontSize: 12.5, color: L.muted }}>No agreement generated yet for this client.</p>
      )}
    </div>
  );
}
