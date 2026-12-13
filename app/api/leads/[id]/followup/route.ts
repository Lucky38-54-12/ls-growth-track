import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
import { createSupabaseClient } from "@/lib/supabase";
import { sendResendFollowup } from "@/lib/email";
import { sendReminderSms } from "@/lib/sms";
import { createBooking, fillMeetingLink, formatMeetingClockTime } from "@/lib/calendar";
import { Lead } from "@/lib/types";
import { generateCallFollowupEmail, generateVideoIntroEmail } from "@/lib/generateCallEmail";
import { statusTimestampUpdates } from "@/lib/leads";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json();
  const { callNotes, subject, bodyHtml, status, meetingDateTime, followUpAt, includeVideo, previewOnly } = body as {
    callNotes?: string;
    subject?: string;
    bodyHtml?: string;
    status?: string;
    meetingDateTime?: string;
    followUpAt?: string;
    includeVideo?: boolean;
    // Books the calendar meeting and generates the email as usual, but
    // doesn't send it — returns previewSubject/previewBodyHtml instead, for
    // a review step before /api/leads/[id]/send-followup actually sends.
    previewOnly?: boolean;
  };

  const sb = createSupabaseClient();
  const { data: lead, error } = await sb.from("leads").select("*").eq("lead_id", params.id).single();
  if (error || !lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  const today = new Date().toISOString().split("T")[0];
  const updates: Record<string, unknown> = {};

  if (callNotes?.trim()) {
    const entry = `[${today} call] ${callNotes.trim()}`;
    updates.notes = lead.notes?.trim() ? `${lead.notes}\n${entry}` : entry;
  }

  let meetingLink = "";
  let meetingBooked = false;
  let meetingError: string | null = null;
  let meetingStartISO = "";
  if (meetingDateTime) {
    try {
      const contactName = lead.contact_name && lead.contact_name !== "there" ? lead.contact_name : "";
      const booking = await createBooking({
        summary: `Meet with ${contactName || lead.company}`,
        attendeeEmail: lead.email,
        attendeeName: contactName || undefined,
        startISO: meetingDateTime,
      });
      meetingLink = booking.hangoutLink;
      meetingBooked = true;
      meetingStartISO = booking.startISO;
      // Google's own native calendar invite email (sendUpdates: "all" in
      // createBooking) is the real RSVP — no need to build/send our own
      // .ics here (see calendar.ts comment: a self-built .ics from an
      // unfamiliar sender tripped Gmail's "haven't interacted... Report
      // spam" banner on a cold lead's first invite).
    } catch (e) {
      meetingError = e instanceof Error ? e.message : "Calendar booking failed";
    }
  }

  let sent = false;
  let sendError: string | null = null;
  let previewSubject = "";
  let previewBodyHtml = "";

  // Builder-trade leads can get Lucky's video intro dropped into the email
  // that goes out once a meeting's actually booked on the call — now an
  // explicit per-call choice from CallForm's checkbox (only shown there for
  // Builder-trade leads) rather than automatic, so Lucky decides case by
  // case instead of it firing on every matching call.
  const isBuilderVideoLead = Boolean(includeVideo) && meetingBooked;

  if (isBuilderVideoLead && lead.email) {
    // Builder-trade leads get Lucky's fixed video-intro template once a
    // meeting's booked — the Google Meet link is mentioned in the copy;
    // the actual calendar RSVP comes separately via Google's own native
    // invite email (sendUpdates: "all" in createBooking above), not
    // anything built/sent here.
    try {
      const videoEmail = await generateVideoIntroEmail(lead as Lead, callNotes || "", meetingStartISO, meetingLink);
      await sendResendFollowup(lead as Lead, videoEmail.subject, videoEmail.bodyHtml, "meeting_booked_video_intro");
      sent = true;
      updates.last_followup = today;
      updates.followup_count = (lead.followup_count || 0) + 1;
      const contactName = lead.contact_name && lead.contact_name !== "there" ? lead.contact_name : "";
      await sendReminderSms(
        lead.phone,
        `Hey${contactName ? ` ${contactName}` : ""}, it's Lucky from LS Growth - confirming our meeting on ${formatMeetingClockTime(meetingStartISO)}.${meetingLink ? ` ${meetingLink}` : ""}`
      );
    } catch (e) {
      sendError = e instanceof Error ? e.message : "Send failed";
    }
  } else {
    // Auto-generate email from call notes if no manual email was provided.
    // Also fires on a bare meeting booking with no notes typed — a booked
    // meeting always needs a confirmation to go out, and
    // generateCallFollowupEmail already falls back to the lead's existing
    // notes/history when callNotes is empty rather than requiring it.
    let resolvedSubject = subject?.trim() || "";
    let resolvedBody = bodyHtml?.trim() || "";
    if (!resolvedSubject && (callNotes?.trim() || meetingBooked) && lead.email) {
      const generated = await generateCallFollowupEmail(lead as Lead, callNotes || "");
      if (generated) {
        resolvedSubject = generated.subject;
        resolvedBody = generated.bodyHtml;
      }
    }

    if (resolvedSubject && resolvedBody) {
      const finalBody = fillMeetingLink(resolvedBody, meetingLink);
      if (previewOnly) {
        previewSubject = resolvedSubject;
        previewBodyHtml = finalBody;
      } else {
        try {
          await sendResendFollowup(lead as Lead, resolvedSubject, finalBody, "meeting_booked_confirmation");
          sent = true;
          updates.last_followup = today;
          updates.followup_count = (lead.followup_count || 0) + 1;
          if (meetingBooked) {
            const contactName = lead.contact_name && lead.contact_name !== "there" ? lead.contact_name : "";
            await sendReminderSms(
              lead.phone,
              `Hey${contactName ? ` ${contactName}` : ""}, it's Lucky from LS Growth - confirming our meeting on ${formatMeetingClockTime(meetingStartISO)}.${meetingLink ? ` ${meetingLink}` : ""}`
            );
          }
        } catch (e) {
          sendError = e instanceof Error ? e.message : "Send failed";
        }
      }
    }
  }

  const isColdCall = lead.source === "cold_call";

  if (meetingBooked) {
    updates.status = isColdCall ? "meeting_booked" : "booked";
    if (!lead.date_contacted) updates.date_contacted = today;
  } else if (isColdCall && lead.status === "called" && sent) {
    updates.status = "emailed";
    updates.date_contacted = today;
  } else if (!isColdCall && lead.status === "not_contacted" && sent) {
    updates.status = "contacted";
    updates.date_contacted = today;
  }

  if (status && status !== lead.status) {
    updates.status = status;
  }

  if (followUpAt !== undefined) {
    updates.follow_up_at = followUpAt || null;
  }

  if (typeof updates.status === "string") Object.assign(updates, statusTimestampUpdates(updates.status));

  if (Object.keys(updates).length) {
    await sb.from("leads").update(updates).eq("lead_id", params.id);
  }

  return NextResponse.json({ sent, sendError, meetingBooked, meetingLink, meetingError, meetingStartISO, previewSubject, previewBodyHtml });
}
