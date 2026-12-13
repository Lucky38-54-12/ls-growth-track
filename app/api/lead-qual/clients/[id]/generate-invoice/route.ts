import { createSupabaseClient } from "@/lib/supabase";
import { generateInvoiceNow } from "@/lib/invoiceAutomation";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Behind the dashboard session cookie (not a public/bearer route) — lets
// Lucky generate a client's invoice ahead of its due date from
// /command/payments instead of waiting for the daily automation.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = createSupabaseClient();
  try {
    const result = await generateInvoiceNow(sb, id);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
