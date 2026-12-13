import { createSupabaseClient, fetchAllRows } from "@/lib/supabase";
import { generateLeadId } from "@/lib/leads";
import { fetchLeadgenDetails, parseLeadgenFields, refreshPageTokenViaSystemUser } from "@/lib/leadQual/meta";

// LS Growth Agency's own Facebook Page — leads submitted here are prospects
// for LS Growth itself (new clients to sign), not a client's own customers.
// Kept as a plain constant (not an env var) to match DEFAULT_FOLDER_ID/
// ACCOUNT_NUMBER's existing pattern in this codebase for agency-fixed IDs.
export const LS_GROWTH_OWN_PAGE_ID = "929184433601171";

// Dedupe marker stored in `notes` — the `leads` table has no dedicated
// leadgen_id column (unlike lq_conversations.contact for client leads), and
// Meta retries a webhook delivery on any non-2xx/slow response, so the same
// form submission must not create two lead rows.
function leadgenMarker(leadgenId: string): string {
  return `[meta_leadgen:${leadgenId}]`;
}

// Mirrors the create-lead logic in app/api/leads/route.ts (lead_id
// generation, default status) but sourced from a Meta Lead Ad form
// submission instead of a manual dashboard entry.
export async function createLeadFromMetaAdsForm(leadgenId: string, pageId: string): Promise<void> {
  const sb = createSupabaseClient();

  const marker = leadgenMarker(leadgenId);
  const { data: existing } = await sb.from("leads").select("id").ilike("notes", `%${marker}%`).maybeSingle();
  if (existing) return; // Meta retried this same form submission

  const pageAccessToken = await refreshPageTokenViaSystemUser(pageId);
  const fieldData = await fetchLeadgenDetails(leadgenId, pageAccessToken);
  const fields = parseLeadgenFields(fieldData);

  const email = (fields.email || "").toLowerCase();
  const contactName = fields.full_name || fields.name || [fields.first_name, fields.last_name].filter(Boolean).join(" ") || "there";
  const company = fields.company_name || fields.business_name || contactName;
  const phone = fields.phone_number || fields.phone || "";
  const location = fields.city || "";

  const existingRows = await fetchAllRows<{ lead_id: string }>((from, to) => sb.from("leads").select("lead_id").range(from, to));
  const existingIds = new Set(existingRows.map((r) => r.lead_id));
  const leadId = generateLeadId(company, existingIds);

  await sb.from("leads").insert({
    lead_id: leadId,
    company,
    contact_name: contactName,
    email,
    trade: "",
    location,
    phone,
    status: "not_contacted",
    date_added: new Date().toISOString().split("T")[0],
    date_contacted: null,
    last_followup: null,
    followup_count: 0,
    notes: marker,
    source: "meta_ads",
  });
}
