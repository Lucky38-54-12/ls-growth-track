import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
import { createSupabaseClient } from "@/lib/supabase";
import { Lead } from "@/lib/types";
import { generateCallFollowupEmail } from "@/lib/generateCallEmail";

// Generate-only counterpart to /api/leads/[id]/followup — same function
// (generateCallFollowupEmail) the cold-call section's /dashboard/cold-call
// page already uses before its own "Send" step, just scoped to a lead that
// already exists (no company/email parsing needed). Nothing is sent or
// booked here; the actual send still goes through /followup once reviewed.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json().catch(() => ({}));
  const callNotes: string = body.callNotes || "";

  const sb = createSupabaseClient();
  const { data: lead, error } = await sb.from("leads").select("*").eq("lead_id", params.id).single();
  if (error || !lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  if (!lead.email) return NextResponse.json({ error: "This lead has no email on file." }, { status: 400 });

  const generated = await generateCallFollowupEmail(lead as Lead, callNotes);
  if (!generated) return NextResponse.json({ error: "Couldn't generate an email right now." }, { status: 500 });

  return NextResponse.json(generated);
}
