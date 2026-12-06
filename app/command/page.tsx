import { createSupabaseClient } from "@/lib/supabase";
import { getAdCreatives, AdCreativeInsight } from "@/lib/metaAds";
import { diagnoseTrend } from "@/lib/creativeDemandCheck";
import CommandTopbar from "@/components/CommandTopbar";
import AdOverviewGrid, { ClientCardData } from "@/components/AdOverviewGrid";

export const revalidate = 0;

// The one page Lucky actually wants to open and immediately know "is
// everything fine or not" for the clients currently running Meta ads —
// deliberately just these four, not every row in lq_clients (most of which
// are paused/dead accounts with no spend). Add a name here when a new
// client goes live with ads.
const TRACKED_CLIENT_NAMES = ["ido clean", "Joy Cleaning", "Queenstown Cleaning Services", "Jims Cleaning"];

// Both these accounts are run day-to-day by the same contact (Amin), not
// Lucky directly — grouped on the dashboard purely for display, no DB field
// for this since this page already hardcodes its client list above.
const CLIENT_OWNERS: Record<string, string> = {
  "Queenstown Cleaning Services": "Amin",
  "Jims Cleaning": "Amin",
};

function sumSpendAndLeads(ads: { spend: number; leads: number | null }[]): { spend: number; leads: number } {
  let spend = 0;
  let leads = 0;
  for (const a of ads) {
    spend += a.spend;
    leads += a.leads || 0;
  }
  return { spend, leads };
}

export default async function AdOverviewPage() {
  const sb = createSupabaseClient();
  const { data: clients } = await sb
    .from("lq_clients")
    .select("id, name, meta_ad_account_id, next_payment_due_date, last_paid_at, monthly_fee")
    .in("name", TRACKED_CLIENT_NAMES);

  const ordered = TRACKED_CLIENT_NAMES
    .map((name) => (clients || []).find((c) => c.name === name))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const cards: ClientCardData[] = await Promise.all(
    ordered.map(async (client) => {
      if (!client.meta_ad_account_id) {
        return {
          id: client.id,
          name: client.name,
          owner: CLIENT_OWNERS[client.name] ?? null,
          nextPaymentDueDate: client.next_payment_due_date,
          lastPaidAt: client.last_paid_at,
          monthlyFee: client.monthly_fee,
          hasAdAccount: false as const,
        };
      }

      try {
        const [last7, last14, last30] = await Promise.all([
          getAdCreatives(client.meta_ad_account_id, "last_7d"),
          getAdCreatives(client.meta_ad_account_id, "last_14d"),
          getAdCreatives(client.meta_ad_account_id, "last_30d"),
        ]);

        const last7Totals = sumSpendAndLeads(last7);
        const last14Totals = sumSpendAndLeads(last14);
        const last30Totals = sumSpendAndLeads(last30);
        const prior7Totals = { spend: last14Totals.spend - last7Totals.spend, leads: last14Totals.leads - last7Totals.leads };
        // diagnoseTrend works on generic {spend, results} counts — leads are
        // the count we care about here, so it's passed in under that name.
        const diagnosis = diagnoseTrend(
          { spend: last7Totals.spend, results: last7Totals.leads },
          { spend: prior7Totals.spend, results: prior7Totals.leads }
        );

        // Best creative judged over 30 days, not 7 — a week is too thin a
        // sample to call one ad "the winner" off a lead count of 1-2.
        const bestCreative = [...last30].sort((a, b) => (b.leads ?? 0) - (a.leads ?? 0))[0] as AdCreativeInsight | undefined;

        return {
          id: client.id,
          name: client.name,
          owner: CLIENT_OWNERS[client.name] ?? null,
          nextPaymentDueDate: client.next_payment_due_date,
          lastPaidAt: client.last_paid_at,
          monthlyFee: client.monthly_fee,
          hasAdAccount: true as const,
          spend7d: last7Totals.spend,
          leads7d: last7Totals.leads,
          spend30d: last30Totals.spend,
          leads30d: last30Totals.leads,
          flagged: diagnosis.flagged,
          flagReason: diagnosis.reason,
          bestCreative: bestCreative
            ? {
                name: bestCreative.name,
                imageUrl: bestCreative.imageUrl,
                leads: bestCreative.leads,
                costPerLead: bestCreative.costPerLead,
                spend: bestCreative.spend,
              }
            : null,
        };
      } catch (e) {
        return {
          id: client.id,
          name: client.name,
          owner: CLIENT_OWNERS[client.name] ?? null,
          nextPaymentDueDate: client.next_payment_due_date,
          lastPaidAt: client.last_paid_at,
          monthlyFee: client.monthly_fee,
          hasAdAccount: true as const,
          error: e instanceof Error ? e.message : "Failed to load Meta Ads data",
        };
      }
    })
  );

  return (
    <div>
      <CommandTopbar title="AD OVERVIEW" subtitle="Every client's ad performance, best creative, and payment status on one screen" />
      <div style={{ height: 20 }} />
      <AdOverviewGrid clients={cards} />
    </div>
  );
}
