-- Organic Content tracker for the new /command dashboard.
create table if not exists organic_content_items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  platform text,
  status text not null default 'idea', -- idea | filming | editing | posted
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists organic_content_items_status_idx on organic_content_items (status);
