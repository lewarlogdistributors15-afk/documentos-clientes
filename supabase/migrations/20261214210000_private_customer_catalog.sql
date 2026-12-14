ALTER TABLE public.portal_client_customers
  DROP CONSTRAINT portal_client_customers_catalog_policy_check,
  ADD CONSTRAINT portal_client_customers_catalog_policy_check
    CHECK (catalog_policy IN ('general','pending_private','private'));

CREATE TABLE public.lewar_b2b_customer_products (
  customer_id uuid NOT NULL REFERENCES public.portal_client_customers(id),
  sku text NOT NULL CHECK (length(sku) BETWEEN 1 AND 80 AND sku=upper(trim(sku))),
  brand text NOT NULL,
  category text NOT NULL,
  description text NOT NULL DEFAULT '',
  upc text NOT NULL DEFAULT '',
  unit_cents integer CHECK (unit_cents>0 AND unit_cents<=100000000),
  reference_map_cents integer CHECK (reference_map_cents>0),
  sort_order integer NOT NULL CHECK (sort_order>0),
  source_library_file_id text NOT NULL,
  source_edition text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id,sku)
);
ALTER TABLE public.lewar_b2b_customer_products ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lewar_b2b_customer_products FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.lewar_b2b_customer_products TO service_role;
COMMENT ON TABLE public.lewar_b2b_customer_products IS 'Customer-scoped catalog and prices. Read only through validated portal sessions.';

-- Keep the previous portal bootstrap scoped to this same approved catalog.
DO $migration$
DECLARE definition text; needle text; replacement text;
BEGIN
  definition:=pg_get_functiondef('public.portal_client_bootstrap(text,text)'::regprocedure);
  needle:=$needle$  if exists (select 1 from public.portal_client_customers where id=v_customer_id and catalog_policy='pending_private') then
    v_catalog := '[]'::jsonb; v_count := 0;
  end if;$needle$;
  replacement:=$replacement$  if exists (select 1 from public.portal_client_customers where id=v_customer_id and catalog_policy='pending_private') then
    v_catalog := '[]'::jsonb; v_count := 0;
  elsif exists (select 1 from public.portal_client_customers where id=v_customer_id and catalog_policy='private') then
    select coalesce(jsonb_agg(jsonb_build_object(
      'modelo',sku,'marca',brand,'categoria',category,'descripcion',description,
      'nota',case when unit_cents is null then 'Precio por confirmar' else '' end,
      'precio',unit_cents::numeric/100,'precio_volumen',null,'regla','Precio exclusivo del cliente',
      'agotado',unit_cents is null,'mantener_activo',true,'maximo_por_pedido',99
    ) order by sort_order,sku),'[]'::jsonb) into v_catalog
    from public.lewar_b2b_customer_products where customer_id=v_customer_id and active;
    v_count:=jsonb_array_length(v_catalog);
  end if;$replacement$;
  IF strpos(definition,replacement)=0 THEN
    IF strpos(definition,needle)=0 THEN RAISE EXCEPTION 'Unexpected client bootstrap version'; END IF;
    EXECUTE replace(definition,needle,replacement);
  END IF;
END
$migration$;
