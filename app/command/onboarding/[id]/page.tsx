import { createSupabaseClient } from "@/lib/supabase";
import { notFound } from "next/navigation";
import CommandTopbar from "@/components/CommandTopbar";
import { ONBOARDING_STEPS } from "@/lib/onboardingSteps";
import OnboardingChecklist from "@/components/salesCalls/OnboardingChecklist";
import { SalesCall, OnboardingClient } from "@/lib/types";
import ClientCallPanel from "@/components/salesCalls/ClientCallPanel";
import KickoffEmailCard from "@/components/salesCalls/KickoffEmailCard";
import HandoverPanel from "@/components/onboarding/HandoverPanel";
import OnboardingCallCard from "@/components/onboarding/OnboardingCallCard";
import AgreementCard from "@/components/onboarding/AgreementCard";

export const revalidate = 0;

// Same content as /dashboard/sales-calls/onboarding/[id], just rendered
// inside the /command shell (CommandTopbar + CommandSidebar from
// app/command/layout.tsx) so clicking a client from /command/onboarding
// doesn't jump back to the old dashboard.
export default async function CommandOnboardingDetailPage({ params }: { params: { id: string } }) {
  const sb = createSupabaseClient();
  const { data: client, error } = await sb
    .from("onboarding_clients")
    .select("*")
    .eq("id", params.id)
    .single();

  if (error || !client) notFound();

  const { data: call } = client.sales_call_id
    ? await sb.from("sales_calls").select("*").eq("id", client.sales_call_id).single()
    : { data: null };

  return (
    <div>
      <CommandTopbar title={client.company} subtitle={`Onboarding · ${client.name}`} />
      <div style={{ padding: "24px 28px 60px", maxWidth: 680 }}>
        {call && (
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", padding: "16px 18px", marginBottom: 20 }}>
            <ClientCallPanel call={call as SalesCall} />
          </div>
        )}
        <AgreementCard agreementStatus={(call as SalesCall | null)?.agreement_status} agreementDocUrl={(call as SalesCall | null)?.agreement_doc_url} />
        <HandoverPanel client={client as OnboardingClient} />
        <KickoffEmailCard client={client as OnboardingClient} />
        <OnboardingCallCard client={client as OnboardingClient} />
        <OnboardingChecklist client={client} steps={ONBOARDING_STEPS} />
      </div>
    </div>
  );
}
