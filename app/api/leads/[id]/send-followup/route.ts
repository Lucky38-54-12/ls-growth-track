import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
import { createSupabaseClient } from "@/lib/supabase";
import { sendResendFollowup } from "@/lib/email";
import { sendReminderSms } from "@/lib/sms";
import { formatMeetingClockTime } from "@/lib/calendar";
import { Lead } from "@/lib/types";

// Sends the email a /followup?previewOnly=true call generated and returned
// for review — the explicit "yeah that's good, send it" step. Mirrors the
// send side of the auto-send path in /followup/route.ts (counters, SMS
// reminder) but never generates or books anything itself.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json();
  const { subject, bodyHtml, meetingLink, meetingStartISO } = body as {
    subject?: string;
    bodyHtml?: string;
    meetingLink?: string;
    meetingStartISO?: string;
  };

  if (!subject?.trim() || !bodyHtml?.trim()) {
    return NextResponse.json({ error: "Subject and body are required" }, { status: 400 });
  }

  const sb = createSupabaseClient();
  const { data: lead, error } = await sb.from("leads").select("*").eq("lead_id", params.id).single();
  if (error || !lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  const today = new Date().toISOString().split("T")[0];
  const updates: Record<string, unknown> = {
    last_followup: today,
    followup_count: (lead.followup_count || 0) + 1,
  };

  try {
    await sendResendFollowup(lead as Lead, subject, bodyHtml, "meeting_booked_confirmation");
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Send failed" }, { status: 500 });
  }

  if (meetingStartISO) {
    const contactName = lead.contact_name && lead.contact_name !== "there" ? lead.contact_name : "";
    try {
      await sendReminderSms(
        lead.phone,
        `Hey${contactName ? ` ${contactName}` : ""}, it's Lucky from LS Growth - confirming our meeting on ${formatMeetingClockTime(meetingStartISO)}.${meetingLink ? ` ${meetingLink}` : ""}`
      );
    } catch {
      // Email is the thing that matters here — an SMS failure shouldn't
      // undo the fact that the follow-up itself went out.
    }
  }

  const isColdCall = lead.source === "cold_call";
  if (!isColdCall && lead.status === "not_contacted") updates.status = "contacted";
  if (isColdCall && lead.status === "called") updates.status = "emailed";

  await sb.from("leads").update(updates).eq("lead_id", params.id);

  return NextResponse.json({ sent: true });
}
