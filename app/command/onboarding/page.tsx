import { createSupabaseClient } from "@/lib/supabase";
import { OnboardingClient, SalesCall } from "@/lib/types";
import CommandTopbar from "@/components/CommandTopbar";
import OnboardingList from "@/components/onboarding/OnboardingList";

export const revalidate = 0;

// Companies no longer being worked with — kept out of this pipeline view
// without deleting their onboarding history. Add a name here when a
// relationship ends.
const EXCLUDED_COMPANIES = ["Coast Build"];

export default async function CommandOnboardingPage() {
  const sb = createSupabaseClient();
  const { data: clients } = await sb
    .from("onboarding_clients")
    .select("*")
    .order("created_at", { ascending: false });
  const activeClients = (clients || []).filter((c) => !EXCLUDED_COMPANIES.includes(c.company));

  // The sales-call recap (Email 1: "sign the agreement / content email
  // coming / Meta access on the call") lives on sales_calls, not
  // onboarding_clients, so it needs its own fetch to show on this pipeline
  // view — see components/onboarding/OnboardingList.tsx.
  const callIds = activeClients.map((c) => c.sales_call_id).filter(Boolean) as string[];
  const callsById: Record<string, SalesCall> = {};
  if (callIds.length > 0) {
    const { data: calls } = await sb.from("sales_calls").select("*").in("id", callIds);
    for (const call of calls || []) callsById[call.id] = call as SalesCall;
  }

  return (
    <div>
      <CommandTopbar title="ONBOARDING" subtitle="Every client since their sales call, and exactly where they're at" />
      <div style={{ padding: "20px 28px 60px" }}>
        <OnboardingList clients={activeClients as OnboardingClient[]} callsById={callsById} />
      </div>
    </div>
  );
}
