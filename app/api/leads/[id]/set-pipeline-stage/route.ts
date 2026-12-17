import { NextRequest, NextResponse } from "next/server";
import { createSupabaseClient } from "@/lib/supabase";
import { firstTouchpointDate } from "@/lib/followUpCadence";
import { notifySlack } from "@/lib/slackNotify";

export const dynamic = "force-dynamic";

const COLUMNS = ["hot", "warm", "paused", "cold_again", "onboarding"];

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const sb = createSupabaseClient();
  const body = await req.json();
  const column = body.column;

  if (!COLUMNS.includes(column)) {
    return NextResponse.json({ error: "invalid column" }, { status: 400 });
  }

  const { data: lead, error: fetchError } = await sb.from("leads").select("post_call_outcome, post_call_stage, company, contact_name").eq("lead_id", params.id).single();
  if (fetchError || !lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  let update: Record<string, unknown> = {};

  if (column === "hot" || column === "warm") {
    const alreadyThere = lead.post_call_stage === "active" && lead.post_call_outcome === column;
    if (!alreadyThere) {
      const today = new Date().toISOString();
      update = {
        post_call_outcome: column,
        post_call_stage: "active",
        touchpoint_index: 1,
        next_touchpoint_at: firstTouchpointDate(column, today),
      };
    }
  } else if (column === "paused") {
    update = { post_call_stage: "paused", next_touchpoint_at: null };
  } else if (column === "cold_again") {
    update = { post_call_stage: "cold_again", next_touchpoint_at: null };
  } else if (column === "onboarding") {
    update = { post_call_outcome: "closed_won", post_call_stage: "onboarding", next_touchpoint_at: null };
  }

  if (Object.keys(update).length === 0) return NextResponse.json({ ok: true });

  const { error } = await sb.from("leads").update(update).eq("lead_id", params.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Dragging onto this column is a manual flag on the cold-call pipeline
  // board, separate from the automatic onboarding_clients creation that
  // fires off logging a sales call as closed (lib/logSalesCall.ts) — this
  // ping is just so a lead marked this way on the pipeline board doesn't
  // sit unnoticed if no sales call ever got logged for it.
  if (column === "onboarding" && lead.post_call_stage !== "onboarding") {
    notifySlack(
      `🟢 *${lead.company || lead.contact_name || "A lead"}* was moved to Onboarding on the pipeline board.\nIf a sales call hasn't been logged for them yet, there's no onboarding_clients record or kickoff email — log the call to kick that off, or check /command/onboarding.`
    );
  }

  return NextResponse.json({ ok: true, update });
}
