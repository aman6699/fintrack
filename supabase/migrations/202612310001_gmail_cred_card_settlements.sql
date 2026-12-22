alter table public.financial_accounts
  add column if not exists last_four text
    check (last_four is null or last_four ~ '^[0-9]{4}$');

alter table public.gmail_detected_transactions
  drop constraint if exists gmail_detected_transactions_transaction_type_check,
  add constraint gmail_detected_transactions_transaction_type_check
    check (transaction_type in ('income','expense','transfer','refund','credit_card_payment')),
  add column if not exists destination_card_last_four text
    check (destination_card_last_four is null or destination_card_last_four ~ '^[0-9]{4}$'),
  add column if not exists destination_account_id uuid,
  drop constraint if exists gmail_detected_transactions_review_status_check,
  add constraint gmail_detected_transactions_review_status_check
    check (review_status in ('needs_review','reversal_initiated_unconfirmed','destination_selected_review_only'));

alter table public.gmail_detected_transactions
  add constraint gmail_detected_destination_owner_fk
    foreign key (user_id, destination_account_id)
    references public.financial_accounts(user_id, id);

create or replace function public.confirm_gmail_card_settlement(
  p_suggestion_id uuid,
  p_destination_account_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare changed integer;
begin
  if auth.uid() is null then return false; end if;
  if not exists (
    select 1 from public.financial_accounts a
     where a.user_id = auth.uid()
       and a.id = p_destination_account_id
       and a.account_type = 'credit_card'
       and a.is_active = true
  ) then return false; end if;

  update public.gmail_detected_transactions
     set destination_account_id = p_destination_account_id,
         review_status = 'destination_selected_review_only'
   where user_id = auth.uid()
     and id = p_suggestion_id
     and transaction_type = 'credit_card_payment';
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.confirm_gmail_card_settlement(uuid, uuid) from public;
grant execute on function public.confirm_gmail_card_settlement(uuid, uuid) to authenticated;
