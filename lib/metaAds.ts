const GRAPH_VERSION = "v20.0";

// Meta occasionally returns a transient error on these read calls (including,
// confusingly, a code 200 "permission" error for an account that genuinely
// has access) — a plain retry a moment later clears it, so one hiccup
// shouldn't show up on the Command page as "this client revoked our access."
async function fetchGraphJson(url: string): Promise<any> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 500 * attempt));
    const res = await fetch(url);
    const data = await res.json();
    if (!data.error) return data;
    lastError = new Error(data.error.message || "Meta API error");
  }
  throw lastError;
}

export interface CampaignInsight {
  id: string;
  name: string;
  status: string;
  objective: string;
  spend: number;
  impressions: number;
  clicks: number;
  ctr: number;
  cpc: number;
  results: number | null;
  costPerResult: number | null;
  resultType: string | null;
}

interface GraphInsightRow {
  spend?: string;
  impressions?: string;
  clicks?: string;
  ctr?: string;
  cpc?: string;
  actions?: { action_type: string; value: string }[];
  cost_per_action_type?: { action_type: string; value: string }[];
}

interface GraphCampaign {
  id: string;
  name: string;
  status: string;
  objective: string;
  insights?: { data: GraphInsightRow[] };
}

// Meta's "results" metric depends on the campaign objective — leads, purchases,
// messaging conversations, etc all live under actions[] with different
// action_types, so we take the one with the highest value as the best guess
// at "the metric this campaign is optimizing for."
function pickPrimaryResult(row: GraphInsightRow | undefined): { count: number | null; costPer: number | null; type: string | null } {
  if (!row?.actions?.length) return { count: null, costPer: null, type: null };
  const preferredTypes = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead", "purchase", "onsite_conversion.messaging_conversation_started_7d"];
  const best = row.actions.find((a) => preferredTypes.includes(a.action_type))
    || [...row.actions].sort((a, b) => Number(b.value) - Number(a.value))[0];
  if (!best) return { count: null, costPer: null, type: null };
  const costRow = row.cost_per_action_type?.find((c) => c.action_type === best.action_type);
  return { count: Number(best.value), costPer: costRow ? Number(costRow.value) : null, type: best.action_type };
}

// Strictly "did this generate an actual lead" — unlike pickPrimaryResult's
// best-guess fallback (which can land on link_click/post_engagement for an
// account not running a lead-gen objective), this only counts actual
// captured-lead action_types, and returns null rather than guessing when
// none are present. This is what the Ad Overview (/command) reports as
// "leads" so the number is never a stand-in metric.
//
// IMPORTANT: Meta reports the same lead event under several overlapping
// action_types at once (e.g. a single lead shows up as both "lead" and
// "onsite_conversion.lead_grouped") — summing across types double/triple
// counts the same leads. Take the first match in priority order instead.
const LEAD_ACTION_TYPES = ["lead", "onsite_conversion.lead_grouped", "onsite_conversion.lead", "offsite_conversion.fb_pixel_lead", "offsite_conversion.lead_grouped"];

function pickLeadCount(row: GraphInsightRow | undefined): { count: number | null; costPer: number | null } {
  if (!row?.actions?.length) return { count: null, costPer: null };
  const match = LEAD_ACTION_TYPES.map((type) => row.actions!.find((a) => a.action_type === type)).find(Boolean);
  if (!match) return { count: null, costPer: null };
  const count = Number(match.value);
  const spend = Number(row.spend || 0);
  return { count, costPer: count > 0 ? spend / count : null };
}

export interface AdCreativeInsight {
  id: string;
  name: string;
  campaignName: string;
  status: string;
  title: string | null;
  body: string | null;
  imageUrl: string | null;
  spend: number;
  impressions: number;
  clicks: number;
  ctr: number;
  cpc: number;
  results: number | null;
  costPerResult: number | null;
  resultType: string | null;
  leads: number | null;
  costPerLead: number | null;
}

interface GraphCreative {
  title?: string;
  body?: string;
  image_url?: string;
  thumbnail_url?: string;
  object_story_spec?: {
    link_data?: { message?: string; name?: string; picture?: string };
    video_data?: { title?: string; message?: string; image_url?: string };
  };
}

interface GraphAd {
  id: string;
  name: string;
  status: string;
  campaign?: { name: string };
  creative?: GraphCreative;
  insights?: { data: GraphInsightRow[] };
}

// Ad copy comes from wildly different shapes depending on how the ad was
// built (simple creative vs link_data vs video_data), so pull the first
// non-empty candidate from each rather than assuming one path always exists.
function extractCreativeText(creative: GraphCreative | undefined): { title: string | null; body: string | null; imageUrl: string | null } {
  if (!creative) return { title: null, body: null, imageUrl: null };
  const link = creative.object_story_spec?.link_data;
  const video = creative.object_story_spec?.video_data;
  return {
    title: creative.title || link?.name || video?.title || null,
    body: creative.body || link?.message || video?.message || null,
    imageUrl: creative.image_url || creative.thumbnail_url || link?.picture || video?.image_url || null,
  };
}

// Ad-level (not campaign-level) performance + actual creative copy — this is
// what the Creative Brain diagnoses against, since "campaign X is losing"
// tells you nothing about *which hook or offer* to change without seeing
// the real ad text running under it.
export async function getAdCreatives(adAccountId: string, datePreset = "last_30d"): Promise<AdCreativeInsight[]> {
  const token = process.env.META_SYSTEM_USER_TOKEN;
  if (!token) throw new Error("META_SYSTEM_USER_TOKEN env var is not set");

  const accountId = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
  const fields = `id,name,status,campaign{name},creative{title,body,image_url,thumbnail_url,object_story_spec},insights.date_preset(${datePreset}){spend,impressions,clicks,ctr,cpc,actions,cost_per_action_type}`;
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${accountId}/ads?fields=${encodeURIComponent(fields)}&limit=200&access_token=${encodeURIComponent(token)}`;

  const data = await fetchGraphJson(url);
  const ads: GraphAd[] = data.data || [];

  return ads.map((a) => {
    const row = a.insights?.data?.[0];
    const primary = pickPrimaryResult(row);
    const lead = pickLeadCount(row);
    const text = extractCreativeText(a.creative);
    return {
      id: a.id,
      name: a.name,
      campaignName: a.campaign?.name || "—",
      status: a.status,
      title: text.title,
      body: text.body,
      imageUrl: text.imageUrl,
      spend: Number(row?.spend || 0),
      impressions: Number(row?.impressions || 0),
      clicks: Number(row?.clicks || 0),
      ctr: Number(row?.ctr || 0),
      cpc: Number(row?.cpc || 0),
      results: primary.count,
      costPerResult: primary.costPer,
      resultType: primary.type,
      leads: lead.count,
      costPerLead: lead.costPer,
    };
  }).sort((a, b) => b.spend - a.spend);
}

// Single-ad lookup (not scoped to an ad account's full list) — used by the
// Stage 07 tracking job, which already knows the specific meta_ad_id a combo
// was launched as and just needs that one ad's current performance.
export async function getAdInsightById(adId: string, datePreset = "last_30d"): Promise<AdCreativeInsight | null> {
  const token = process.env.META_SYSTEM_USER_TOKEN;
  if (!token) throw new Error("META_SYSTEM_USER_TOKEN env var is not set");

  const fields = `id,name,status,campaign{name},creative{title,body,image_url,thumbnail_url,object_story_spec},insights.date_preset(${datePreset}){spend,impressions,clicks,ctr,cpc,actions,cost_per_action_type}`;
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${adId}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`;

  const data = await fetchGraphJson(url);
  if (!data.id) return null;

  const a: GraphAd = data;
  const row = a.insights?.data?.[0];
  const primary = pickPrimaryResult(row);
  const lead = pickLeadCount(row);
  const text = extractCreativeText(a.creative);
  return {
    id: a.id,
    name: a.name,
    campaignName: a.campaign?.name || "—",
    status: a.status,
    title: text.title,
    body: text.body,
    imageUrl: text.imageUrl,
    spend: Number(row?.spend || 0),
    impressions: Number(row?.impressions || 0),
    clicks: Number(row?.clicks || 0),
    ctr: Number(row?.ctr || 0),
    cpc: Number(row?.cpc || 0),
    results: primary.count,
    costPerResult: primary.costPer,
    resultType: primary.type,
    leads: lead.count,
    costPerLead: lead.costPer,
  };
}

export interface AdSetSummary {
  id: string;
  name: string;
  status: string;
  campaignName: string;
}

// Used to populate the "which ad set does this launch into" dropdown in
// Stage 06 — we never auto-create campaigns/ad sets (budget/targeting are
// too risky to guess), Lucky always picks an existing one.
export async function getAdSets(adAccountId: string): Promise<AdSetSummary[]> {
  const token = process.env.META_SYSTEM_USER_TOKEN;
  if (!token) throw new Error("META_SYSTEM_USER_TOKEN env var is not set");

  const accountId = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
  const fields = `id,name,status,campaign{name}`;
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${accountId}/adsets?fields=${encodeURIComponent(fields)}&effective_status=["ACTIVE","PAUSED"]&limit=200&access_token=${encodeURIComponent(token)}`;

  const data = await fetchGraphJson(url);

  return ((data.data || []) as { id: string; name: string; status: string; campaign?: { name: string } }[]).map((a) => ({
    id: a.id,
    name: a.name,
    status: a.status,
    campaignName: a.campaign?.name || "—",
  }));
}

export async function getCampaignInsights(adAccountId: string, datePreset = "last_30d"): Promise<CampaignInsight[]> {
  const token = process.env.META_SYSTEM_USER_TOKEN;
  if (!token) throw new Error("META_SYSTEM_USER_TOKEN env var is not set");

  const accountId = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
  const fields = `id,name,status,objective,insights.date_preset(${datePreset}){spend,impressions,clicks,ctr,cpc,actions,cost_per_action_type}`;
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${accountId}/campaigns?fields=${encodeURIComponent(fields)}&limit=200&access_token=${encodeURIComponent(token)}`;

  const data = await fetchGraphJson(url);
  const campaigns: GraphCampaign[] = data.data || [];

  return campaigns.map((c) => {
    const row = c.insights?.data?.[0];
    const primary = pickPrimaryResult(row);
    return {
      id: c.id,
      name: c.name,
      status: c.status,
      objective: c.objective,
      spend: Number(row?.spend || 0),
      impressions: Number(row?.impressions || 0),
      clicks: Number(row?.clicks || 0),
      ctr: Number(row?.ctr || 0),
      cpc: Number(row?.cpc || 0),
      results: primary.count,
      costPerResult: primary.costPer,
      resultType: primary.type,
    };
  }).sort((a, b) => b.spend - a.spend);
}
