create or replace function public.reclassify_gmail_cred_settlement(
  p_gmail_message_id text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare changed integer;
begin
  if auth.uid() is null or p_gmail_message_id is null then return false; end if;

  update public.gmail_detected_transactions
     set transaction_type = 'credit_card_payment',
         description = 'CRED Club',
         review_status = 'needs_review',
         destination_card_last_four = null,
         destination_account_id = null
   where user_id = auth.uid()
     and gmail_message_id = p_gmail_message_id
     and transaction_type = 'expense'
     and payment_method = 'UPI'
     and description ilike '%CRED Club%';
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

revoke all on function public.reclassify_gmail_cred_settlement(text) from public;
grant execute on function public.reclassify_gmail_cred_settlement(text) to authenticated;
