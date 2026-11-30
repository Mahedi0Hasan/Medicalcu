-- Separate invoice number series: 'A' = account (#0001), 'D' = saved on a device while
-- signed out (D-0001). Moving device bills into an account keeps their printed numbers
-- without colliding with the account's own numbers.
alter table public.bills
  add column if not exists invoice_series text not null default 'A' check (invoice_series in ('A', 'D'));
drop index if exists public.bills_user_invoice;
create index if not exists bills_user_series_invoice on public.bills (user_id, invoice_series, invoice_no);

drop function if exists public.create_bill(uuid, text, numeric, timestamptz, jsonb, integer);

create or replace function public.create_bill(
  p_bill_id          uuid,
  p_customer_name    text,
  p_discount_percent numeric,
  p_created_at       timestamptz,
  p_items            jsonb,
  p_invoice_no       integer default null,
  p_invoice_series   text default 'A'
) returns public.bills
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_sub  numeric(14,2) := 0;
  v_pct  numeric(5,2);
  v_disc numeric(14,2);
  v_bill public.bills;
  v_item jsonb;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select * into v_bill from public.bills where id = p_bill_id;
  if found then
    return v_bill;
  end if;

  if p_discount_percent is null or p_discount_percent < 0 or p_discount_percent > 100 then
    raise exception 'discount_percent must be between 0 and 100' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 500 then
    raise exception 'a bill needs 1–500 items' using errcode = '22023';
  end if;
  if p_invoice_no is not null and p_invoice_no <= 0 then
    raise exception 'invoice_no must be positive' using errcode = '22023';
  end if;
  if coalesce(p_invoice_series, 'A') not in ('A', 'D') then
    raise exception 'invoice_series must be A or D' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if coalesce((v_item->>'quantity')::numeric, 0) <= 0
       or coalesce((v_item->>'unit_price_snapshot')::numeric, -1) < 0 then
      raise exception 'invalid item price or quantity' using errcode = '22023';
    end if;
    v_sub := v_sub + round(round((v_item->>'unit_price_snapshot')::numeric, 2)
                           * round((v_item->>'quantity')::numeric, 3), 2);
  end loop;

  v_pct  := round(p_discount_percent, 2);
  v_disc := round(v_sub * v_pct / 100, 2);

  insert into public.bills (id, user_id, customer_name, subtotal, discount_percent, discount_amount, final_amount, created_at, invoice_no, invoice_series)
  values (p_bill_id, v_uid, nullif(btrim(p_customer_name), ''), v_sub, v_pct, v_disc, v_sub - v_disc,
          least(coalesce(p_created_at, now()), now()), p_invoice_no, coalesce(p_invoice_series, 'A'))
  returning * into v_bill;

  insert into public.bill_items (bill_id, medicine_id, medicine_name_snapshot, generic_name_snapshot, strength_snapshot,
                                 pack_size_snapshot, unit_price_snapshot, quantity, subtotal, price_source, position,
                                 pack_price_snapshot, units_per_pack, sell_units, dosage_form_snapshot)
  select v_bill.id,
         (select m.id from public.medicines m where m.id::text = e->>'medicine_id'),
         e->>'medicine_name_snapshot',
         nullif(e->>'generic_name_snapshot', ''),
         nullif(e->>'strength_snapshot', ''),
         nullif(e->>'pack_size_snapshot', ''),
         round((e->>'unit_price_snapshot')::numeric, 2),
         round((e->>'quantity')::numeric, 3),
         round(round((e->>'unit_price_snapshot')::numeric, 2) * round((e->>'quantity')::numeric, 3), 2),
         coalesce(e->>'price_source', 'manual'),
         (ord - 1)::int,
         round(nullif(e->>'pack_price_snapshot', '')::numeric, 2),
         nullif(e->>'units_per_pack', '')::int,
         nullif(e->>'sell_units', '')::int,
         nullif(e->>'dosage_form_snapshot', '')
  from jsonb_array_elements(p_items) with ordinality as x(e, ord);

  return v_bill;
end;
$$;

revoke all on function public.create_bill(uuid, text, numeric, timestamptz, jsonb, integer, text) from public, anon;
grant execute on function public.create_bill(uuid, text, numeric, timestamptz, jsonb, integer, text) to authenticated;
