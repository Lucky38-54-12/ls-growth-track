import { refreshPageTokenViaSystemUser, subscribeLeadgenOnly } from "@/lib/leadQual/meta";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Bearer-gated (CRON_SECRET) — one-off (or re-run after a token/permission
// change) trigger to subscribe a page's leadgen webhook field. Meta's
// subscribed_apps call needs a live page access token, so this isn't
// something that can be done once in the Meta UI and forgotten if the
// System User's permissions ever change.
export async function GET(req: NextRequest) {
  const secret = req.headers.get("authorization")?.replace("Bearer ", "");
  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const pageId = req.nextUrl.searchParams.get("pageId");
  if (!pageId) return NextResponse.json({ error: "pageId required" }, { status: 400 });

  try {
    const pageAccessToken = await refreshPageTokenViaSystemUser(pageId);
    await subscribeLeadgenOnly(pageId, pageAccessToken);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 200 });
  }
}
