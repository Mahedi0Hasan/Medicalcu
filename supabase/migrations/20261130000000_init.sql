-- Medicine Calculator BD — initial schema
-- Money is numeric(…,2) in taka; quantities numeric(…,3). Rounding is half-up
-- (Postgres round(numeric) rounds half away from zero; all amounts are ≥ 0).

create extension if not exists pg_trgm with schema extensions;

/* ------------------------------------------------------------------ medicines */
create table public.medicines (
  id            uuid primary key default gen_random_uuid(),
  brand_name    text not null check (char_length(brand_name) between 1 and 200),
  generic_name  text,
  strength      text,
  dosage_form   text,
  manufacturer  text,
  pack_size     text,
  mrp           numeric(12,2) check (mrp >= 0),           -- listed price per pack, null = not listed
  source        text not null default 'catalog' check (source in ('oushodh', 'catalog')),
  external_id   text,                                     -- provider's own id, when source = 'oushodh'
  verified_at   timestamptz,                              -- when the source last confirmed the price
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  search_text   text generated always as (
    lower(coalesce(brand_name,'') || ' ' || coalesce(generic_name,'') || ' ' || coalesce(strength,'') || ' ' ||
          coalesce(manufacturer,'') || ' ' || coalesce(dosage_form,''))
  ) stored,
  unique (source, external_id)
);
create index medicines_search_trgm on public.medicines using gin (search_text extensions.gin_trgm_ops);

/* ---------------------------------------------------------------------- bills */
create table public.bills (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  customer_name     text check (char_length(customer_name) <= 80),
  subtotal          numeric(14,2) not null check (subtotal >= 0),
  discount_percent  numeric(5,2)  not null default 0 check (discount_percent between 0 and 100),
  discount_amount   numeric(14,2) not null check (discount_amount >= 0),
  final_amount      numeric(14,2) not null check (final_amount >= 0),
  created_at        timestamptz not null default now(),
  constraint bills_discount_le_subtotal check (discount_amount <= subtotal),
  constraint bills_final_consistent check (final_amount = subtotal - discount_amount)
);
create index bills_user_created on public.bills (user_id, created_at desc);

/* ----------------------------------------------------------------- bill_items */
-- Snapshot columns freeze name and price at billing time, so historical
-- bills never change when the medicines table is updated.
create table public.bill_items (
  id                      uuid primary key default gen_random_uuid(),
  bill_id                 uuid not null references public.bills (id) on delete cascade,
  medicine_id             uuid references public.medicines (id) on delete set null,
  medicine_name_snapshot  text not null check (char_length(medicine_name_snapshot) between 1 and 200),
  generic_name_snapshot   text,
  strength_snapshot       text,
  pack_size_snapshot      text,
  unit_price_snapshot     numeric(12,2) not null check (unit_price_snapshot >= 0),
  quantity                numeric(12,3) not null check (quantity > 0),
  subtotal                numeric(14,2) not null,
  price_source            text not null default 'manual' check (price_source in ('oushodh', 'catalog', 'manual', 'demo')),
  position                integer not null default 0,
  constraint bill_items_subtotal_consistent check (subtotal = round(unit_price_snapshot * quantity, 2))
);
create index bill_items_bill on public.bill_items (bill_id, position);
create index bill_items_medicine on public.bill_items (medicine_id);

/* ------------------------------------------------------ search cache (server) */
create table public.medicine_search_cache (
  query_key   text primary key,
  provider    text not null,
  results     jsonb not null,
  fetched_at  timestamptz not null default now()
);

/* ------------------------------------------------------- row level security */
alter table public.medicines             enable row level security;
alter table public.bills                 enable row level security;
alter table public.bill_items            enable row level security;
alter table public.medicine_search_cache enable row level security;
-- medicine_search_cache: no policies → only the service role (Edge Function) can touch it.

create policy "medicines are readable by everyone"
  on public.medicines for select to anon, authenticated using (true);
-- No insert/update/delete policies: the catalogue is maintained by the service role.

create policy "users read own bills"   on public.bills for select to authenticated using (user_id = (select auth.uid()));
create policy "users insert own bills" on public.bills for insert to authenticated with check (user_id = (select auth.uid()));
create policy "users delete own bills" on public.bills for delete to authenticated using (user_id = (select auth.uid()));
-- No update policy: saved bills are immutable records.

create policy "users read own bill items" on public.bill_items for select to authenticated
  using (exists (select 1 from public.bills b where b.id = bill_id and b.user_id = (select auth.uid())));
create policy "users insert own bill items" on public.bill_items for insert to authenticated
  with check (exists (select 1 from public.bills b where b.id = bill_id and b.user_id = (select auth.uid())));
create policy "users delete own bill items" on public.bill_items for delete to authenticated
  using (exists (select 1 from public.bills b where b.id = bill_id and b.user_id = (select auth.uid())));

/* ------------------------------------------------------------- create_bill() */
-- Atomically creates a bill and its items. Totals are recomputed here from the
-- item snapshots, so a tampered client cannot store inconsistent amounts.
-- Idempotent on p_bill_id (offline bills can be re-sent safely).
create or replace function public.create_bill(
  p_bill_id          uuid,
  p_customer_name    text,
  p_discount_percent numeric,
  p_created_at       timestamptz,
  p_items            jsonb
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
    return v_bill; -- already saved (RLS guarantees it is the caller's own bill)
  end if;

  if p_discount_percent is null or p_discount_percent < 0 or p_discount_percent > 100 then
    raise exception 'discount_percent must be between 0 and 100' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 500 then
    raise exception 'a bill needs 1–500 items' using errcode = '22023';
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

  insert into public.bills (id, user_id, customer_name, subtotal, discount_percent, discount_amount, final_amount, created_at)
  values (p_bill_id, v_uid, nullif(btrim(p_customer_name), ''), v_sub, v_pct, v_disc, v_sub - v_disc,
          least(coalesce(p_created_at, now()), now()))
  returning * into v_bill;

  insert into public.bill_items (bill_id, medicine_id, medicine_name_snapshot, generic_name_snapshot, strength_snapshot,
                                 pack_size_snapshot, unit_price_snapshot, quantity, subtotal, price_source, position)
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
         (ord - 1)::int
  from jsonb_array_elements(p_items) with ordinality as x(e, ord);

  return v_bill;
end;
$$;

revoke all on function public.create_bill(uuid, text, numeric, timestamptz, jsonb) from public, anon;
grant execute on function public.create_bill(uuid, text, numeric, timestamptz, jsonb) to authenticated;
