alter table public.gmail_detected_transactions
  add column if not exists review_status text not null default 'needs_review'
    check (review_status in ('needs_review', 'reversal_initiated_unconfirmed'));

comment on column public.gmail_detected_transactions.review_status is
  'Review-only extraction status. reversal_initiated_unconfirmed means email says a reversal was initiated, not that settlement completed.';
