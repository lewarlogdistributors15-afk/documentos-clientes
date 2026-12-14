-- Finance mirror metadata for optimistic concurrency and safe retries of portal changes.
-- Apply to the existing Control de cobros database; existing orders start at revision zero.
alter table public.portal_order_pipeline
 add column if not exists source_revision integer not null default 0 check (source_revision >= 0),
 add column if not exists source_change_key uuid,
 add column if not exists source_totals jsonb;

notify pgrst, 'reload schema';
