// Shared between OnboardingCallCard.tsx (the live on-page script) and
// prepOnboardingCall.ts (the Brain-generated prep doc), so both read off
// one source and can't drift out of sync with each other.
export const ONBOARDING_CALL_AGENDA = [
  {
    heading: "Opening",
    body: "\"Hey [name], thanks for sending the proposal back, appreciate it. Got about 20 minutes to run you through what the next four months looks like so nothing catches you off guard?\" Then: \"Quick thing first — that proposal you signed is the contract now, so from here it's all about getting this live properly.\"",
  },
  {
    heading: "The 30/60/90/120 day roadmap",
    body: "\"Let me run you through the roadmap so a quiet first month doesn't worry you.\" \"Day 30's testing — a handful of leads while we figure out what's actually working.\" Make clear leads will start coming in from the first week, it's really about getting the targeting right to find better leads and people who are actually interested. \"Day 60, we've found the winners, leads should feel steadier.\" \"Day 90 it's repeatable — we know your cost per lead and cost per job.\" \"Day 120 there's a track record, that's when we talk pushing budget or going after a second offer.\" Agree on a first results review date before hanging up.",
  },
  {
    heading: "Creative process",
    body: "\"We'll send some examples through of the ads, and when you're happy we'll roll them out.\"",
  },
  {
    heading: "Review the footage",
    body: "By this point content should already be in hand, told on the sales call and sent through again on the content-request email, so this isn't an ask, it's a check. Go through what they've actually sent against the trade-specific creative list, confirm it's real and usable, and flag anything missing, wrong angle, or unusable so they know exactly what to redo or send through before anything gets built.",
  },
  {
    heading: "Confirm the advertising offer",
    body: "Pin down exactly what's being advertised before building anything: which services are most profitable, which they actually want more bookings for, any service to avoid advertising altogether, their average job value, the locations they service, and any customer type they don't want. This should mostly confirm what came out on the sales call, if something's changed, catch it here, not after creatives are built.",
  },
  {
    heading: "Confirm lead tracking",
    body: "Since leads get personally qualified before they reach the client, this is about visibility, not follow-up ownership. \"Last bit on setup — how do you want booked jobs tracked back to the leads that produced them?\" Agree on where this gets logged so it's ready for the fortnightly check-in and monthly report.",
  },
  {
    heading: "No content, no start date",
    body: "\"One thing to flag — we can't lock a start date till [missing content] is in. Same thing we said on the sales call. Once it lands we're straight in.\"",
  },
  {
    heading: "Objection handling",
    body: "Only if it comes up: \"Weak creative underperforms, looks cheap, and ends up costing more than the couple days' wait does.\" \"That's what the roadmap's for — day 30's meant to be quieter while we test.\"",
  },
  {
    heading: "Lock in a recurring check-in",
    body: "\"Let's catch up every 2 weeks just to see how everything's tracking along — when works for you?\" Then lock it in while you're both still on the call: \"Let's lock a recurring check-in, every two weeks. Every second one doubles as your monthly report. [Day] at [time] work?\"",
  },
  {
    heading: "Close",
    body: "\"To recap — first review's [date], you're sending [X] by [date], check-ins are every second [day] at [time]. [Start date's locked for X / no start date yet, just when you'll send through].\" \"Sorted, I'll send a recap after this.\"",
  },
];
