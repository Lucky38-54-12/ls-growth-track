import { createSupabaseClient } from "@/lib/supabase";
import { generateInvoiceNow } from "@/lib/invoiceAutomation";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Bearer-gated (CRON_SECRET), same pattern as the other /api/admin/* routes
// in PUBLIC_PATHS — lets an invoice be generated for a specific client
// outside the dashboard session, e.g. when asked to do it directly rather
// than via the /command/payments button.
export async function GET(req: NextRequest) {
  const secret = req.headers.get("authorization")?.replace("Bearer ", "");
  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const clientId = req.nextUrl.searchParams.get("clientId");
  if (!clientId) return NextResponse.json({ error: "clientId required" }, { status: 400 });

  const sb = createSupabaseClient();
  try {
    const result = await generateInvoiceNow(sb, clientId);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
