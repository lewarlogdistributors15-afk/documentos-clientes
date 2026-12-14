# Draft only: order IVU release gates

Do not deploy until the ERP/PDF reconciliation test passes in staging. This patch contains no private customer data or fiscal assignment. The order endpoint uses the private profile below and checks a date in the Puerto Rico timezone. An unmatched profile displays 11.5% expressly as provisional, not as a verified rate or an invoice. Only Karla's existing authorized staff account can choose 10.5% or 11.5% for a newly created order, with a reason; it is recorded on the order, not in the customer profile. Order edits preserve the saved rate.

## Proposed schema (not applied)

~~~sql
begin;
create table public.lewar_order_tax_profiles (
  customer_id uuid primary key references public.portal_client_customers(id) on delete cascade,
  rate numeric(4,1) not null check (rate in (10.5, 11.5)),
  verified boolean not null default false,
  valid_through date not null,
  verified_at timestamptz,
  source_ref text,
  check (not verified or (verified_at is not null and nullif(btrim(source_ref),'') is not null))
);
alter table public.lewar_order_tax_profiles enable row level security;
revoke all on public.lewar_order_tax_profiles from public, anon, authenticated;
grant select on public.lewar_order_tax_profiles to service_role;
commit;
~~~

1. Apply and verify in staging only first. Import approved fiscal profiles privately, by unique BP, with validated dates. Do not infer a rate or exemption from a past invoice, expired documentation, ambiguous BP, or blank value. Confirm separate item/address applicability rules before including those accounts.
2. Deploy same-branch Edge and frontend to staging together. Bump the shared script cache marker in shared HTML/loader and the custom-domain shell once UI changes have landed.
3. Use synthetic customer and staff fixtures. Check verified 10.5%, provisional unmatched/expired, Karla override both directions with reason, seller/customer rejected for override, cart quote vs charged/stored total, PDF/email text vs pipeline, 15-minute edits preserve historical rate, and quote mismatch does not create an order. No production test orders or mail.
4. The version of `portal-order-aging-sync` in this repository validates arithmetic, not a fixed rate, and preserves source totals in the edit path. That is not proof that the live downstream ERP invoice conversion consumes the correct tax code. Inspect and test actual ERP intake/conversion using 10.5% and 11.5% before production; verify the live receiver version as well.

Draft validation: staff-orders.js syntax; nine synthetic fiscal resolution, role-guard, legacy, and edit-preservation assertions. No production writes, deploy, or emails.
