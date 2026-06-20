-- Event Check-In schema for Supabase (PostgreSQL)
-- Run this in Supabase Dashboard → SQL Editor

create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null default 'My Event',
  created_at timestamptz not null default now()
);

create table if not exists attendees (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  name text not null,
  email text not null,
  ticket text not null,
  checked_in_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, ticket)
);

create index if not exists attendees_event_id_idx on attendees (event_id);
create index if not exists attendees_ticket_idx on attendees (ticket);

insert into events (slug, name)
values ('default', 'My Event')
on conflict (slug) do nothing;

alter table events enable row level security;
alter table attendees enable row level security;

create policy "events_select" on events
  for select to anon, authenticated using (true);

create policy "events_update" on events
  for update to anon, authenticated using (true);

create policy "attendees_select" on attendees
  for select to anon, authenticated using (true);

create policy "attendees_insert" on attendees
  for insert to anon, authenticated with check (true);

create policy "attendees_update" on attendees
  for update to anon, authenticated using (true);

create policy "attendees_delete" on attendees
  for delete to anon, authenticated using (true);

-- Enable live sync across multiple check-in devices
alter publication supabase_realtime add table attendees;
