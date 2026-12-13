import { refreshPageTokenViaSystemUser } from "@/lib/leadQual/meta";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Bearer-gated (CRON_SECRET) — confirms the Business Manager's System User
// can fetch a page access token for a given page id, without ever exposing
// the token itself. Used to verify a newly-added page before wiring it up
// for real (e.g. LS Growth's own Page for self-lead Meta ads).
export async function GET(req: NextRequest) {
  const secret = req.headers.get("authorization")?.replace("Bearer ", "");
  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const pageId = req.nextUrl.searchParams.get("pageId");
  if (!pageId) return NextResponse.json({ error: "pageId required" }, { status: 400 });

  try {
    const token = await refreshPageTokenViaSystemUser(pageId);
    return NextResponse.json({ ok: true, tokenLength: token.length });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 200 });
  }
}
