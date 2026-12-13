import { NextRequest, NextResponse } from "next/server";
import { COOKIE_NAME, verifySessionToken } from "@/lib/session";
import { CLIENT_COOKIE_NAME, verifyClientSessionToken } from "@/lib/leadQual/clientAuth";

const PUBLIC_PATHS = [
  "/login", "/api/login", "/api/click", "/api/open", "/api/unsubscribe", "/api/ping", "/api/lead-qual/webhooks/meta",
  "/api/sales-calls/webhooks/fireflies",
  "/api/webhooks/resend",
  // Client-facing self-serve connect flow — a client completes this in their
  // own browser, logged into their own Google/Facebook account, so it can't
  // sit behind our dashboard login (see /connect/[clientId]/page.tsx).
  "/connect",
  "/api/lead-qual/public",
  "/api/lead-qual/oauth/google",
  "/api/lead-qual/oauth/facebook",
  // Logo/signature images embedded into generated Google Docs — the Docs API
  // fetches these over plain HTTP with no session cookie, so they can't sit
  // behind the dashboard login.
  "/agreement-assets",
  // Video + thumbnail sent to leads in follow-up emails — a lead opening the
  // link isn't logged into the dashboard, so this can't sit behind the
  // session cookie either (same reasoning as /agreement-assets above).
  "/videos",
  // Review-gating funnel: a client's own customer taps this from an email,
  // not logged into our dashboard. Only the page + its read/respond
  // endpoints are public — /api/review-funnel/clients and /send-batch stay
  // behind the dashboard session, Lucky-only.
  "/review",
  "/api/review-funnel/public",
  "/api/review-funnel/respond",
  "/api/review-funnel/referral",
];

// The client portal has its own login entirely separate from the internal
// dashboard's — a client is never given, and should never need, admin
// credentials. Handled before the admin-session check below so /portal
// never falls through to a redirect at the admin /login.
// /portal/onboarding/[token] is a separate, unrelated flow (a client
// confirming onboarding details after a deal closes, not the lq_clients
// leads portal) — it authenticates itself via the token in the URL
// (lib/onboardingPortalAuth.ts), so it never needs the lq_client cookie.
// /portal/checkin/[token] is the same pattern for the weekly job-outcome
// check-in email link (lib/checkinPortalAuth.ts) — tapped from an email, no
// browser session to carry a cookie.
const PORTAL_PUBLIC_PATHS = ["/portal/login", "/portal/verify", "/portal/onboarding", "/portal/checkin", "/api/portal"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname === "/portal" || pathname.startsWith("/portal/") || pathname.startsWith("/api/portal")) {
    if (PORTAL_PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
      return NextResponse.next();
    }
    const clientToken = req.cookies.get(CLIENT_COOKIE_NAME)?.value;
    const clientId = clientToken ? await verifyClientSessionToken(clientToken) : null;
    if (clientId) return NextResponse.next();

    if (pathname.startsWith("/api")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/portal/login", req.url));
  }

  if (
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/")) ||
    pathname.startsWith("/api/cron") ||
    // Gates itself on CRON_SECRET rather than the dashboard session cookie —
    // needs to be callable from outside a logged-in browser session. Other
    // /api/admin/* routes stay behind the session cookie (some, like
    // bulk-sheet-sync, have no auth check of their own).
    pathname === "/api/admin/scan-callback-notes" ||
    pathname === "/api/admin/rank-sheets-today" ||
    pathname === "/api/admin/rename-sheets" ||
    pathname === "/api/admin/notify" ||
    pathname === "/api/admin/automation-status" ||
    pathname === "/api/admin/generate-invoice" ||
    pathname === "/api/admin/check-page-access" ||
    pathname === "/api/admin/subscribe-page-leadgen" ||
    pathname === "/api/admin/backfill-own-meta-leads"
  ) {
    return NextResponse.next();
  }

  const token = req.cookies.get(COOKIE_NAME)?.value;
  if (token && (await verifySessionToken(token))) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const loginUrl = new URL("/login", req.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|logo.png).*)"],
};
