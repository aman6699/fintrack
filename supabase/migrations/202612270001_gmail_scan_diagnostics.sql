alter table public.gmail_scan_state
  add column if not exists message_ids_retrieved integer not null default 0 check (message_ids_retrieved >= 0),
  add column if not exists details_downloaded integer not null default 0 check (details_downloaded >= 0),
  add column if not exists extraction_rejections jsonb not null default '{}'::jsonb,
  add column if not exists duplicate_messages_skipped integer not null default 0 check (duplicate_messages_skipped >= 0),
  add column if not exists suggestions_inserted integer not null default 0 check (suggestions_inserted >= 0),
  add column if not exists database_insert_failures integer not null default 0 check (database_insert_failures >= 0),
  add column if not exists diagnostics_version integer not null default 0 check (diagnostics_version >= 0);

comment on column public.gmail_scan_state.message_ids is 'Queue of message IDs still awaiting processing. Completed scan IDs are not re-fetched unless a fresh scan is explicitly requested.';
comment on column public.gmail_scan_state.extraction_rejections is 'Count by safe extraction-rule name; contains no email content.';

-- Claim the lease without changing scan_status. The handler must be able to
-- distinguish a previously completed scan from a resumable scan after claiming.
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
     set lease_until = now() + interval '5 minutes', updated_at = now()
   where user_id = auth.uid() and (lease_until is null or lease_until < now());
  get diagnostics claimed = row_count;
  return claimed = 1;
end;
$$;
revoke all on function public.claim_gmail_scan() from public;
grant execute on function public.claim_gmail_scan() to authenticated;
