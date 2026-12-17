import { NextResponse } from "next/server";
import { generateWeeklyContentIdeas } from "@/lib/organicContentIdeas";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Manual re-run of the weekly content-idea generator without waiting for
// Wednesday's cron. Sits behind the dashboard session cookie (see
// middleware.ts), same pattern as admin/run-morning-brief.
export async function GET() {
  const result = await generateWeeklyContentIdeas(true);
  return NextResponse.json(result);
}
