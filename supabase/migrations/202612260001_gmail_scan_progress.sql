create table public.gmail_scan_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  message_ids text[] not null default '{}',
  cursor integer not null default 0 check (cursor >= 0),
  added_count integer not null default 0 check (added_count >= 0),
  scan_status text not null default 'idle' check (scan_status in ('idle','running','rate_limited','complete')),
  lease_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.gmail_scan_state enable row level security;
grant select, update on public.gmail_scan_state to authenticated;
create policy "Users read own Gmail scan state" on public.gmail_scan_state for select using (auth.uid() = user_id);
create policy "Users update own Gmail scan state" on public.gmail_scan_state for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function public.claim_gmail_scan()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare claimed integer;
begin
  if auth.uid() is null then return false; end if;
  insert into public.gmail_scan_state(user_id) values (auth.uid()) on conflict (user_id) do nothing;
  update public.gmail_scan_state
     set lease_until = now() + interval '5 minutes', scan_status = 'running', updated_at = now()
   where user_id = auth.uid() and (lease_until is null or lease_until < now());
  get diagnostics claimed = row_count;
  return claimed = 1;
end;
$$;
revoke all on function public.claim_gmail_scan() from public;
grant execute on function public.claim_gmail_scan() to authenticated;
