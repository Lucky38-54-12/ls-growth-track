import { NextResponse } from "next/server";
import { buildAgencyFacebookAuthUrl } from "@/lib/agencyFacebookOAuth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.redirect(buildAgencyFacebookAuthUrl());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not start Facebook connect" }, { status: 400 });
  }
}
