-- Per-user rate limit for the medicine-search Edge Function, so one account cannot
-- burn through the shared Oushodh monthly quota. Only the service role can call it.
create table if not exists public.medicine_search_rate (
  user_id      uuid not null references auth.users (id) on delete cascade,
  window_start timestamptz not null,
  hits         integer not null default 0,
  primary key (user_id, window_start)
);
alter table public.medicine_search_rate enable row level security; -- no policies: service role only

create or replace function public.medicine_search_allow(p_user uuid, p_per_minute integer, p_per_day integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_min timestamptz := date_trunc('minute', now());
  v_day timestamptz := date_trunc('day', now());
  v_min_hits integer;
  v_day_hits integer;
begin
  insert into public.medicine_search_rate as r (user_id, window_start, hits) values (p_user, v_min, 1)
    on conflict (user_id, window_start) do update set hits = r.hits + 1
    returning hits into v_min_hits;
  -- day bucket is stored one microsecond before midnight so it never collides with a minute bucket
  insert into public.medicine_search_rate as r (user_id, window_start, hits) values (p_user, v_day - interval '1 microsecond', 1)
    on conflict (user_id, window_start) do update set hits = r.hits + 1
    returning hits into v_day_hits;
  if random() < 0.01 then
    delete from public.medicine_search_rate where window_start < now() - interval '2 days';
  end if;
  return v_min_hits <= p_per_minute and v_day_hits <= p_per_day;
end;
$$;

revoke all on function public.medicine_search_allow(uuid, integer, integer) from public, anon, authenticated;
