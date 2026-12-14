-- Enable customer-order creation only for the existing, active master account.
-- The Edge Function also rechecks this owner membership and flag on each request.
update public.portal_staff_users as staff
set can_create_orders = true, updated_at = now()
where staff.id = '1fafd525-2865-4fc2-84b8-3bd166ed35e8'::uuid
  and staff.username = 'etorres'
  and staff.role = 'admin'
  and staff.active = true
  and staff.can_create_orders is distinct from true
  and exists (
    select 1 from public.lewar_b2b_owner as owner
    where owner.staff_id = staff.id
  );

