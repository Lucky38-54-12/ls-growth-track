import { NextRequest, NextResponse } from "next/server";
import { createSupabaseClient } from "@/lib/supabase";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json();
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.status === "string") update.status = body.status;
  if (typeof body.title === "string") update.title = body.title;
  if (typeof body.platform === "string" || body.platform === null) update.platform = body.platform;
  if (typeof body.notes === "string" || body.notes === null) update.notes = body.notes;

  const sb = createSupabaseClient();
  const { error } = await sb.from("organic_content_items").update(update).eq("id", params.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const sb = createSupabaseClient();
  const { error } = await sb.from("organic_content_items").delete().eq("id", params.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
