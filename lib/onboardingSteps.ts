// Manual progress checklist shown at the bottom of a client's onboarding
// page (OnboardingChecklist.tsx) — Lucky ticks these off by hand as a
// glance-friendly progress bar, separate from the automatic status pills
// on /command/onboarding (kickoff_email_status, creatives_received_at,
// onboarding_call_completed_at, handover_status) and the sales call's
// recap_status, which all update themselves. Steps here mirror the real
// post-sales-call flow (see the "LS Growth Onboarding Flow" board) —
// replaced 2026-12-17, the old list (Slack invite, ICP doc, email
// warming, lead list, templates) was left over from a different,
// cold-email-outreach-style onboarding and didn't match how this flow
// actually works for trade/Meta-ads clients.
export const ONBOARDING_STEPS = [
  { key: "agreement_signed",      label: "Agreement signed" },
  { key: "content_email_sent",    label: "Content-request email sent" },
  { key: "content_received",      label: "Content received from client" },
  { key: "onboarding_call_booked", label: "Onboarding call booked" },
  { key: "onboarding_call_done",  label: "Onboarding call completed" },
  { key: "access_confirmed",      label: "Calendar/Facebook/Ads Manager access confirmed" },
  { key: "handed_over",           label: "Handed over to marketing/campaign build" },
  { key: "campaign_launched",     label: "First campaign launched" },
  { key: "first_review",          label: "First results review scheduled" },
];
