import { NextRequest, NextResponse } from "next/server";
import { confirmAgencyPage } from "@/lib/agencyFacebookOAuth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const { pendingId, pageId } = await req.json();
  if (!pendingId || !pageId) return NextResponse.json({ error: "pendingId and pageId are required" }, { status: 400 });

  try {
    const { pageName } = await confirmAgencyPage(pendingId, pageId);
    return NextResponse.json({ ok: true, pageName });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not confirm Page" }, { status: 400 });
  }
}
