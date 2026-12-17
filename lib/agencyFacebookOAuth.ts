import { createSupabaseClient } from "@/lib/supabase";

// LS Growth's OWN Facebook Page connection — separate from
// lib/leadQual/facebookOAuth.ts, which connects a *client's* Page for lead
// qualification. This one is singleton (one agency, one Page) and exists
// purely to read recent posts/comments for content-idea generation
// (lib/organicContentIdeas.ts); it never messages leads or manages ads.

function getRedirectUri(): string {
  return process.env.AGENCY_FB_OAUTH_REDIRECT_URI || "https://app.lsgrowth.agency/api/organic-content/facebook-callback";
}

export function buildAgencyFacebookAuthUrl(): string {
  const appId = process.env.META_APP_ID;
  if (!appId) throw new Error("META_APP_ID env var is not set");

  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: getRedirectUri(),
    scope: "pages_show_list,pages_read_engagement,pages_read_user_content",
    auth_type: "rerequest",
  });
  return `https://www.facebook.com/v20.0/dialog/oauth?${params.toString()}`;
}

interface FacebookPageOption {
  id: string;
  name: string;
  access_token: string;
}

export type AgencyFacebookConnectResult =
  | { connected: true; pageName: string }
  | { connected: false; pendingId: string; pages: { id: string; name: string }[] };

// Exchanges the OAuth code, lists the Pages the account manages, and either
// saves the one Page straight away (the common case — LS Growth only
// manages its own Page) or stashes the list for Lucky to pick from if the
// account manages more than one.
export async function exchangeAgencyCodeAndConnect(code: string): Promise<AgencyFacebookConnectResult> {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) throw new Error("META_APP_ID / META_APP_SECRET env vars are not set");

  const tokenRes = await fetch(
    `https://graph.facebook.com/v20.0/oauth/access_token?client_id=${appId}&redirect_uri=${encodeURIComponent(getRedirectUri())}&client_secret=${appSecret}&code=${code}`
  );
  if (!tokenRes.ok) throw new Error(`Facebook token exchange failed: ${await tokenRes.text()}`);
  const { access_token: userAccessToken } = await tokenRes.json();

  const pagesRes = await fetch(
    `https://graph.facebook.com/v20.0/me/accounts?fields=id,name,access_token&access_token=${encodeURIComponent(userAccessToken)}`
  );
  if (!pagesRes.ok) throw new Error(`Facebook pages list failed: ${await pagesRes.text()}`);
  const { data: pages } = (await pagesRes.json()) as { data: FacebookPageOption[] };
  if (!pages || pages.length === 0) {
    throw new Error("No Facebook Pages found — make sure you're an admin of the LS Growth Page and approved all requested permissions.");
  }

  const sb = createSupabaseClient();

  if (pages.length === 1) {
    await saveAgencyPage(sb, pages[0]);
    return { connected: true, pageName: pages[0].name };
  }

  const { data: pending, error } = await sb
    .from("agency_facebook_pending_pages")
    .insert({ pages })
    .select()
    .single();
  if (error) throw error;
  return { connected: false, pendingId: pending.id, pages: pages.map((p) => ({ id: p.id, name: p.name })) };
}

async function saveAgencyPage(sb: ReturnType<typeof createSupabaseClient>, page: FacebookPageOption): Promise<void> {
  // Singleton: wipe any previous connection before saving the new one.
  await sb.from("agency_facebook_connection").delete().neq("id", "00000000-0000-0000-0000-000000000000");
  const { error } = await sb.from("agency_facebook_connection").insert({
    page_id: page.id,
    page_name: page.name,
    access_token: page.access_token,
  });
  if (error) throw error;
}

export async function confirmAgencyPage(pendingId: string, pageId: string): Promise<{ pageName: string }> {
  const sb = createSupabaseClient();
  const { data: pending, error } = await sb.from("agency_facebook_pending_pages").select("*").eq("id", pendingId).single();
  if (error || !pending) throw new Error("That connection attempt has expired — try connecting again.");

  const pages = pending.pages as FacebookPageOption[];
  const page = pages.find((p) => p.id === pageId);
  if (!page) throw new Error("Couldn't find that Page in the list — try connecting again.");

  await saveAgencyPage(sb, page);
  await sb.from("agency_facebook_pending_pages").delete().eq("id", pendingId);
  return { pageName: page.name };
}
