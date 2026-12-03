import CommandSidebar from "@/components/CommandSidebar";

// The new, deliberately minimal dashboard. Lives entirely separately from
// /dashboard (its own sidebar, its own pages) so the original app stays
// untouched — see components/Sidebar.tsx's /command exclusion.
export default function CommandLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#f4f6f9" }}>
      <CommandSidebar />
      <div className="dashboard-content" style={{ flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}
