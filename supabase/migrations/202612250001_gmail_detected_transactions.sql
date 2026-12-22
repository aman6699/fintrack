create table public.gmail_detected_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  gmail_message_id text not null,
  transaction_type text not null check (transaction_type in ('income','expense','transfer','refund')),
  amount_paise bigint not null check (amount_paise > 0),
  currency_code text not null check (currency_code = 'INR'),
  transaction_date date not null,
  description text not null check (char_length(description) <= 240),
  payment_source text,
  sender text,
  created_at timestamptz not null default now(),
  unique(user_id, gmail_message_id)
);
create index gmail_detected_user_date_idx on public.gmail_detected_transactions(user_id, transaction_date desc);
alter table public.gmail_detected_transactions enable row level security;
create policy "Users read own detected Gmail transactions" on public.gmail_detected_transactions for select using (auth.uid() = user_id);
create policy "Users insert own detected Gmail transactions" on public.gmail_detected_transactions for insert with check (auth.uid() = user_id);
create policy "Users delete own detected Gmail transactions" on public.gmail_detected_transactions for delete using (auth.uid() = user_id);
