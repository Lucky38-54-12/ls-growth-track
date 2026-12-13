import { NextRequest, NextResponse } from "next/server";
import { createSupabaseClientAsync } from "@/lib/supabase";
import { generateInvoicesIfDue } from "@/lib/invoiceAutomation";

export async function GET(req: NextRequest) {
  const secret = req.headers.get("authorization")?.replace("Bearer ", "");
  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const sb = await createSupabaseClientAsync();
  const result = await generateInvoicesIfDue(sb);
  return NextResponse.json(result);
}
