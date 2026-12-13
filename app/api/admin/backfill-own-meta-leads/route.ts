import { backfillOwnMetaAdsLeads } from "@/lib/ownMetaLeads";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Bearer-gated (CRON_SECRET) — one-off (or re-runnable) pull of every
// historical Lead Ad submission on LS Growth Agency's own Page, for leads
// that came in before the live webhook was wired up. Safe to re-run.
export async function GET(req: NextRequest) {
  const secret = req.headers.get("authorization")?.replace("Bearer ", "");
  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await backfillOwnMetaAdsLeads();
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
