import { createSupabaseClient } from "@/lib/supabase";
import CommandTopbar from "@/components/CommandTopbar";
import OrganicContentBoard, { OrganicContentItem } from "@/components/OrganicContentBoard";

export const revalidate = 0;

export default async function CommandOrganicPage() {
  const sb = createSupabaseClient();
  const { data: items } = await sb
    .from("organic_content_items")
    .select("id, title, platform, status, notes, created_at")
    .order("created_at", { ascending: false });

  return (
    <div>
      <CommandTopbar title="ORGANIC CONTENT" subtitle="Idea → filming → editing → posted" />
      <div style={{ height: 20 }} />
      <OrganicContentBoard initialItems={(items || []) as OrganicContentItem[]} />
    </div>
  );
}
