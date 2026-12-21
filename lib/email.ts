import nodemailer from "nodemailer";
import { Resend } from "resend";
import { Lead } from "./types";
import { MailAccount } from "./gmail";
import { htmlToText } from "./templates";
import { createSupabaseClient } from "./supabase";

const FROM = `Lucky <${process.env.GMAIL_USER}>`;
const ZOHO_FROM = `Lucky <${process.env.ZOHO_EMAIL_USER}>`;
// lucky@lsgrowth.agency's own Google Workspace mailbox (added 2026-12-22) —
// onboarding/recap emails send from here now instead of the lsgrowthagency.co@gmail.com
// drafting account, so the From header actually matches the real address.
const LUCKY_FROM = `Lucky <${process.env.LUCKY_EMAIL_USER}>`;
// GMAIL_USER is actually lsgrowthagency.co@gmail.com (the IMAP/drafting
// account), not Lucky's own inbox — bccing these per-lead sends there meant
// he never actually saw a copy of them anywhere he checks. Hardcoded
// separately from GMAIL_USER (2026-12-15) rather than changing that var,
// which also drives IMAP auth/Gmail drafting across the app.
const LUCKY_PERSONAL_EMAIL = "lucky@lsgrowth.agency";
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://app.lsgrowth.agency";
export const BOOKING_URL = process.env.BOOKING_URL || "https://lsgrowth.agency/book";
const LOGO_URL = `${APP_URL}/logo.png`;

// Bulk/automated outreach (cold initial emails, follow-up sequences, campaign
// emails) goes through Resend on the verified lsgrowth.agency domain instead
// of Lucky's personal Gmail account — that volume of cold mail is exactly
// what gets a Gmail account flagged or suspended. Replies land in the
// dedicated Zoho outreach mailbox via Reply-To, kept separate from Lucky's
// personal Gmail. Manual, low-volume sends (meeting reminders, inbox
// replies/compose) stay on whichever account the Inbox page is viewing.
// "Lucky from LS Growth" reads as a company broadcast, not a person - one of
// the signals Gmail's classifier weighs when deciding Primary vs Promotions.
// A plain personal name costs nothing (the from address and domain, which
// are what actually carry SPF/DKIM auth, are unchanged) and is a safer bet.
// Switched the local-part from outreach@ to lucky@ on 2026-09-21 after a real
// send from outreach@ landed in Promotions — "outreach" reads as a mailing
// list/broadcast address to Gmail's classifier even with a personal display
// name attached. Still Resend on the verified domain, not personal Gmail
// SMTP, so this doesn't reintroduce the account-suspension risk above.
//
// Switched lucky@ -> sales@ -> harry@ on 2026-10-16 after a recipient
// threatened to report the domain for spam, following the Wellington
// re-send incident (see lib/leads.ts nextStepFor comment) — tried a
// fictional "Harry" persona so a burned address wouldn't carry Lucky's own
// name. Reverted back to "Lucky" the same day: leads Lucky's actually
// cold-called remember HIS name, not a stranger's — a call-then-email
// follow-up ("tried calling you...") lands wrong signed by someone the
// recipient never spoke to. Landed on ls@ as the address instead of
// lucky@ again, to at least not reuse the literal address the complaint
// named. Same domain, same Resend infra, so this still doesn't reset
// domain-level SPF/DKIM reputation on its own.
//
// Switched ls@ -> hello@ on 2026-10-22, per Lucky, while reply rates stay
// depressed post-incident — explicitly NOT outreach@ (already tried and
// reverted 2026-09-21 for reading as a mailing-list address and landing in
// Promotions). Same caveat as every switch above still applies: this is
// the same domain/Resend infra, so it does not reset domain-level
// reputation on its own — recovery there is a function of time and
// engagement, not the local-part.
const BULK_FROM = "Lucky <hello@lsgrowth.agency>";
// Meeting reminders (day-before, day-of) get their own identity, separate
// from both outreach@ (bulk sequences) and lucky@ (one-to-one cold-call
// follow-ups) — these are transactional/logistics mail to someone who
// already booked, a different content pattern than cold outreach, and
// mixing it into either of those sender histories would drag its
// reputation down with whatever the other one is doing.
const BOOKINGS_FROM = "Lucky <bookings@lsgrowth.agency>";
// Reply-To for cold/bulk campaign sends. Was ZOHO_EMAIL_USER, an
// @lsgrowth.agency address — but this domain's MX has only ever pointed at
// Google Workspace, never Zoho, so mail sent to that address never reached
// the Zoho mailbox lib/gmail.ts was polling for it. Confirmed 2026-10-30:
// zero genuinely-detected replies in 9+ days despite continued sending.
// Switched to Resend's own inbound receiving (needs one MX record on this
// subdomain, see RESEND_INBOUND_DOMAIN) so replies arrive via the
// email.received webhook (app/api/webhooks/resend/route.ts) instead of an
// IMAP poll of a mailbox that was never reachable in the first place.
const REPLY_TO_ADDRESS = process.env.RESEND_REPLY_TO || "replies@inbound.lsgrowth.agency";
// Emails TO LS Growth's own clients (e.g. "you've got a new booking" from
// notifyBookedLeads) — separate identity from bookings@ (which goes to
// their leads/prospects) and from personal Gmail, which these used to send
// through via sendFreeformEmail's Gmail default. Moved off Gmail so this
// keeps working at any volume and doesn't ride on Lucky's personal account.
const CLIENTS_FROM = "Lucky <clients@lsgrowth.agency>";
// Constructed lazily, not at module scope — this file gets imported (and
// therefore evaluated) by every route that touches it during Next's build-time
// "collecting page data" pass, including ones that never send bulk email. A
// missing RESEND_API_KEY in that environment used to throw at import time and
// fail the whole build rather than just the one send call that needed it.
let resend: Resend | null = null;
function getResend(): Resend {
  if (!resend) resend = new Resend(process.env.RESEND_API_KEY);
  return resend;
}

function getTransport() {
  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  });
}

function getZohoTransport() {
  return nodemailer.createTransport({
    host: "smtp.zoho.com.au",
    port: 465,
    secure: true,
    auth: {
      user: process.env.ZOHO_EMAIL_USER,
      pass: process.env.ZOHO_EMAIL_APP_PASSWORD,
    },
  });
}

function getLuckyTransport() {
  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.LUCKY_EMAIL_USER,
      pass: process.env.LUCKY_EMAIL_APP_PASSWORD,
    },
  });
}

// Returns Resend's own id for the send so callers can stash it on the
// email_sends row — the /api/webhooks/resend route matches a later
// delivered/bounced/complained event back to that row by this id.
// RFC 8058 one-click unsubscribe headers — Gmail/Yahoo both weigh the
// presence of a working List-Unsubscribe on cold/bulk mail when deciding
// Primary vs Promotions vs Spam, and NZ's Unsolicited Electronic Messages
// Act requires a real opt-out mechanism on commercial email, which this
// didn't have at all before (the only way out was replying and asking).
// Only built when a leadId is given — transactional sends (client
// notifications, booking confirmations) aren't cold outreach and don't need
// an unsubscribe link.
function unsubscribeHeaders(leadId?: string): Record<string, string> {
  if (!leadId) return {};
  const url = `${APP_URL}/api/unsubscribe?id=${encodeURIComponent(leadId)}`;
  return {
    "List-Unsubscribe": `<mailto:${REPLY_TO_ADDRESS}?subject=unsubscribe>, <${url}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

async function sendBulkMail(opts: {
  to: string; subject: string; html: string; text: string; bcc?: string; from?: string;
  leadId?: string;
  attachments?: { filename: string; content: string }[];
}): Promise<string | null> {
  const { data, error } = await getResend().emails.send({
    from: opts.from || BULK_FROM,
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
    text: opts.text,
    reply_to: REPLY_TO_ADDRESS,
    headers: unsubscribeHeaders(opts.leadId),
    ...(opts.bcc ? { bcc: opts.bcc } : {}),
    ...(opts.attachments ? { attachments: opts.attachments } : {}),
  });
  if (error) throw new Error(error.message);
  return data?.id || null;
}

// step is threaded into the tracking URL so a click can be joined back to
// the exact email_sends row (lead_id, step) it came from, not just the lead
// as a whole — see generateEmailLearnings in lib/emailLearning.ts. No pixel
// generated here any more (see buildFinalEmailHtml) — every sender already
// relied on click tracking alone, so this just stopped returning the one
// value nothing still used.
function buildLinks(leadId: string, step: string) {
  const stepParam = `&step=${encodeURIComponent(step)}`;
  const ctaLink = `${APP_URL}/api/click?id=${encodeURIComponent(leadId)}${stepParam}&url=${encodeURIComponent(BOOKING_URL)}`;
  return { ctaLink };
}

// AI-generated email bodies (cold-call follow-ups, etc.) link straight to real
// URLs instead of the {{CTA_LINK}} placeholder, so those clicks never hit
// /api/click and never get logged. Rewrite every link to go through the
// tracker, preserving the real destination as a query param.
function wrapLinksForTracking(html: string, leadId: string, step: string): string {
  return html.replace(/href="(https?:\/\/[^"]+)"/g, (match, url: string) => {
    if (url.includes("/api/click")) return match;
    return `href="${APP_URL}/api/click?id=${encodeURIComponent(leadId)}&step=${encodeURIComponent(step)}&url=${encodeURIComponent(url)}"`;
  });
}

async function logSend(leadId: string, step: string, subject: string, bodyHtml: string, resendId?: string | null) {
  try {
    const sb = createSupabaseClient();
    await sb.from("email_sends").insert({ lead_id: leadId, step, subject, body_html: bodyHtml, resend_id: resendId || null });
  } catch {}
}

export async function sendReminderEmail(to: string, subject: string, body: string) {
  const transport = getTransport();
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.6;max-width:560px;">${body.split("\n").map(l => l.trim() ? `<p style="margin:0 0 12px">${l}</p>` : "").join("")}</div>`;
  await transport.sendMail({ from: FROM, to, subject, html, text: body });
}

export async function sendFreeformEmail(
  to: string,
  subject: string,
  body: string,
  inReplyTo?: string,
  references?: string,
  // Defaults to "lucky" (lucky@lsgrowth.agency's own Google Workspace
  // mailbox), not "gmail" (lsgrowthagency.co@gmail.com) — every automated
  // onboarding/recap caller that doesn't pass an account explicitly (kickoff
  // email, onboarding-call recap, sales-call recap, call-followup) now sends
  // from Lucky's real address. The Inbox compose route still passes "gmail"
  // or "zoho" explicitly via its own account picker, unaffected by this.
  account: MailAccount = "lucky",
) {
  const transport = account === "zoho" ? getZohoTransport() : account === "lucky" ? getLuckyTransport() : getTransport();
  const from = account === "zoho" ? ZOHO_FROM : account === "lucky" ? LUCKY_FROM : FROM;
  const isHtml = /<[a-z][\s\S]*>/i.test(body);
  const html = isHtml
    ? body
    : `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.65;white-space:pre-wrap">${body}</div>`;
  const text = isHtml ? body.replace(/<[^>]+>/g, "") : body;
  await transport.sendMail({
    from,
    to,
    subject,
    html,
    text,
    ...(inReplyTo && { inReplyTo, references: references || inReplyTo }),
  });
}

export async function sendGmailFollowup(lead: Lead, subject: string, bodyHtml: string, step: string = "custom", icsInvite?: string) {
  // Never had open/click tracking wired in at all (unlike sendPersonalizedEmail
  // below) — every cold-call email showed 0% opens/clicks on Email Tracking
  // regardless of what actually happened, since there was no pixel and no
  // link rewriting to record anything against.
  // No tracking pixel or logo <img> — same Promotions-tab reasoning as
  // sendResendFollowup above; still wraps links through /api/click for
  // click tracking since that isn't the signal that trips the classifier.
  const { ctaLink } = buildLinks(lead.lead_id, step);
  const filledBody = wrapLinksForTracking(bodyHtml.replace(/\{\{CTA_LINK\}\}/g, ctaLink), lead.lead_id, step);
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.5;max-width:560px;">
${filledBody}
  <p>Cheers,<br>Lucky<br>Founder, LS Growth<br>021 028 20190 | lsgrowth.agency</p>
</div>`;
  const text = htmlToText(filledBody);
  const transport = getTransport();
  await transport.sendMail({
    from: FROM,
    to: lead.email,
    subject,
    html,
    text,
    // nodemailer's icalEvent builds the text/calendar;method=REQUEST part
    // Gmail/Outlook render as a real invite (Yes/No/Maybe, add-to-calendar)
    // instead of a plain email — see lib/ics.ts.
    ...(icsInvite && { icalEvent: { method: "REQUEST", content: icsInvite } }),
  });
  await logSend(lead.lead_id, step, subject, html);
}

// Automated, cold, first-contact sequences (cold-call nudges, no-show
// follow-ups, proposal follow-ups, the video-intro/meeting-confirmation
// email) used to go through sendGmailFollowup below — but that's a scripted
// send, via SMTP app-password, to strangers, on a cron, with a tracking
// pixel and every link rewritten through a redirect domain. That exact
// pattern is what got the original bulk campaign system moved off Gmail to
// Resend in the first place (see BULK_FROM comment above); it just never
// got applied to these other automated flows, and they started landing in
// spam for the same underlying reason — Gmail's abuse detection reading a
// personal account as running a mail blast. Same body/signature/tracking as
// sendGmailFollowup, just sent through the authenticated outreach domain
// instead of Lucky's personal inbox. Reserve sendGmailFollowup for sends
// that are genuinely manual or to a lead who's already engaged (meeting
// reminders, inbox replies, Brain drafts Lucky approves one at a time).
export async function sendResendFollowup(lead: Lead, subject: string, bodyHtml: string, step: string = "custom") {
  const { ctaLink } = buildLinks(lead.lead_id, step);
  const filledBody = wrapLinksForTracking(bodyHtml.replace(/\{\{CTA_LINK\}\}/g, ctaLink), lead.lead_id, step);
  // No tracking pixel or logo <img> here (unlike the bulk campaign sender in
  // sendBulkMail's other callers) — an embedded open-tracking pixel plus a
  // logo image are exactly the signals Gmail's classifier reads as "this is
  // a marketing email" and routes to Promotions regardless of from-name.
  // Testing plain, image-free HTML for these one-to-one cold-call/follow-up
  // sends specifically; open tracking is lost here as a result.
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.5;max-width:560px;">
${filledBody}
  <p>Cheers,<br>Lucky<br>Founder, LS Growth<br>021 028 20190 | lsgrowth.agency</p>
</div>`;
  const text = htmlToText(filledBody);
  // Bcc Lucky's own Gmail so these per-lead cold-call/follow-up sends still
  // show up in his inbox the way they did before moving off Gmail SMTP —
  // he was checking his Sent folder for leads he'd just called and finding
  // nothing there once these switched to Resend.
  const resendId = await sendBulkMail({ to: lead.email, subject, html, text, bcc: LUCKY_PERSONAL_EMAIL, leadId: lead.lead_id });
  await logSend(lead.lead_id, step, subject, html, resendId);
}

// Meeting reminders (day-before, day-of) — bookings@lsgrowth.agency via
// Resend, kept separate from sendResendFollowup's lucky@ address (see
// BOOKINGS_FROM comment). No pixel/logo for the same Promotions-tab reason
// as the other Resend senders; still click-tracked.
export async function sendBookingsFollowup(lead: Lead, subject: string, bodyHtml: string, step: string = "booking") {
  const { ctaLink } = buildLinks(lead.lead_id, step);
  const filledBody = wrapLinksForTracking(bodyHtml.replace(/\{\{CTA_LINK\}\}/g, ctaLink), lead.lead_id, step);
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.5;max-width:560px;">
${filledBody}
  <p>Cheers,<br>Lucky<br>Founder, LS Growth<br>021 028 20190 | lsgrowth.agency</p>
</div>`;
  const text = htmlToText(filledBody);
  const resendId = await sendBulkMail({ to: lead.email, subject, html, text, bcc: LUCKY_PERSONAL_EMAIL, from: BOOKINGS_FROM, leadId: lead.lead_id });
  await logSend(lead.lead_id, step, subject, html, resendId);
}

// Same as sendBookingsFollowup, minus lead-tracking pixel/CTA rewriting/
// logSend — for meeting attendees who booked directly on the calendar and
// were never turned into a lead record, so there's no lead_id to tag the
// send against.
export async function sendPlainBookings(to: string, subject: string, bodyHtml: string) {
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.5;max-width:560px;">
${bodyHtml}
  <p>Cheers,<br>Lucky<br>Founder, LS Growth<br>021 028 20190 | lsgrowth.agency</p>
</div>`;
  const text = htmlToText(bodyHtml);
  await sendBulkMail({ to, subject, html, text, from: BOOKINGS_FROM });
}

// Same personal-Gmail send as sendGmailFollowup, minus the lead-tracking
// pixel/CTA rewriting/logSend — for meeting attendees who booked directly on
// the calendar and were never turned into a lead record (e.g. a title that
// doesn't match the "meet/call with X" pattern), so there's no lead_id to
// tag the send against.
export async function sendPlainGmail(to: string, subject: string, bodyHtml: string, icsInvite?: string) {
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.5;max-width:560px;">
${bodyHtml}
  <p>Cheers,<br>Lucky<br>LS Growth</p>
  <p><a href="https://lsgrowth.agency"><img src="${LOGO_URL}" alt="LS Growth" style="max-width:160px;height:auto;border:0;" /></a></p>
</div>`;
  const text = htmlToText(bodyHtml);
  const transport = getTransport();
  await transport.sendMail({
    from: FROM,
    to,
    subject,
    html,
    text,
    ...(icsInvite && { icalEvent: { method: "REQUEST", content: icsInvite } }),
  });
}

// Turns the AI-written bodyHtml + deterministic CTA block into the exact
// HTML that actually goes out — {{CTA_LINK}} filled in, links rewritten
// through the click tracker, signature appended. Exported so callers that
// need to evaluate the real final content (e.g. sendPipeline's common-sense
// check) see the same thing the recipient will, not a draft with an
// unresolved {{CTA_LINK}} placeholder still sitting in it — that placeholder
// is normal at the AI/quality-check stage but reads as a broken email to
// anything checking it after this point.
//
// Dropped the tracking pixel and logo <img> 2026-10-07 (previously the only
// thing distinguishing this sender from sendResendFollowup/
// sendBookingsFollowup below, which already went image-free for the same
// reason): an invisible open-tracking pixel plus a logo image is a known
// spam-filter fingerprint, and it was buying unreliable data anyway — iOS
// Mail and Gmail's own image proxy both pre-fetch remote images regardless
// of whether a human actually opened the email, so "opens" never meant what
// it looked like it meant. Click tracking (wrapLinksForTracking below) is
// untouched: a real click is a real click, no image load required.
// Briefly signed as "Harry" (2026-10-16), reverted same day — a lead Lucky
// already cold-called remembers HIS name, not a fictional persona's, so a
// mismatched signature undercuts the exact "tried calling you" opener this
// sequence relies on (see the calledBefore branch in emailTemplates.ts).
export function buildFinalEmailHtml(lead: Lead, bodyHtml: string, step: string): { html: string; text: string } {
  const { ctaLink } = buildLinks(lead.lead_id, step);
  const filledBody = wrapLinksForTracking(bodyHtml.replace(/\{\{CTA_LINK\}\}/g, ctaLink), lead.lead_id, step);
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.5;max-width:560px;">
${filledBody}
  <p>Cheers,<br>Lucky<br>LS Growth</p>
</div>`;
  return { html, text: htmlToText(filledBody) };
}

export async function sendPersonalizedEmail(
  lead: Lead,
  subject: string,
  bodyHtml: string,
  step: string = "custom",
  attachments?: { filename: string; content: string }[]
) {
  const { html, text } = buildFinalEmailHtml(lead, bodyHtml, step);
  const resendId = await sendBulkMail({ to: lead.email, subject, html, text, leadId: lead.lead_id, ...(attachments ? { attachments } : {}) });
  await logSend(lead.lead_id, step, subject, html, resendId);
}

// Review-funnel: the initial "how'd it go?" ask sent to a trade client's
// own past/completed-job customer. Signed with the trade business's own
// name (not Lucky/LS Growth) since the end customer has a relationship with
// that business, not with LS Growth — reply_to routes any reply straight to
// the business owner instead of into LS Growth's inbox.
export async function sendReviewRequestEmail(opts: {
  to: string; businessName: string; ownerEmail: string; customerName: string; jobDescription?: string | null; reviewLink: string;
}) {
  const jobLine = opts.jobDescription ? ` with your ${opts.jobDescription}` : "";
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.6;max-width:480px;">
  <p>Hey ${opts.customerName || "there"},</p>
  <p>Hope you're stoked${jobLine}. Mind giving us a quick heads up on how it went?</p>
  <p><a href="${opts.reviewLink}" style="display:inline-block;background:#111827;color:#fff;text-decoration:none;padding:10px 18px;border-radius:4px;font-weight:700;">How'd we do?</a></p>
  <p>Cheers,<br>${opts.businessName}</p>
</div>`;
  const text = `Hope you're stoked${jobLine}. Quick one, how'd it go? ${opts.reviewLink}`;
  await sendBulkMail({ to: opts.to, subject: `How'd we go${jobLine}?`, html, text, from: `${opts.businessName} <reviews@lsgrowth.agency>`, bcc: opts.ownerEmail });
}

// Private negative-feedback alert — the "bad" branch of the review-gating
// funnel. Goes straight to the business owner, never public, so they can
// sort it out directly with that customer (see app/review/[slug]).
export async function sendReviewFeedbackAlertEmail(opts: {
  ownerEmail: string; businessName: string; customerName: string | null; feedback: string;
}) {
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.6;max-width:480px;">
  <p>A customer flagged something wasn't quite right, kept private, hasn't gone anywhere public:</p>
  <p><strong>${opts.customerName || "Customer"}:</strong> ${opts.feedback}</p>
  <p>Worth a follow-up call if you can.</p>
</div>`;
  const text = `${opts.customerName || "Customer"} said: ${opts.feedback}`;
  await sendBulkMail({ to: opts.ownerEmail, subject: `Private feedback — ${opts.businessName}`, html, text, from: "LS Growth <reviews@lsgrowth.agency>" });
}

// Referral alert — offered to a happy customer right after "It was great!",
// before they're sent on to leave a Google review (see
// app/review/[slug]/ReviewFlow.tsx). Goes straight to the owner so they can
// follow up while it's warm.
export async function sendReviewReferralAlertEmail(opts: {
  ownerEmail: string; businessName: string; customerName: string | null; referralName: string; referralContact: string;
}) {
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.6;max-width:480px;">
  <p><strong>${opts.customerName || "A customer"}</strong> sent you a referral:</p>
  <p><strong>${opts.referralName}</strong> — ${opts.referralContact}</p>
  <p>Worth reaching out while it's fresh.</p>
</div>`;
  const text = `${opts.customerName || "A customer"} referred ${opts.referralName} — ${opts.referralContact}`;
  await sendBulkMail({ to: opts.ownerEmail, subject: `New referral — ${opts.businessName}`, html, text, from: "LS Growth <reviews@lsgrowth.agency>" });
}

// Transactional mail to an LS Growth client (not a lead/prospect) — e.g.
// "you've got a new booking" from notifyBookedLeads. Via Resend on
// clients@lsgrowth.agency instead of Lucky's personal Gmail. Callers pass
// already-wrapped HTML (their own <div style=...> container), same
// contract as sendFreeformEmail.
export async function sendClientEmail(to: string, subject: string, bodyHtml: string) {
  const isHtml = /<[a-z][\s\S]*>/i.test(bodyHtml);
  const html = isHtml
    ? bodyHtml
    : `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.65;white-space:pre-wrap">${bodyHtml}</div>`;
  const text = isHtml ? bodyHtml.replace(/<[^>]+>/g, "") : bodyHtml;
  await sendBulkMail({ to, subject, html, text, from: CLIENTS_FROM });
}
