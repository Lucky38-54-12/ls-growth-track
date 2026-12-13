import { NextRequest, NextResponse } from "next/server";
import { createSupabaseClientAsync } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const secret = req.headers.get("authorization")?.replace("Bearer ", "");
  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const sb = await createSupabaseClientAsync();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());
  const { data, error } = await sb
    .from("lq_clients")
    .select("id, name, contact_name, email, monthly_fee, next_payment_due_date, last_invoice_drafted_due_date, status")
    .not("next_payment_due_date", "is", null)
    .not("monthly_fee", "is", null)
    .lte("next_payment_due_date", today);
  return NextResponse.json({ today, data, error });
}
