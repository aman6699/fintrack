-- Transaction amounts are positive integer paise. Transfers are represented as
-- one row with a source and destination, never as income/expense rows.
alter table public.financial_accounts add constraint financial_accounts_user_id_id_unique unique (user_id, id);
alter table public.categories add constraint categories_user_id_id_unique unique (user_id, id);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  transaction_type text not null check (transaction_type in ('income','expense','transfer')),
  account_id uuid not null,
  destination_account_id uuid,
  category_id uuid,
  amount_paise bigint not null check (amount_paise > 0),
  transaction_date date not null,
  description text check (description is null or char_length(description) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transactions_account_owner_fk foreign key (user_id, account_id) references public.financial_accounts(user_id, id),
  constraint transactions_destination_owner_fk foreign key (user_id, destination_account_id) references public.financial_accounts(user_id, id),
  constraint transactions_category_owner_fk foreign key (user_id, category_id) references public.categories(user_id, id),
  constraint transactions_shape_check check (
    (transaction_type in ('income','expense') and destination_account_id is null and category_id is not null)
    or (transaction_type = 'transfer' and destination_account_id is not null and destination_account_id <> account_id and category_id is null)
  )
);
create index transactions_user_date_idx on public.transactions(user_id, transaction_date desc);
create index transactions_user_account_idx on public.transactions(user_id, account_id);
create index transactions_user_category_idx on public.transactions(user_id, category_id);
alter table public.transactions enable row level security;
create policy "Users manage own transactions" on public.transactions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create trigger transactions_updated_at before update on public.transactions for each row execute function public.set_updated_at();
