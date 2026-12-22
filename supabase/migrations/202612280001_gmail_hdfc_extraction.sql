alter table public.gmail_detected_transactions
  add column if not exists payment_method text check (payment_method is null or char_length(payment_method) <= 40),
  add column if not exists transaction_reference text check (transaction_reference is null or char_length(transaction_reference) <= 100);

alter table public.gmail_scan_state
  add column if not exists rejected_message_ids text[] not null default '{}',
  add column if not exists rejected_tracking_version integer not null default 0 check (rejected_tracking_version >= 0);

comment on column public.gmail_scan_state.rejected_message_ids is 'Gmail IDs whose details downloaded successfully but did not pass extraction; retained for explicit parser reprocessing.';
