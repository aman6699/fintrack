create or replace function public.reset_gmail_scan()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare reset_count integer;
begin
  if auth.uid() is null then return false; end if;

  insert into public.gmail_scan_state(user_id)
  values (auth.uid())
  on conflict (user_id) do nothing;

  update public.gmail_scan_state
     set message_ids = '{}',
         rejected_message_ids = '{}',
         cursor = 0,
         added_count = 0,
         scan_status = 'idle',
         lease_until = null,
         message_ids_retrieved = 0,
         details_downloaded = 0,
         extraction_rejections = '{}'::jsonb,
         duplicate_messages_skipped = 0,
         suggestions_inserted = 0,
         database_insert_failures = 0,
         diagnostics_version = 0,
         rejected_tracking_version = 0,
         updated_at = now()
   where user_id = auth.uid()
     and (lease_until is null or lease_until < now());

  get diagnostics reset_count = row_count;
  return reset_count = 1;
end;
$$;

revoke all on function public.reset_gmail_scan() from public;
grant execute on function public.reset_gmail_scan() to authenticated;
