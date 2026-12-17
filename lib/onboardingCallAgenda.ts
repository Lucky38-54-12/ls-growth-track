// Shared between OnboardingCallCard.tsx (the live on-page script) and
// prepOnboardingCall.ts (the Brain-generated prep doc), so both read off
// one source and can't drift out of sync with each other.
export const ONBOARDING_CALL_AGENDA = [
  {
    heading: "Opening",
    body: "Thank them for the proposal yes, keep it quick and personal. Set the frame: this call is where the content gets handed over, the proposal they already got gets signed as the contract, and they know exactly what the next four months look like so nothing catches them off guard.",
  },
  {
    heading: "The 30/60/90/120 day roadmap",
    body: "Walk through all four stages so a quiet first month doesn't spook them. Day 30 is testing, finding which ads and offers actually get the phone ringing, a handful of leads while we figure out what works, some weeks quieter than others and that's normal. Day 60 is once we've found the winners and started pushing harder on them, leads should be steadier, first jobs from month one should be landing now. Day 90 is when it should feel repeatable, we know their cost per lead and cost per job instead of guessing, check-ins turn into a real pattern. Day 120 is when there's a track record, that's when we talk pushing budget further or going after a second offer, backed by numbers instead of a hunch. Say it straight: if month one looks quiet, that's not the point you judge this by, day 90 and day 120 is. Agree on a first results review date before hanging up.",
  },
  {
    heading: "Creative process",
    body: "Explain there's no fixed limit on revisions, we keep adjusting the creative until they're genuinely happy with it. Set the expectation that turnaround takes a few days, not same day.",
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
    body: "Since leads get personally qualified before they reach the client, this is about visibility, not follow-up ownership: how should booked jobs get tracked back to the leads that produced them, and what should happen if a qualified lead doesn't answer when followed up with. Agree on where this gets logged so it's ready for the fortnightly check-in and monthly report.",
  },
  {
    heading: "No content, no start date",
    body: "This was already made clear on the sales call, not something to negotiate fresh here: no campaign start date gets agreed until content is actually in hand, reviewed in the step above. If it somehow still isn't in hand by this call, the only thing that gets locked in today is when they'll send it, not a launch date.",
  },
  {
    heading: "Objection handling",
    body: "If they push back on waiting for creatives, explain a campaign built on weak or no creative underperforms, looks cheap, and costs them money for worse results. If they ask why results aren't instant, point back to the 30/60/90/120 roadmap already covered.",
  },
  {
    heading: "Lock in a recurring check-in",
    body: "Get a day/time that actually works for them, every 2 weeks, while you're both still on the call. Tell them straight what it's for: catching up on what's working, what's not, and which jobs have actually closed from the leads they've had. Every second one of these doubles as the monthly report.",
  },
  {
    heading: "Close",
    body: "Confirm the first review date out loud. Confirm who's sending the creatives and by when. Confirm the recurring check-in day/time. If creatives are already in hand, lock in a start date now, if not, don't. Worth saying on the sales call itself too: tell them everything, content, timelines, access, gets properly reviewed and locked in at the onboarding call, so they come in expecting that.",
  },
];
