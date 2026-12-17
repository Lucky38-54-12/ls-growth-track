import { NextRequest, NextResponse } from "next/server";
import { exchangeAgencyCodeAndConnect } from "@/lib/agencyFacebookOAuth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const base = `${req.nextUrl.origin}/command/organic`;
  if (!code) return NextResponse.redirect(`${base}?fbError=${encodeURIComponent("No code returned from Facebook")}`);

  try {
    const result = await exchangeAgencyCodeAndConnect(code);
    if (result.connected) {
      return NextResponse.redirect(`${base}?fbConnected=${encodeURIComponent(result.pageName)}`);
    }
    return NextResponse.redirect(`${base}?fbPending=${result.pendingId}`);
  } catch (e) {
    return NextResponse.redirect(`${base}?fbError=${encodeURIComponent(e instanceof Error ? e.message : "Facebook connect failed")}`);
  }
}
