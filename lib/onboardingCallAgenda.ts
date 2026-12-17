// Shared between OnboardingCallCard.tsx (the live on-page script) and
// prepOnboardingCall.ts (the Brain-generated prep doc), so both read off
// one source and can't drift out of sync with each other.
// Replaced 2026-12-18 — standardized on "Agreement" throughout (never
// "proposal", that word is reserved for the earlier sales-proposal concept
// in lib/proposalFollowup.ts, a different thing entirely), added the
// signed/unsigned backup opening line, folded the old separate "Confirm
// the advertising offer" / "Confirm lead tracking" / "Objection handling" /
// "Lock in a recurring check-in" sections into four tighter ones, and added
// the live Meta/Calendar access step (rendered as real checkboxes in
// OnboardingCallCard.tsx, matched on this array's heading starting with
// "Live tech").
export const ONBOARDING_CALL_AGENDA = [
  {
    heading: "1. Opening & Agreement check",
    body: "If signed: \"Hey [Name], thanks for getting that agreement signed so quickly — appreciate it. Got about 20–25 minutes to run through your content, get your Meta access sorted on screen share, and map out the next four months so nothing catches you off guard?\" Backup if unsigned: \"Hey [Name], good to see you again. Before we dive into the setup and roadmap, I noticed the agreement hasn't come through signed yet — let's quickly knock that out first so we're officially locked in.\"",
  },
  {
    heading: "2. Review the footage (no content, no start date)",
    body: "Check what they've uploaded against the trade's creative checklist on screen. If content's in & usable: \"Awesome, I can see you've dropped those clips into the folder — these before-and-afters and the intro clip are plenty for us to get moving. We'll cut these into a few ad variations, send them over for your thumbs-up, and once you're happy we'll roll them out. Turnaround on creative takes a few days, and there's no limit on revisions if you want anything tweaked.\" If content's missing or unusable: \"One thing to flag upfront — I see we're still missing [specific missing clips]. Just like we talked about on the sales call, we can't lock in a launch date until that's in hand. Weak creative ends up costing you more in wasted ad spend than waiting a couple of days does. What day can you definitely have those last clips uploaded by?\"",
  },
  {
    heading: "3. Confirm offer & lead tracking",
    body: "Offer & targeting check: \"Just to double-check before we build anything — we're pushing [core service], targeting [suburbs/city], and your average job value sits around $[X]. Are there any specific areas or job types you definitely don't want coming through?\" Lead tracking: \"Last bit on the workflow — how do you want to track which leads actually turn into booked jobs on your end? A quick shared sheet, or run through it together on our check-ins?\"",
  },
  {
    heading: "4. Live tech & Meta access (screen share, 5 min)",
    body: "Share screen or have the client share theirs, tick off the checklist below before moving on: \"Sweet, let's get the tech side knocked out right now while we're both on so you don't have to mess around with links later. If you want to share your screen, I'll talk you through granting partner access to your Facebook Page and Ads Manager, and making sure your billing card is loaded in Meta.\"",
  },
  {
    heading: "5. The 30/60/90/120-day roadmap",
    body: "\"Now that's sorted, let me run you through how the next four months actually play out so you know what to expect at every stage.\" Week 1 & Day 30 (Testing & volume): right out of the gate in week one we're proving volume, getting the first 10+ leads through under the trial guarantee, then the rest of the first 30 days is testing ad angles and dialling in targeting so we find people who actually want to book, not just tyre-kickers. Day 60 (Consistency): the weaker ads are cut, we've doubled down on the winners, lead flow and bookings feel steadier week to week. Day 90 (Predictable): it's repeatable — we know the exact cost per lead and cost per booked job. Day 120 (Scale): there's a four-month track record, that's when we talk pushing budget harder or rolling out a second offer.",
  },
  {
    heading: "6. Lock in check-ins & close",
    body: "\"Let's lock in a quick 15-minute catch-up every two weeks so we can review lead quality and booked jobs — every second one doubles as your monthly report. What day and time usually suits you best?\" Final recap, read out loud: \"Awesome, just to recap before we jump off: [if content's in] your campaign start date is locked in for [Date], and our first results review will be [Date]. [if content's missing] no start date locked just yet — you're sending [missing content] by [Date], and as soon as that lands we're straight into the build. Our recurring catch-ups are every second [Day] at [Time].\" \"Sorted — I'll flick you a quick recap message shortly. Talk soon!\"",
  },
];

// The 4 live-access items ticked off live on screen share during section 4
// above. Rendered as real checkboxes in OnboardingCallCard.tsx, stored in
// onboarding_clients.completed_steps (same array/toggle pattern as
// lib/onboardingSteps.ts) so they persist and show on the recap panel too.
export const LIVE_ACCESS_CHECKLIST = [
  { key: "fb_page_access",      label: "Facebook Page partner/admin access granted" },
  { key: "ads_manager_access",  label: "Meta Business Suite & Ads Manager access granted" },
  { key: "billing_card_verified", label: "Client's payment card added & verified inside Meta Ads Manager" },
  { key: "calendar_access",     label: "Calendar / booking link connected or confirmed" },
];
