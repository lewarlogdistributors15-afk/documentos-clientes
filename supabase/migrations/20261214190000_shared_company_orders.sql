-- General company PINs retain device-bound session tokens and ordinary client limits.
ALTER TABLE public.portal_client_customers
  ADD COLUMN IF NOT EXISTS shared_company_access boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS requires_order_details boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS catalog_policy text NOT NULL DEFAULT 'general' CHECK (catalog_policy IN ('general','pending_private'));

-- Patch the installed functions without copying existing credentials or unrelated business rules.
DO $migration$
DECLARE change record; definition text;
BEGIN
  FOR change IN SELECT * FROM (VALUES
    ('public.portal_client_login_v2(text,text,jsonb)', $needle$if v_customer.bound_device_hash is null then$needle$, $replacement$if v_customer.shared_company_access then
        null; -- A general company PIN permits separate device-bound sessions for its branches.
      elsif v_customer.bound_device_hash is null then$replacement$),
    ('public.portal_client_login_v2(text,text,jsonb)', $needle$(v_customer.max_devices=1 or device_hash=v_device_hash or expires_at<=now())$needle$, $replacement$((not v_customer.shared_company_access and v_customer.max_devices=1) or device_hash=v_device_hash or expires_at<=now())$replacement$),
    ('private.portal_session_customer(text,text)', $needle$c.bound_device_hash = private.portal_hash(p_device_id)$needle$, $replacement$c.shared_company_access
          or c.bound_device_hash = private.portal_hash(p_device_id)$replacement$),
    ('public.portal_client_bootstrap(text,text)', $needle$  select data || jsonb_build_object($needle$, $replacement$  if exists (select 1 from public.portal_client_customers where id=v_customer_id and catalog_policy='pending_private') then
    v_catalog := '[]'::jsonb; v_count := 0;
  end if;

  select data || jsonb_build_object($replacement$),
    ('private.portal_store_order(uuid,text,text,text,text,text,text,jsonb)', $needle$  v_priced := private.portal_price_items(p_items);$needle$, $replacement$  if exists (select 1 from public.portal_client_customers where id=p_customer_id and requires_order_details) then
    return jsonb_build_object('ok',false,'code','GENERAL_PORTAL_REQUIRED','error','Crea esta orden en www.lewardistributors.com para completar el pueblo de entrega y el nombre del solicitante.');
  end if;
  v_priced := private.portal_price_items(p_items);$replacement$)
  ) AS patches(signature,needle,replacement)
  LOOP
    SELECT pg_get_functiondef(to_regprocedure(change.signature)) INTO definition;
    IF definition IS NULL THEN RAISE EXCEPTION 'Missing portal function: %',change.signature; END IF;
    IF strpos(definition,change.replacement)>0 THEN CONTINUE; END IF;
    IF strpos(definition,change.needle)=0 OR
       (length(definition)-length(replace(definition,change.needle,'')))/length(change.needle)<>1 THEN
      RAISE EXCEPTION 'Unexpected portal function version: %',change.signature;
    END IF;
    EXECUTE replace(definition,change.needle,change.replacement);
  END LOOP;
END
$migration$;
