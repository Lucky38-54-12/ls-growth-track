// Builds the "here's what I need from you" content-request email, auto-
// drafted once a deal closes (held pending, same pattern as the sales-call
// recap — see lib/logSalesCall.ts). Purely about content: a trade-specific
// list of exactly what to send (same list used on the onboarding-call prep
// doc, see lib/creativeAskExamples.ts, so the two never drift apart), a
// link to Lucky's own example-content folder so they can see what "good"
// looks like, and their own Drive folder to actually drop files into (or
// WhatsApp as a fallback). Deliberately carries no /connect link — Calendar
// + Facebook Page + Ads Manager access is handled live on the onboarding
// call instead, since no client has managed to self-serve that one. The
// signed agreement itself goes through separate e-signature software, not
// this email — no agreement link here.
import { creativeAsksFor } from "./creativeAskExamples";

export interface KickoffEmailInput {
  clientName: string;
  company: string;
  photosFolderUrl: string;
  whatsappNumber: string;
  trade?: string | null;
  exampleContentFolderUrl?: string | null;
}

function whatsappLink(number: string): string {
  return `https://wa.me/${number.replace(/[^\d]/g, "")}`;
}

export function buildKickoffEmail(input: KickoffEmailInput): { subject: string; html: string } {
  const subject = `What I'll need from you, ${input.company}`;
  const firstName = input.clientName.split(" ")[0] || input.clientName;
  const asks = creativeAsksFor(input.trade);
  const asksList = asks.map((a) => `<li style="margin:0 0 6px">${a}</li>`).join("");

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.6;max-width:560px;">
  <p style="margin:0 0 12px">Hey ${firstName},</p>
  <p style="margin:0 0 12px">Good chatting, keen to get things moving.</p>
  <p style="margin:0 0 12px">Please have a look at the folders below before you start filming, this won't take longer than 5 to 10 minutes while you're on site. Once you've filmed it all, drop the clips straight into the folder we've sent you access to.</p>
  <p style="margin:0 0 8px">Here's exactly what I'll need from you for the ads:</p>
  <ul style="margin:0 0 16px;padding-left:20px">${asksList}</ul>
  ${input.exampleContentFolderUrl ? `<p style="margin:0 0 16px">Please check this <a href="${input.exampleContentFolderUrl}">folder of examples</a>, doesn't need to be anywhere near as polished, just real and usable.</p>` : ""}
  <p style="margin:0 0 16px">Easiest way to get it to me is to drop it into <a href="${input.photosFolderUrl}">this folder</a>, or send it on WhatsApp: <a href="${whatsappLink(input.whatsappNumber)}">${input.whatsappNumber}</a>.</p>
  <p style="margin:0 0 16px">Looking forward to the onboarding call we've already got booked in, we'll go through timelines, how the creative side works, and what to expect in the first couple months, and I'll get your Calendar/Facebook/Ads Manager access sorted with you live on that call.</p>
  <p style="margin:16px 0 0">Cheers,<br>Lucky<br>LS Growth</p>
</div>`;

  return { subject, html };
}
