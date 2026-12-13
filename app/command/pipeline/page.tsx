import { createSupabaseClient, fetchAllRows } from "@/lib/supabase";
import { Lead, EmailEvent, EmailSend, EngagementSummary } from "@/lib/types";
import CommandTopbar from "@/components/CommandTopbar";
import PipelineBoard from "@/components/PipelineBoard";
import PipelineSourceSwitcher from "@/components/PipelineSourceSwitcher";

export const revalidate = 0;

const COLD_CALL_COLUMNS: { key: string; label: string }[] = [
  { key: "called", label: "Called, Not Yet Emailed" },
  { key: "contacted", label: "Email Sent" },
  { key: "thinking_about_it", label: "Thinking About It" },
  { key: "booked", label: "Meeting Booked" },
  { key: "discovery_done", label: "Meeting Done" },
  { key: "no_show", label: "No Show" },
  { key: "rebooked", label: "Rebooked" },
  { key: "proposal_sent", label: "Proposal Sent" },
  { key: "closed", label: "Closed" },
  { key: "no_close", label: "No Close" },
];

// LS Growth's own Meta-ad leads (prospects for the agency itself, not a
// client's customers) use the same `status` values as cold-call leads, just
// relabelled for this context — a brand-new lead starts at "not_contacted"
// here and that IS the first column, unlike cold-call where it's excluded.
// "contacted" (not "called") matches what /api/leads/[id]/followup actually
// sets for any non-cold_call source once a follow-up goes out.
const META_ADS_COLUMNS: { key: string; label: string }[] = [
  { key: "not_contacted", label: "New Lead" },
  { key: "contacted", label: "Contacted" },
  { key: "booked", label: "Call Booked" },
  { key: "discovery_done", label: "Call Done" },
  { key: "proposal_sent", label: "Proposal Sent" },
  { key: "closed", label: "Closed – Won" },
  { key: "no_close", label: "Closed – Lost" },
];

// Deliberately just the board itself — no Discovery/No-Show tabs. The full
// version with those lives at /dashboard (components/Sidebar.tsx's original
// nav); this is the stripped-down one Lucky asked for here.
export default async function CommandPipelinePage() {
  const sb = createSupabaseClient();

  const [leads, { data: events }, { data: sends }] = await Promise.all([
    fetchAllRows<Lead>((from, to) => sb.from("leads").select("*").order("date_added", { ascending: false }).range(from, to)),
    sb.from("email_events").select("*").order("created_at", { ascending: false }),
    sb.from("email_sends").select("*").order("sent_at", { ascending: false }),
  ]);

  const engagement: Record<string, EngagementSummary> = {};
  for (const ev of (events || []) as EmailEvent[]) {
    if (!engagement[ev.lead_id]) engagement[ev.lead_id] = { opens: 0, clicks: 0, last_event_at: null };
    if (ev.event_type === "open") engagement[ev.lead_id].opens++;
    if (ev.event_type === "click") engagement[ev.lead_id].clicks++;
    if (!engagement[ev.lead_id].last_event_at) engagement[ev.lead_id].last_event_at = ev.created_at;
  }

  const sendsByLead: Record<string, EmailSend[]> = {};
  for (const send of (sends || []) as EmailSend[]) {
    (sendsByLead[send.lead_id] ||= []).push(send);
  }

  const coldCallLeads = leads.filter((l) => l.source === "cold_call");
  const pipelineLeads = coldCallLeads.filter((l) => l.status !== "not_contacted" && !l.post_call_stage);
  const sections = [{ key: "all", label: "All Leads", leads: pipelineLeads }];

  const metaAdsLeads = leads.filter((l) => l.source === "meta_ads" && !l.post_call_stage);
  const metaAdsSections = [{ key: "all", label: "All Leads", leads: metaAdsLeads }];

  const metaAdsBoard = metaAdsLeads.length === 0 ? (
    <div className="surface-card" style={{ padding: 32, textAlign: "center", color: "#94a3b8", fontSize: 13 }}>
      No Meta ad leads yet.
    </div>
  ) : (
    <PipelineBoard sections={metaAdsSections} columns={META_ADS_COLUMNS} engagement={engagement} sends={sendsByLead} activeSource="meta_ads" />
  );

  const coldCallBoard = pipelineLeads.length === 0 ? (
    <div className="surface-card" style={{ padding: 32, textAlign: "center", color: "#94a3b8", fontSize: 13 }}>
      No leads in the pipeline yet.
    </div>
  ) : (
    <PipelineBoard sections={sections} columns={COLD_CALL_COLUMNS} engagement={engagement} sends={sendsByLead} activeSource="cold_call" />
  );

  return (
    <div>
      <CommandTopbar title="PIPELINE" subtitle="Every lead that's come in, and what stage they're at" />
      <div style={{ padding: "20px 28px 60px" }}>
        <PipelineSourceSwitcher
          options={[
            { key: "meta_ads", label: "Meta Ads (LS Growth's own leads)", board: metaAdsBoard },
            { key: "cold_call", label: "Cold Call", board: coldCallBoard },
          ]}
        />
      </div>
    </div>
  );
}
