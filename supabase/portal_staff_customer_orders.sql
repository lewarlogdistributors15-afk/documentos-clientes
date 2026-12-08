-- Enable the two existing accounts authorized to prepare customer orders.
-- Existing roles, PINs, sessions, customer access and financial access stay intact.
update public.portal_staff_users
set can_create_orders=true,updated_at=now()
where active=true
  and ((username='ksola' and role='admin') or (username='ldonate' and role='seller'))
  and can_create_orders is distinct from true;
