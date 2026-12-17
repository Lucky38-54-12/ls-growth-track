-- Tracks the day-4 pre-onboarding-call nudge email (lib/onboardingPreCallNudge.ts),
-- fired by daily-maintenance if a client's Drive folder is still empty 3 days
-- before their onboarding call. This column is just the send-once guard —
-- there's no separate "pending" status like the other onboarding emails,
-- since this one auto-sends with no review step (it's a nudge, nothing in
-- it can be wrong).
alter table onboarding_clients
  add column if not exists pre_onboarding_nudge_sent_at timestamptz;
