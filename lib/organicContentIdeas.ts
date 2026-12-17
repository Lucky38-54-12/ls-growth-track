import Anthropic from "@anthropic-ai/sdk";
import { createSupabaseClient } from "@/lib/supabase";
import { notifySlack } from "@/lib/slackNotify";
import { parseJsonResponse } from "@/lib/ai";

// Weekly organic-content idea generator: looks at (a) recent comments on
// LS Growth's own Facebook/Instagram posts and (b) recent videos from
// marketing creators Lucky follows for inspiration (just Ben Heath for
// now — add more channel IDs here as he names them), and asks Claude to
// turn those into a handful of concrete content ideas dropped straight into
// the Idea column of /command/organic. Best-effort throughout: a missing
// Facebook connection or a dead RSS feed should never stop the other source
// from still producing ideas.

const CREATOR_CHANNELS: { name: string; youtubeChannelId: string }[] = [
  { name: "Ben Heath", youtubeChannelId: "UC5Dv8i_vH5M9rB3HOZDCkng" },
];

interface SourceItem {
  id: string;
  text: string;
}

async function getFacebookComments(): Promise<SourceItem[]> {
  const sb = createSupabaseClient();
  const { data: connection } = await sb.from("agency_facebook_connection").select("*").maybeSingle();
  if (!connection) return [];

  const url = `https://graph.facebook.com/v20.0/${connection.page_id}/posts?fields=message,comments.limit(20){id,message,from}&limit=5&access_token=${encodeURIComponent(connection.access_token)}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json();

  const comments: SourceItem[] = [];
  for (const post of data?.data || []) {
    for (const c of post?.comments?.data || []) {
      // Skip comments made by the Page itself (Lucky replying to people).
      if (c.from?.id === connection.page_id) continue;
      if (!c.message?.trim()) continue;
      comments.push({ id: c.id, text: c.message.trim() });
    }
  }
  return comments;
}

async function getCreatorVideos(): Promise<(SourceItem & { creator: string })[]> {
  const items: (SourceItem & { creator: string })[] = [];
  for (const creator of CREATOR_CHANNELS) {
    try {
      const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${creator.youtubeChannelId}`);
      if (!res.ok) continue;
      const xml = await res.text();
      const entries = xml.split("<entry>").slice(1);
      for (const entry of entries.slice(0, 5)) {
        const videoId = entry.match(/<yt:videoId>(.*?)<\/yt:videoId>/)?.[1];
        const title = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1];
        if (!videoId || !title) continue;
        items.push({ id: `yt:${videoId}`, text: title.trim(), creator: creator.name });
      }
    } catch {
      // A dead feed for one creator shouldn't block the others.
    }
  }
  return items;
}

async function getSeenIds(sourceKey: string): Promise<Set<string>> {
  const sb = createSupabaseClient();
  const { data } = await sb.from("content_idea_source_tracker").select("seen_ids").eq("source_key", sourceKey).maybeSingle();
  return new Set(data?.seen_ids || []);
}

async function markSeen(sourceKey: string, newIds: string[], previouslySeen: Set<string>): Promise<void> {
  if (newIds.length === 0) return;
  const sb = createSupabaseClient();
  // Keep the list from growing forever — only the most recent 200 ids are
  // needed to dedupe against what each feed/API actually returns per run.
  const combined = [...previouslySeen, ...newIds].slice(-200);
  await sb.from("content_idea_source_tracker").upsert({ source_key: sourceKey, seen_ids: combined, updated_at: new Date().toISOString() });
}

interface GeneratedIdea {
  title: string;
  platform: string;
  sourceNote: string;
  source: "comment" | "creator";
}

async function askClaudeForIdeas(comments: SourceItem[], videos: (SourceItem & { creator: string })[]): Promise<GeneratedIdea[]> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY env var is not set");

  const commentLines = comments.map((c) => `- "${c.text}"`).join("\n") || "(none this week)";
  const videoLines = videos.map((v) => `- ${v.creator}: "${v.text}"`).join("\n") || "(none this week)";

  const system = `You are a content strategist for LS Growth, a NZ marketing agency that runs Meta ads, builds websites, and produces organic content for trade businesses (cleaners, builders, roofers, electricians, etc). Lucky runs the agency and posts organic content himself.

Turn the raw material below into 3-5 concrete, filmable organic content ideas for LS Growth's own channels (not for a client) — things Lucky could actually film this week. Adapt themes from the creator videos to LS Growth's own trade-business audience rather than copying them directly. If a comment raises a real question or theme, that can directly inspire an idea too.

Respond with ONLY a JSON object, no markdown fences, no other text:
{"ideas": [{"title": "...", "platform": "Instagram Reel" | "TikTok" | "YouTube Short" | "Facebook", "sourceNote": "one short sentence on what inspired this", "source": "comment" | "creator"}]}`;

  const userPrompt = `Recent comments on LS Growth's own Facebook/Instagram posts:\n${commentLines}\n\nRecent videos from marketing creators Lucky follows for inspiration:\n${videoLines}`;

  const client = new Anthropic({ apiKey });
  const msg = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 800,
    system,
    messages: [{ role: "user", content: userPrompt }],
  });
  const block = msg.content[0];
  if (block.type !== "text") throw new Error("Unexpected response from AI");

  const parsed = parseJsonResponse<{ ideas: GeneratedIdea[] }>(block.text);
  return parsed.ideas || [];
}

// Wednesday (UTC) — same once-a-week gate pattern as sendWeeklyCheckinIfDue
// (lib/weeklyCheckin.ts) and sendWeeklyDigestIfDue, just on a different day
// so all three weekly jobs inside daily-maintenance don't land on top of
// each other.
const CONTENT_IDEAS_WEEKDAY = 3;

export async function generateWeeklyContentIdeas(force = false): Promise<{ created: number; note: string }> {
  if (!force && new Date().getUTCDay() !== CONTENT_IDEAS_WEEKDAY) {
    return { created: 0, note: "Not due yet — runs weekly on Wednesdays (UTC)." };
  }

  const [comments, videos] = await Promise.all([
    getFacebookComments().catch(() => []),
    getCreatorVideos().catch(() => []),
  ]);

  const [seenComments, seenVideos] = await Promise.all([
    getSeenIds("facebook_comments"),
    getSeenIds("creator_videos"),
  ]);

  const newComments = comments.filter((c) => !seenComments.has(c.id)).slice(0, 15);
  const newVideos = videos.filter((v) => !seenVideos.has(v.id)).slice(0, 10);

  if (newComments.length === 0 && newVideos.length === 0) {
    return { created: 0, note: "Nothing new since last week — no ideas generated." };
  }

  const ideas = await askClaudeForIdeas(newComments, newVideos);
  if (ideas.length === 0) {
    return { created: 0, note: "AI returned no ideas this run." };
  }

  const sb = createSupabaseClient();
  const rows = ideas.map((idea) => ({
    title: idea.title,
    platform: idea.platform || null,
    status: "idea",
    source: idea.source === "comment" ? "comment" : "creator",
    source_detail: idea.sourceNote || null,
  }));
  const { error } = await sb.from("organic_content_items").insert(rows);
  if (error) throw error;

  await Promise.all([
    markSeen("facebook_comments", newComments.map((c) => c.id), seenComments),
    markSeen("creator_videos", newVideos.map((v) => v.id), seenVideos),
  ]);

  await notifySlack(
    `💡 ${ideas.length} new organic content idea${ideas.length !== 1 ? "s" : ""} dropped into the Idea column:\n` +
    ideas.map((i) => `• ${i.title} (${i.platform})`).join("\n") +
    `\nCheck /command/organic`
  );

  return { created: ideas.length, note: "ok" };
}
