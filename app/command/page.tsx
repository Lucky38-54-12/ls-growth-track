import { createSupabaseClient } from "@/lib/supabase";
import { getAdCreatives, AdCreativeInsight } from "@/lib/metaAds";
import { diagnoseTrend, sumSpendAndResults } from "@/lib/creativeDemandCheck";
import CommandTopbar from "@/components/CommandTopbar";
import AdOverviewGrid, { ClientCardData } from "@/components/AdOverviewGrid";

export const revalidate = 0;

// The one page Lucky actually wants to open and immediately know "is
// everything fine or not" for the clients currently running Meta ads —
// deliberately just these four, not every row in lq_clients (most of which
// are paused/dead accounts with no spend). Add a name here when a new
// client goes live with ads.
const TRACKED_CLIENT_NAMES = ["ido clean", "Joy Cleaning", "Queenstown Cleaning Services", "Jims Cleaning"];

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
          nextPaymentDueDate: client.next_payment_due_date,
          lastPaidAt: client.last_paid_at,
          monthlyFee: client.monthly_fee,
          hasAdAccount: false as const,
        };
      }

      try {
        const [last7, last14] = await Promise.all([
          getAdCreatives(client.meta_ad_account_id, "last_7d"),
          getAdCreatives(client.meta_ad_account_id, "last_14d"),
        ]);

        const last7Totals = sumSpendAndResults(last7);
        const last14Totals = sumSpendAndResults(last14);
        const prior7Totals = { spend: last14Totals.spend - last7Totals.spend, results: last14Totals.results - last7Totals.results };
        const diagnosis = diagnoseTrend(last7Totals, prior7Totals);

        const bestCreative = [...last7].sort((a, b) => (b.results ?? 0) - (a.results ?? 0))[0] as AdCreativeInsight | undefined;

        return {
          id: client.id,
          name: client.name,
          nextPaymentDueDate: client.next_payment_due_date,
          lastPaidAt: client.last_paid_at,
          monthlyFee: client.monthly_fee,
          hasAdAccount: true as const,
          spend7d: last7Totals.spend,
          results7d: last7Totals.results,
          flagged: diagnosis.flagged,
          flagReason: diagnosis.reason,
          bestCreative: bestCreative
            ? {
                name: bestCreative.name,
                imageUrl: bestCreative.imageUrl,
                results: bestCreative.results,
                costPerResult: bestCreative.costPerResult,
                spend: bestCreative.spend,
              }
            : null,
        };
      } catch (e) {
        return {
          id: client.id,
          name: client.name,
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
