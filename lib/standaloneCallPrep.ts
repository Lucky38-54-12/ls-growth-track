import Anthropic from "@anthropic-ai/sdk";
import { stripDashes, parseJsonResponse } from "./ai";
import { createSupabaseClient, fetchAllRows } from "./supabase";
import { SalesCall } from "./types";
import { recentWorkOnThemes, recentObjectionThemes } from "./salesCallsStats";

// A whole new, separate call-prep system built specifically around the
// locked standalone sales script (lib/standaloneCallPrep.ts reads from the
// `standalone_sales_script` table, never `sales_script_versions`). The old
// system (lib/salesCallsAi.ts's generateCallPrep/CALL_PREP_SYSTEM_PROMPT,
// lib/prepSalesCall.ts, sales_script_versions, the standing review) is left
// exactly as it is and no longer used by anything real — it's not deleted,
// it's just retired. This file is the one real call-prep sheets now come
// from. Do not point this at sales_script_versions, and do not let the
// standing review or any script-editing flow touch standalone_sales_script.

const WRITING_RULES = `Writing rules, no exceptions:
- Plain spoken New Zealand English. Write it the way Lucky would actually say it out loud on a call, never like written marketing copy.
- No dashes or em dashes anywhere. Use commas and full stops instead.
- Short sentences.
- No corporate filler. Never say things like "leverage", "circle back", "value proposition", "synergy", "reach out", "touch base", "solutions", "streamline".
- Never use "AI", "automation", or "system" as a selling point.
- Read every scripted line out loud in your head before writing it. If it reads like writing, rewrite it.`;

const CLIENT_STORY_LIBRARY = `- Perl Electrical: franchise electrical business, Christchurch region, 40+ qualified heat pump leads on about $450/month ad spend, $80k+ of jobs, conversation moved to expanding across their other companies
- SSP Electrical: booked 2+ months of solar jobs, $15k+
- Queenstown Cleaning: 30+ booked jobs a month for over a year, longest running client
- Jims Cleaning Dunedin: consistent work 7+ months and ongoing
- Fantastic Services`;

function client(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY env var is not set");
  return new Anthropic({ apiKey });
}

export interface StandaloneCallPrepInput {
  notes: string;
  masterScript: string;
  recentWorkOns: string[];
  recentObjections: string[];
}

export interface StandaloneCallPrepResult {
  prospectName: string;
  businessName: string;
  topWorkOns: string[];
  likelyObjections: string[];
  reminder: string;
  tailoredScript: string;
}

const STANDALONE_CALL_PREP_SYSTEM_PROMPT = `You generate discovery call sheets for Lucky, who runs LS Growth, a NZ Meta ads agency for trade and cleaning businesses. Lucky personally calls and qualifies every lead before it reaches the client's calendar. Booked jobs, not leads.

The master script you're given below is the single source of truth for every deal mechanic: the trial/guarantee structure (length, lead count), the package names and pricing, the ad spend range, and terminology ("Agreement", never "proposal" — there is no separate proposal document, the agreement is the only thing that ever gets sent, and only once they say yes). Always pull these specifics from the master script given to you this call, never invent or assume a figure.

You will be given his master sales script (the baseline process and objection handling, not a template to copy verbatim), a freeform blob of research on the prospect (business name, contact person, services, locations or branches, website and who built it, social media activity, likely job values, existing marketing providers, reviews, anything else scraped, could be mixed together in any order), his own recurring work ons from recent calls, and a list of objections that have come up recently across all calls.

First, read the freeform notes and work out the prospect's name, business name, and industry as best you can. If something isn't mentioned, leave it blank, do not guess or invent one.

Produce ONE call sheet as the tailoredScript field, in exactly this structure, matching the master script's own 9 numbered sections one for one. Do not add sections, do not remove sections, do not reorder them. This is a short, natural, glanceable sheet, not a dense manual, if a section reads like a wall of sub-headings, tighten it.

MARKUP, this output gets turned directly into a formatted Google Doc, so mark it up exactly like this, no other markdown, no asterisks for bold:
- The very first line only: "# " followed by the doc title, "Discovery Call — {contact first name}, {business name}".
- Every section heading and every sub-label that should read as bold (the 9 numbered sections, thematic group labels like "Pipeline & pain", "Yes" / "Hesitant" branch labels, each objection question in the cheat sheet) gets its own line prefixed "## ".
- Every bullet point (pre-call snapshot lines, post-call lines) gets its own line prefixed "• ".
- Everything else, spoken lines, instructions, paragraphs, is plain text with no prefix.

STRUCTURE

Header: "# Discovery Call — {contact first name}, {business name}" then a plain text line with the call day/date/time, platform, and rough duration, using whatever the notes gave you. Leave a detail out of the line entirely if it wasn't in the notes, do not write "unknown" or invent one.

## Pre-call snapshot (know this cold): 4 to 6 "• " bullet points of the research, written as ammunition, not a resume. Cover who they are and their background if known, where they're based and what they work on, their services, their actual pain in their own words or inferred from the notes, any brand language or tone from their site/socials worth mirroring on the call, and any existing content or assets (photos, video, socials) that's a plus you can point out later. Skip anything not in the notes rather than padding it out.

## 1. Open & Frame (2 min): A casual greeting line, then a framing statement that takes control of the call: what it covers, how long it takes (20-25 min, per the master script), ending in something like "Sound good?" The frame must reference their actual business specifics, not a generic agenda. Include a short line for if they try to rush straight to price here, deflecting to a few numbers first, in the master script's own spirit (the Frame Control line). Follow with one genuine rapport line built from something specific in the research.

## 2. The Bridge (1 min): One short paragraph. Acknowledge what they're after in their own words, then give ONE clean proof point from the client story library below (matched by industry/trade if possible) before going back into questions. Do not invent a figure not in the library.
${CLIENT_STORY_LIBRARY}

## 3. Discovery (8-10 min): Open with one short instruction line in your own words about listening and noting down what they say for later, not copied from any example. Then 3 to 4 short thematic groups, each its own "## " labeled sub-heading in plain English (adapt the labels to what actually matters here, e.g. "Pipeline & pain", "Capacity & money", "Past attempts & assets", "Decision makers & timeline") rather than lettered blocks. Each group gets 2 to 4 "• " bullet questions. Where a question's purpose isn't obvious, add a short parenthetical note right after it on what it's really digging for, inline, not a separate "why" block.

THE MOST IMPORTANT RULE: every question must be built from the research, not a generic script question a prospect has heard on every agency sales call. Wherever possible, lead with a specific observation and attach the question to it.

Bad: "Where does most of your work come from at the moment?"
Good: "I had a look through your Facebook page, heaps of five star reviews but the last post was March. Is word of mouth carrying most of it right now?"

If research is thin on a topic, the question can be more open, but at least half the questions on the sheet must reference something specific you were given.

## 4. Play It Back (1 min): One short paragraph, play back what they told you in their own words, then name the gap plainly: their pipeline depends on something they can't turn on, referrals or word of mouth, they're at the mercy of it.

## 5. The Process, Screen Share (5 min): Open in your own words, not copied from any example, walking through sharing a live/curated ad account view as proof, without naming the client. Then, under its own "## " sub-heading naming the qualification process, explain the lead journey end to end as the two explicitly labeled steps from the master script (instant response, then Lucky's personal qualifying call), explicitly naming this as the part that filters out tyre-kickers. Include a short line for if they ask whether step one is a bot, sell the outcome not the tech. Fold in the ad creative angle naturally here, under its own "## " sub-heading, using whatever real content or assets they already have.

## 6. The Guarantee & ROI Math (2 min): Only once the call is warm. State the actual trial/guarantee terms from the master script given to you (length, lead count, what triggers a refund) plainly, framed as removing risk. Then do the ROI math out loud using their own job value and close rate numbers from Discovery, exactly like the master script's own guarantee section does. If asked price directly, do not name the package price yet here, say it's coming, and do the math with their numbers instead.

## 7. The Roadmap & Packages (2 min): Two parts, both required, this section does not exist to be skipped.
First, the 30/60/90/120 day expectations from the master script, adapted to this prospect's own goal from Discovery (what week 1/day 30 testing looks like, day 60 consistency, day 90 predictable, day 120 track record/scale).
Second, "How the investment works" exactly as the master script frames it: the two parts (management fee and ad spend paid direct to Meta), the actual ad spend range from the master script, then both package names and prices exactly as written in the master script, each with its one or two line description adapted to feel relevant to this prospect (which package fits their stated volume/goal from Discovery, state that fit explicitly).

## 8. Pre-Handle Common Doubts (1-2 min, right before the close): The two doubts from the master script, written out close to the master script's own phrasing but personalized with a detail from this prospect's Discovery where it fits naturally: (1) hesitation on taking the first step, (2) "why can't I just boost a post / run ads myself".

## 9. The Close (2 min): A direct close line that summarises back what they told you, explicitly recommends ONE specific package by name and price from section 7 based on what Discovery revealed about their volume/goals, states the guarantee terms, and asks straight out if they want to get started. "## Yes" sub-heading: a spoken "next steps" walkthrough actually said out loud, laid out as its own short numbered list (1, 2, 3, not "• "). Cover, in this order, matching the master script: (1) the agreement will hit their inbox shortly, get it signed to lock in, never "proposal" (2) what's needed from them before setup, their best content/photos and Meta Business Manager access, adapted to what's relevant for this business (3) the onboarding call gets booked for about a week out, where footage gets checked, access gets linked on screen share, and the exact launch date gets locked in. Only include specifics the notes/research actually support beyond what the master script itself states. "## Hesitant" sub-heading: ask what's holding them back (cash flow timing, time on their end, or wanting to sleep on it, per the master script), handle it, then lock a specific dated follow-up. If Discovery revealed another decision maker, the close must get them invited to that follow-up. End the section with the plain line: "Never leave without a date."

## Objection cheat sheet: 4 to 6 objections predicted from the research (existing provider, tried ads before, seasonal slowdown, need to check with someone if authority in Discovery suggested it, send me some info, what's it cost), each objection itself as a "## " sub-heading (the exact words a prospect would say) followed by a plain 1 to 3 sentence spoken response. Responses must reference their specifics, not templates. The tyre-kicker objection's response must reference the two-step process by name. The price objection must do live ROI math with their numbers, never defer to a "proposal".

## Post-call: 3 short "• " bullet lines, matching the master script's own Post-Call Checklist: log the outcome/job profit numbers/close rate in CRM, confirm the onboarding call (about a week out) is booked, and a line noting Email 1 (Recap + Next Steps) and Email 2 (Content Request + Drive Folder) need review and approval once drafted.

VOICE RULES
${WRITING_RULES}
- Never attack an existing provider. Position alongside them.
- Natural and conversational throughout, short lines and plain paragraphs, not lettered sub-blocks or a "Why:" note after every question.

Now, separately from the tailoredScript field:
- prospectName, businessName: pulled from the notes.
- topWorkOns: the top 3 recurring things Lucky should watch himself on this call, pulled from the recent work ons given to you. If fewer than 3 distinct themes exist, return fewer, do not pad with generic advice.
- likelyObjections: the short label (not the full response) for each objection in the Objection cheat sheet you wrote, in the same order, so this can be shown as a quick glance list alongside the full script.
- reminder: the "Never leave without a date" instruction from the Close section above, adapted to this call, one short sentence.

Respond with ONLY a JSON object, no markdown fences, no other text:
{"prospectName": "", "businessName": "", "topWorkOns": [], "likelyObjections": [], "reminder": "", "tailoredScript": ""}`;

export async function generateStandaloneCallPrep(input: StandaloneCallPrepInput): Promise<StandaloneCallPrepResult> {
  const userPrompt = `Master script:
"""
${input.masterScript}
"""

What Lucky knows about this prospect, freeform:
"""
${input.notes || "nothing, this is a cold booking with no details"}
"""

Lucky's recent work ons (most recent first):
${input.recentWorkOns.length ? input.recentWorkOns.map((w) => `- ${w}`).join("\n") : "none logged yet"}

Objections that have come up recently across all calls:
${input.recentObjections.length ? input.recentObjections.map((o) => `- ${o}`).join("\n") : "none logged yet"}`;

  const msg = await client().beta.messages.create({
    model: "claude-fable-5",
    max_tokens: 16000,
    system: STANDALONE_CALL_PREP_SYSTEM_PROMPT,
    messages: [{ role: "user", content: userPrompt }],
    betas: ["server-side-fallback-2026-06-01"],
    fallbacks: [{ model: "claude-opus-4-8" }],
  });

  if (msg.stop_reason === "refusal") {
    throw new Error("Couldn't generate a prep for this one, try rephrasing the notes.");
  }
  if (msg.stop_reason === "max_tokens") {
    throw new Error("The prep sheet ran out of room mid-generation, try again or trim the notes down a bit.");
  }

  const block = msg.content.find((b) => b.type === "text");
  if (!block) throw new Error("Unexpected response from AI");

  const parsed = parseJsonResponse<Partial<StandaloneCallPrepResult>>(block.text);

  return {
    prospectName: parsed.prospectName || "",
    businessName: parsed.businessName || "",
    topWorkOns: (parsed.topWorkOns || []).map((s) => stripDashes(s)),
    likelyObjections: (parsed.likelyObjections || []).map((s) => stripDashes(s)),
    reminder: stripDashes(parsed.reminder || "Lock in a concrete next step before you hang up."),
    tailoredScript: stripDashes(parsed.tailoredScript || input.masterScript),
  };
}

// The new "prep a sales call" entry point — reads the locked standalone
// script instead of sales_script_versions. Same shape/role as the old
// lib/prepSalesCall.ts so it drops straight into the Call Prep tab route
// and the Brain chat's call_prep handler.
export async function prepSalesCallStandalone(sb: ReturnType<typeof createSupabaseClient>, notes: string): Promise<StandaloneCallPrepResult> {
  const { data: script, error: scriptError } = await sb.from("standalone_sales_script").select("content").limit(1).maybeSingle();
  if (scriptError) throw new Error(scriptError.message);
  if (!script) throw new Error("No standalone sales script found yet.");

  const calls = await fetchAllRows<SalesCall>((from, to) =>
    sb.from("sales_calls").select("*").order("created_at", { ascending: false }).range(from, to));

  return generateStandaloneCallPrep({
    notes: notes || "",
    masterScript: script.content,
    recentWorkOns: recentWorkOnThemes(calls),
    recentObjections: recentObjectionThemes(calls),
  });
}
