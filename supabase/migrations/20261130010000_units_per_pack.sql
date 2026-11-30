-- Tablets/capsules per pack, so pharmacies can sell 10 / 20 / 30… instead of whole packs.
alter table public.medicines
  add column if not exists units_per_pack integer check (units_per_pack between 1 and 5000);
