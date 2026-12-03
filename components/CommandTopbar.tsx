"use client";

// Same visual chrome as the original dashboard's Topbar (components/Topbar.tsx)
// but without its ⌘K search modal — that search lists the old dashboard's
// pages, which have nothing to do with this one. Four pages don't need search.
export default function CommandTopbar({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header className="dashboard-page-topbar" style={{
      height: 64, display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "0 28px", position: "sticky", top: 0, zIndex: 10,
      background: "rgba(255,255,255,0.92)", backdropFilter: "blur(8px)",
      borderBottom: "1px solid #e6eaf0", boxShadow: "0 1px 2px rgba(15,23,42,0.04)", gap: 12, flexWrap: "wrap",
    }}>
      <div style={{ display: "flex", alignItems: "stretch", gap: 14, minWidth: 0 }}>
        <div style={{ width: 4, borderRadius: 2, background: "var(--accent)", alignSelf: "stretch", flexShrink: 0 }} />
        <div style={{ minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <h1 style={{ fontSize: 19, fontWeight: 800, color: "#0f172a", textTransform: "uppercase", letterSpacing: "0.04em", lineHeight: 1, whiteSpace: "nowrap" }}>
            {title}
          </h1>
          {subtitle && <p style={{ fontSize: 11.5, color: "#94a3b8", marginTop: 3, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{subtitle}</p>}
        </div>
      </div>

      <div style={{
        width: 36, height: 36, borderRadius: 10,
        background: "linear-gradient(135deg, #1e293b, #0f172a)", color: "#fff",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: 11, fontWeight: 800, letterSpacing: "0.04em", flexShrink: 0,
        boxShadow: "0 2px 6px rgba(15,23,42,0.25)",
      }}>
        LS
      </div>
    </header>
  );
}
