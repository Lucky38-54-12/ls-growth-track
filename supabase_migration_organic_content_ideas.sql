-- Run this in the Supabase SQL editor: https://supabase.com/dashboard/project/_/sql
-- Weekly content-idea generator: tags where each organic_content_items idea
-- came from, stores the agency's own Facebook Page connection (separate from
-- any client page in lib/leadQual), and tracks which comments/videos have
-- already been turned into an idea so the same one doesn't get suggested twice.

alter table organic_content_items
  add column if not exists source text not null default 'manual' check (source in ('manual', 'comment', 'creator')),
  add column if not exists source_detail text;

create table if not exists agency_facebook_connection (
  id uuid primary key default gen_random_uuid(),
  page_id text not null,
  page_name text not null,
  access_token text not null,
  connected_at timestamptz default now()
);

-- Holds the page list from the OAuth callback when the account manages more
-- than one Page, until Lucky picks which one is the real LS Growth page.
create table if not exists agency_facebook_pending_pages (
  id uuid primary key default gen_random_uuid(),
  pages jsonb not null,
  created_at timestamptz default now()
);

create table if not exists content_idea_source_tracker (
  source_key text primary key,
  seen_ids text[] not null default '{}',
  updated_at timestamptz default now()
);
