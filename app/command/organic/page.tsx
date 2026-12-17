import { createSupabaseClient } from "@/lib/supabase";
import CommandTopbar from "@/components/CommandTopbar";
import OrganicContentBoard, { OrganicContentItem } from "@/components/OrganicContentBoard";
import FacebookConnectionPanel from "@/components/organic/FacebookConnectionPanel";

export const revalidate = 0;

interface Props {
  searchParams: { fbConnected?: string; fbPending?: string; fbError?: string };
}

export default async function CommandOrganicPage({ searchParams }: Props) {
  const sb = createSupabaseClient();
  const [{ data: items }, { data: connection }, pendingResult] = await Promise.all([
    sb.from("organic_content_items").select("id, title, platform, status, notes, source, source_detail, created_at").order("created_at", { ascending: false }),
    sb.from("agency_facebook_connection").select("page_name").maybeSingle(),
    searchParams.fbPending
      ? sb.from("agency_facebook_pending_pages").select("pages").eq("id", searchParams.fbPending).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const pendingPages = (pendingResult.data?.pages || []) as { id: string; name: string }[];

  return (
    <div>
      <CommandTopbar title="ORGANIC CONTENT" subtitle="Idea → filming → editing → posted" />
      <div style={{ padding: "20px 28px 0" }}>
        <FacebookConnectionPanel
          connectedPageName={connection?.page_name || null}
          pendingId={searchParams.fbPending || null}
          pendingPages={pendingPages}
          justConnected={searchParams.fbConnected || null}
          connectError={searchParams.fbError || null}
        />
      </div>
      <OrganicContentBoard initialItems={(items || []) as OrganicContentItem[]} />
    </div>
  );
}
