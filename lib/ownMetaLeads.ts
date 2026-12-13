import { createSupabaseClient, fetchAllRows } from "@/lib/supabase";
import { generateLeadId } from "@/lib/leads";
import { fetchLeadgenDetails, parseLeadgenFields, refreshPageTokenViaSystemUser } from "@/lib/leadQual/meta";
import { fetchLeadFormsForPage, fetchLeadsForForm } from "@/lib/leadQual/leadAdsBackfill";

// LS Growth Agency's own Facebook Page — leads submitted here are prospects
// for LS Growth itself (new clients to sign), not a client's own customers.
// Kept as a plain constant (not an env var) to match DEFAULT_FOLDER_ID/
// ACCOUNT_NUMBER's existing pattern in this codebase for agency-fixed IDs.
export const LS_GROWTH_OWN_PAGE_ID = "929184433601171";

// Dedupe marker stored in `notes` — the `leads` table has no dedicated
// leadgen_id column (unlike lq_conversations.contact for client leads), and
// Meta retries a webhook delivery on any non-2xx/slow response, so the same
// form submission must not create two lead rows. Also doubles as the
// dedupe key for the backfill below.
function leadgenMarker(leadgenId: string): string {
  return `[meta_leadgen:${leadgenId}]`;
}

// Shared by the live webhook and the historical backfill — inserts one lead
// from already-parsed Lead Ad form fields. Mirrors the create-lead logic in
// app/api/leads/route.ts (lead_id generation, default status).
async function insertMetaAdsLead(leadgenId: string, fields: Record<string, string>, submittedAt?: string): Promise<boolean> {
  const sb = createSupabaseClient();

  const marker = leadgenMarker(leadgenId);
  const { data: existing } = await sb.from("leads").select("id").ilike("notes", `%${marker}%`).maybeSingle();
  if (existing) return false; // already imported (webhook already saw it, or backfill re-run)

  const email = (fields.email || "").toLowerCase();
  const contactName = fields.full_name || fields.name || [fields.first_name, fields.last_name].filter(Boolean).join(" ") || "there";
  const company = fields.company_name || fields.business_name || contactName;
  const phone = fields.phone_number || fields.phone || "";
  const location = fields.city || "";

  const existingRows = await fetchAllRows<{ lead_id: string }>((from, to) => sb.from("leads").select("lead_id").range(from, to));
  const existingIds = new Set(existingRows.map((r) => r.lead_id));
  const leadId = generateLeadId(company, existingIds);

  const dateAdded = submittedAt ? submittedAt.slice(0, 10) : new Date().toISOString().split("T")[0];

  await sb.from("leads").insert({
    lead_id: leadId,
    company,
    contact_name: contactName,
    email,
    trade: "",
    location,
    phone,
    status: "not_contacted",
    date_added: dateAdded,
    date_contacted: null,
    last_followup: null,
    followup_count: 0,
    notes: marker,
    source: "meta_ads",
  });
  return true;
}

// Called from the live leadgen webhook — only has leadgen_id + page_id, so
// fetches the field data itself before inserting.
export async function createLeadFromMetaAdsForm(leadgenId: string, pageId: string): Promise<void> {
  const pageAccessToken = await refreshPageTokenViaSystemUser(pageId);
  const fieldData = await fetchLeadgenDetails(leadgenId, pageAccessToken);
  const fields = parseLeadgenFields(fieldData);
  await insertMetaAdsLead(leadgenId, fields);
}

export interface OwnMetaAdsBackfillResult {
  formsFound: number;
  leadsFound: number;
  leadsImported: number;
  leadsSkipped: number;
}

// Pulls every historical Lead Ad form submission on LS Growth Agency's own
// Page and imports whatever the live webhook never saw (leads submitted
// before this feature existed, or before the leadgen subscription/System
// User permissions were set up). Safe to re-run — duplicates are caught by
// the same leadgen_id marker the webhook uses.
export async function backfillOwnMetaAdsLeads(): Promise<OwnMetaAdsBackfillResult> {
  const pageAccessToken = await refreshPageTokenViaSystemUser(LS_GROWTH_OWN_PAGE_ID);
  const forms = await fetchLeadFormsForPage(LS_GROWTH_OWN_PAGE_ID, pageAccessToken);

  let leadsFound = 0;
  let leadsImported = 0;
  let leadsSkipped = 0;

  for (const form of forms) {
    const leads = await fetchLeadsForForm(form.id, pageAccessToken);
    leadsFound += leads.length;

    for (const lead of leads) {
      try {
        const fields = parseLeadgenFields(lead.field_data || []);
        const imported = await insertMetaAdsLead(lead.id, fields, lead.created_time);
        if (imported) leadsImported++;
        else leadsSkipped++;
      } catch (err) {
        console.error("own meta ads backfill: failed to import lead", lead.id, err);
        leadsSkipped++;
      }
    }
  }

  return { formsFound: forms.length, leadsFound, leadsImported, leadsSkipped };
}
