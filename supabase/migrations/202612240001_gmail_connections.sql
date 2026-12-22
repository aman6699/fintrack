create table public.gmail_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  encrypted_tokens text not null,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.gmail_connections enable row level security;
create policy "Users read own Gmail connection" on public.gmail_connections for select using (auth.uid() = user_id);
create policy "Users insert own Gmail connection" on public.gmail_connections for insert with check (auth.uid() = user_id);
create policy "Users update own Gmail connection" on public.gmail_connections for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users delete own Gmail connection" on public.gmail_connections for delete using (auth.uid() = user_id);
