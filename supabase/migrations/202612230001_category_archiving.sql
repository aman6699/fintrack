-- Reuse the existing categories table and keep archived rows for transaction history.
alter table public.categories add column is_active boolean not null default true;
alter table public.categories drop constraint categories_user_id_kind_name_key;
create unique index categories_active_user_kind_name_unique
  on public.categories (user_id, kind, name) where is_active;
create index categories_user_active_idx on public.categories(user_id, is_active, kind);
