import { createSupabaseClient } from "@/lib/supabase";
import { sendClientEmail } from "@/lib/email";
import { OnboardingClient } from "@/lib/types";

// Give someone 7 days to film content and they'll put it off till day 6,
// then forget. This fires on day 4 of the gap between the sales call
// closing (onboarding_clients.created_at, the closest thing we have to a
// start-of-the-7-day-clock timestamp — there's no stored onboarding-call
// date, see lib/onboardingPreCallNudge.ts comment below) and the onboarding
// call — 3 days before it — if the client's Drive folder is still empty.
// No approve/send step like the rest of the onboarding emails: it's a
// nudge, not a commitment, nothing in it can be wrong, so it just goes.
//
// Window: created_at between 4 and 10 days ago. The lower bound is the
// actual "day 4" trigger; the upper bound stops this firing forever for a
// client who never sends content and never books/completes the onboarding
// call — after 10 days it's a stalled client, not a timing nudge, and
// Lucky should be chasing that by hand instead.
const MIN_DAYS = 4;
const MAX_DAYS = 10;

export async function sendPreOnboardingNudges(): Promise<{ checked: number; sent: number }> {
  const sb = createSupabaseClient();

  const minCreatedBefore = new Date(Date.now() - MIN_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const maxCreatedAfter = new Date(Date.now() - MAX_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const { data: clients } = await sb
    .from("onboarding_clients")
    .select("*")
    .is("pre_onboarding_nudge_sent_at", null)
    .is("onboarding_call_completed_at", null)
    .eq("kickoff_email_status", "sent")
    .eq("photos_file_count", 0)
    .lte("created_at", minCreatedBefore)
    .gte("created_at", maxCreatedAfter)
    .not("email", "is", null);

  if (!clients || clients.length === 0) return { checked: 0, sent: 0 };

  let sent = 0;
  for (const row of clients as OnboardingClient[]) {
    if (!row.email) continue;
    try {
      const { subject, html } = buildPreOnboardingNudgeEmail(row);
      await sendClientEmail(row.email, subject, html);
      await sb.from("onboarding_clients").update({ pre_onboarding_nudge_sent_at: new Date().toISOString() }).eq("id", row.id);
      sent++;
    } catch (err) {
      console.error("sendPreOnboardingNudges failed for client", row.id, err);
    }
  }

  return { checked: clients.length, sent };
}

function buildPreOnboardingNudgeEmail(client: OnboardingClient): { subject: string; html: string } {
  const firstName = client.name?.split(" ")[0] || client.name || "there";
  const folderLine = client.portal_photos_folder_url
    ? `<a href="${client.portal_photos_folder_url}">drop your clips here</a>`
    : "the folder link I sent you earlier";

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.7;max-width:560px;">
  <p style="margin:0 0 10px">Hey ${firstName},<br>Hope the week's going well!</p>
  <p style="margin:0 0 10px">Just a quick heads-up ahead of our onboarding call, if you get a spare 5 minutes on a job today or tomorrow to knock out those before and after clips and drop them in your folder, we'll be all set to lock in your ad launch date on the call.</p>
  <p style="margin:0 0 10px">Here's your folder link again in case you need it: ${folderLine}.</p>
  <p style="margin:0">Cheers,<br>Lucky<br>LS Growth</p>
</div>`;

  return { subject: `Quick reminder before our call, ${client.company}`, html };
}
