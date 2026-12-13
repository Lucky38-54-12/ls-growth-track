import { createLeadFromFacebookForm, runTurn } from "@/lib/leadQual/conversationManager";
import { fetchLeadgenDetails, humanRepliedOnFacebook, parseLeadgenFields, resolveChannelByPageId, sendMessengerReply, verifyMetaSignature } from "@/lib/leadQual/meta";
import { createLeadFromMetaAdsForm, LS_GROWTH_OWN_PAGE_ID } from "@/lib/ownMetaLeads";
import { createSupabaseClient } from "@/lib/supabase";
import { NextRequest, NextResponse } from "next/server";

// Meta's one-time webhook verification handshake (GET), separate from the
// actual message delivery (POST) below.
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === process.env.META_VERIFY_TOKEN) {
    return new NextResponse(challenge, { status: 200 });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

interface MessengerEvent {
  sender: { id: string };
  recipient: { id: string };
  timestamp?: number;
  message?: { mid: string; text?: string; is_echo?: boolean; app_id?: number; attachments?: { type: string; payload?: { sticker_id?: number } }[] };
}

// The Messenger "thumbs up" quick-reply button arrives as an attachment with
// type "image" and this specific sticker_id, not a real photo — without
// excluding it, tapping the like button gets misread as the lead sending a
// photo. https://developers.facebook.com/docs/messenger-platform/reference/webhook-events/messages
const LIKE_STICKER_ID = 369239263222822;

// A lead sending just a photo (no caption) arrives with no message.text at
// all — only message.attachments. Without this, the webhook silently dropped
// it entirely (see the old "skip attachments for now" comment below), which
// would strand a switchboard-upgrade conversation waiting on a photo that
// had, in fact, already arrived. We don't need the image content itself:
// Charl reviews it directly in the Facebook Page inbox before calling, so a
// placeholder is enough to keep the AI's conversation state moving.
function textForEvent(event: MessengerEvent): string | undefined {
  if (event.message?.text) return event.message.text;
  if (event.message?.attachments?.length) {
    const isLikeSticker = event.message.attachments.some((a) => a.payload?.sticker_id === LIKE_STICKER_ID);
    if (isLikeSticker) return "[Sent a thumbs up]";
    const isImage = event.message.attachments.some((a) => a.type === "image");
    return isImage ? "[Photo attached]" : "[Attachment sent]";
  }
  return undefined;
}

interface LeadgenChange {
  field: string;
  value: { leadgen_id: string; page_id: string; form_id?: string };
}

// Messages we send via sendMessengerReply() come back through the webhook as
// echoes tagged with our own app_id — those are just confirmation, not new
// information. An echo with no app_id (or a different one) was sent by a
// human typing directly into the Page's Messenger inbox, i.e. a staff member
// has taken over the conversation and the AI needs to back off.
function isHumanStaffEcho(event: MessengerEvent): boolean {
  if (!event.message?.is_echo) return false;
  const ourAppId = process.env.META_APP_ID;
  return String(event.message.app_id || "") !== ourAppId;
}

// Meta retries a webhook on any non-2xx or slow response, so every event
// must be deduped on its own message id before we act on it twice.
async function alreadyProcessed(mid: string): Promise<boolean> {
  const sb = createSupabaseClient();
  const { data } = await sb.from("lq_messages").select("id").eq("meta_message_id", mid).maybeSingle();
  return !!data;
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");

  if (!verifyMetaSignature(rawBody, signature)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  const payload = JSON.parse(rawBody);
  if (payload.object !== "page") return NextResponse.json({ ok: true });

  for (const entry of payload.entry || []) {
    for (const change of (entry.changes || []) as LeadgenChange[]) {
      if (change.field !== "leadgen") continue;
      const { leadgen_id: leadgenId, page_id: pageId } = change.value || {};
      if (!leadgenId || !pageId) continue;

      if (pageId === LS_GROWTH_OWN_PAGE_ID) {
        try {
          await createLeadFromMetaAdsForm(leadgenId, pageId);
        } catch (err) {
          console.error("own meta ads lead ingestion failed", err);
        }
        continue;
      }

      const channel = await resolveChannelByPageId(pageId);
      if (!channel) continue; // page not connected to any client

      const sb = createSupabaseClient();
      const { data: existing } = await sb
        .from("lq_conversations")
        .select("id")
        .eq("client_id", channel.clientId)
        .contains("contact", { leadgen_id: leadgenId })
        .maybeSingle();
      if (existing) continue; // Meta retried this same form submission

      try {
        const fieldData = await fetchLeadgenDetails(leadgenId, channel.pageAccessToken);
        const fields = parseLeadgenFields(fieldData);
        await createLeadFromFacebookForm({ clientId: channel.clientId, channelId: channel.channelId, leadgenId, fields });
      } catch (err) {
        console.error("lead-qual meta webhook leadgen failed", err);
      }
    }

    for (const event of (entry.messaging || []) as MessengerEvent[]) {
      const text = textForEvent(event);
      if (!text) continue; // skip delivery/read receipts, etc.
      if (event.message?.mid && (await alreadyProcessed(event.message.mid))) continue;

      // Echoes of our own AI-sent replies carry our app_id and need no
      // action — they're just Meta confirming delivery of a message we
      // already logged when runTurn() generated it.
      if (event.message?.is_echo && !isHumanStaffEcho(event)) continue;

      if (isHumanStaffEcho(event)) {
        // A staff member replied directly in the Page inbox: sender is the
        // Page, recipient is the lead (opposite of a normal inbound message).
        const channel = await resolveChannelByPageId(event.sender.id);
        if (!channel) continue;

        const sb = createSupabaseClient();
        const { data: existing } = await sb
          .from("lq_conversations")
          .select("id")
          .eq("client_id", channel.clientId)
          .eq("channel_id", channel.channelId)
          .contains("contact", { psid: event.recipient.id })
          .order("started_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!existing) continue; // human messaged a lead with no AI conversation on record

        await sb.from("lq_messages").insert({
          conversation_id: existing.id,
          role: "staff",
          content: text,
          meta_message_id: event.message?.mid || null,
        });
        await sb.from("lq_conversations").update({ paused_at: new Date().toISOString() }).eq("id", existing.id);
        continue;
      }

      const channel = await resolveChannelByPageId(event.recipient.id);
      if (!channel) continue; // page not connected to any client — nothing to do

      const sb = createSupabaseClient();
      // Match this lead's most recent conversation regardless of status —
      // otherwise a lead who messages again after being qualified/nurtured
      // finds no "active" row and silently starts a brand new conversation
      // with no history, causing the AI to re-greet and re-run qualification
      // from scratch.
      const { data: existing } = await sb
        .from("lq_conversations")
        .select("id, started_at")
        .eq("client_id", channel.clientId)
        .eq("channel_id", channel.channelId)
        .contains("contact", { psid: event.sender.id })
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      try {
        const result = await runTurn({
          clientId: channel.clientId,
          conversationId: existing?.id || null,
          userMessage: text,
          channelId: channel.channelId,
          contact: { psid: event.sender.id },
          metaMessageId: event.message?.mid,
        });
        if (result.reply) {
          // Belt-and-suspenders: the qualification path above can spend real
          // time on calendar booking / Slack / email before getting here, so
          // paused_at is re-checked one last time right before the message
          // actually goes out to Messenger.
          const { data: stillActive } = await sb.from("lq_conversations").select("paused_at, started_at").eq("id", result.conversationId).single();

          // Hard rule: never talk over a human, and never rely solely on
          // paused_at to know one's there — that flag only gets set if the
          // echo webhook event for their reply actually arrived, which is
          // exactly what silently failed once already (see humanRepliedOnFacebook's
          // comment). This asks Facebook's own thread directly, right before
          // sending, regardless of what our own state thinks.
          let humanTookOver = !!stillActive?.paused_at;
          if (!humanTookOver) {
            try {
              // Scoped to every conversation row for this same lead (psid),
              // not just result.conversationId — Facebook's own thread is
              // one continuous history per lead regardless of how many
              // lq_conversations rows we've split it into on our side (e.g.
              // a qualified/nurtured lead's conversation gets reused, but a
              // manually reset/deleted row starts a fresh one with no
              // memory of what was already sent). Scoping to only the
              // current conversation meant the very last message actually
              // sent to this lead on Facebook could be invisible here,
              // making a perfectly normal AI reply look like an
              // unrecognized human takeover.
              const { data: siblingConversations } = await sb
                .from("lq_conversations")
                .select("id")
                .eq("client_id", channel.clientId)
                .eq("channel_id", channel.channelId)
                .contains("contact", { psid: event.sender.id });
              const conversationIds = (siblingConversations || []).map((c) => c.id);
              const { data: recentAssistantMsgs } = await sb
                .from("lq_messages")
                .select("content")
                .in("conversation_id", conversationIds.length ? conversationIds : [result.conversationId])
                .eq("role", "assistant")
                .order("created_at", { ascending: false })
                .limit(5);
              const knownTexts = (recentAssistantMsgs || []).map((m) => m.content);
              // Floored to when this conversation started (not to this
              // message's own timestamp — see humanRepliedOnFacebook's
              // comment for why that distinction matters: a human's reply
              // naturally predates the lead's next message, which is what
              // triggers this very check). But also ceilinged to this
              // message's own timestamp, so Facebook's Instant Reply/Away
              // Message automation — which re-fires on this very message and
              // lands at/after it — doesn't get mistaken for that human
              // reply (see humanRepliedOnFacebook's comment on the ceiling).
              //
              // Pulled from `stillActive` (the just-created-or-fetched
              // conversation row), not `existing` — `existing` is looked up
              // BEFORE runTurn() creates the conversation, so for a lead's
              // very first-ever message it's always null and this floor
              // silently vanished, leaving only the ceiling to guard against
              // Instant Reply — which doesn't work either, since Facebook can
              // record that greeting's timestamp at or even *before* the
              // lead's own triggering message (see humanRepliedOnFacebook's
              // comment). This is what still let Libby Hayes' (Coast Build)
              // and a Tolaga Bay lead's first-ever messages through on
              // 2026-10-20, after the floor/ceiling fix had already deployed.
              const conversationStartedAtMs = stillActive?.started_at ? new Date(stillActive.started_at).getTime() : undefined;
              const verify = await humanRepliedOnFacebook(event.recipient.id, event.sender.id, channel.pageAccessToken, knownTexts, conversationStartedAtMs, event.timestamp);
              if (verify.humanReplied) {
                humanTookOver = true;
                console.error("lead-qual: human reply detected on Facebook that never reached our webhook, staying silent", {
                  conversationId: result.conversationId,
                  message: verify.message,
                });
                await sb.from("lq_conversations").update({ paused_at: new Date().toISOString(), status: "needs_human" }).eq("id", result.conversationId);
              }
            } catch (err) {
              // Fail CLOSED, not open: this check exists specifically because
              // trusting our own state (paused_at) once let the AI talk over
              // a human twice already. If the one thing that actually verifies
              // against Facebook can't run, silently sending anyway defeats
              // the entire point of the check — better to skip one reply and
              // flag it for a human than risk contradicting one who already
              // replied. Marked needs_human so it surfaces for review rather
              // than silently vanishing.
              humanTookOver = true;
              console.error("lead-qual meta webhook humanRepliedOnFacebook check failed, staying silent (fail closed)", err);
              await sb.from("lq_conversations").update({ status: "needs_human" }).eq("id", result.conversationId);
            }
          }

          if (!humanTookOver) {
            await sendMessengerReply(channel.pageAccessToken, event.sender.id, result.reply);
          }
        }
      } catch (err) {
        console.error("lead-qual meta webhook turn failed", err);
      }
    }
  }

  return NextResponse.json({ ok: true });
}
