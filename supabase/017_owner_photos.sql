-- SafePlate · owner photos: at least 5, no practical upper limit (Dec 2026). Safe to re-run.
-- The 40-uploads-an-hour / 200-a-day limit per account (014) still stops spam.

alter table public.owner_leads drop constraint if exists owner_sizes;
alter table public.owner_leads add constraint owner_sizes check (
    char_length(coalesce(visit_time, '')) <= 60 and char_length(coalesce(meals, '')) <= 60
    and coalesce(gender, 'boys') in ('boys', 'girls', 'coed')
    and coalesce(rent_min, 0) between 0 and 300000 and coalesce(rent_max, 0) between 0 and 300000
    and coalesce(beds, 0) between 0 and 2000
    and coalesce(cardinality(amenities), 0) <= 30 and coalesce(cardinality(photos), 0) <= 100) not valid;

create or replace function public.owner_submit(lead jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare em text := private.me(); lid uuid := nullif(lead->>'id', '')::uuid; ph text;
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  ph := right(regexp_replace(coalesce(lead->>'phone', ''), '\D', '', 'g'), 10);
  if lid is null then
    if not private.allow('owner_lead', em, 5, interval '1 day') then
      raise exception 'You have sent 5 requests today. Please try again tomorrow.'; end if;
    insert into public.owner_leads (owner_name, phone, pg_name, area, beds, message, pg_id, email, visit_time)
    values (trim(lead->>'owner_name'), ph, trim(lead->>'pg_name'), left(nullif(trim(lead->>'area'), ''), 120),
            nullif(lead->>'beds', '')::int, left(nullif(trim(lead->>'message'), ''), 400),
            nullif(lead->>'pg_id', '')::uuid, em, left(nullif(lead->>'visit_time', ''), 60))
    returning id into lid;
  else
    if lead ? 'photos' and cardinality(private.own_photos(lead->'photos', 100)) < 5 then
      raise exception 'Please add at least 5 photos of your PG (room, kitchen, food, washroom, building).';
    end if;
    update public.owner_leads set
      rent_min  = coalesce(nullif(lead->>'rent_min', '')::int, rent_min),
      rent_max  = coalesce(nullif(lead->>'rent_max', '')::int, rent_max),
      gender    = coalesce(nullif(lead->>'gender', ''), gender),
      meals     = coalesce(left(nullif(lead->>'meals', ''), 60), meals),
      beds      = coalesce(nullif(lead->>'beds', '')::int, beds),
      amenities = case when lead ? 'amenities' then (select coalesce(array_agg(left(a, 40)), '{}') from
                    (select a from unnest(private.arr(lead->'amenities')) a limit 30) x) else amenities end,
      photos    = case when lead ? 'photos' then private.own_photos(lead->'photos', 100) else photos end,
      message   = coalesce(left(nullif(trim(lead->>'message'), ''), 400), message),
      updated_at = now()
    where id = lid and email = em;
    if not found then raise exception 'Request not found'; end if;
  end if;
  return lid;
end $$;
revoke all on function public.owner_submit(jsonb) from public, anon;
grant execute on function public.owner_submit(jsonb) to authenticated;

create or replace function public.owner_update_pg(pg uuid, changes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  em   text := private.me();
  lo   int;  hi int;  bf int;  ff date;
  cur  text[];
  mine text[];
  add  text[];
  del  text[];
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  if not private.my_verified_pg(pg) then raise exception 'Only the verified owner of this PG can update it.'; end if;
  if not private.allow('owner_edit', em, 30, interval '1 day') then raise exception 'Too many updates today. Please try tomorrow.'; end if;
  begin
    lo := nullif(changes->>'rent_min', '')::int; hi := nullif(changes->>'rent_max', '')::int;
    bf := nullif(changes->>'beds_free', '')::int; ff := nullif(changes->>'free_from', '')::date;
  exception when others then raise exception 'Please check the numbers you entered.';
  end;
  if (lo is not null and lo not between 1000 and 100000) or (hi is not null and hi not between 1000 and 100000) then
    raise exception 'Rent should be between ₹1,000 and ₹1,00,000 per month.'; end if;
  if lo is not null and hi is not null and lo > hi then raise exception '"Rent from" is more than "Rent up to".'; end if;
  if bf is not null and bf not between 0 and 500 then raise exception 'Please check the number of free beds.'; end if;
  if ff is not null and ff not between current_date - 31 and current_date + 180 then raise exception 'Pick a date within the next 6 months.'; end if;

  select photos into cur from public.pgs where id = pg;
  select coalesce(array_agg(url), '{}') into mine from public.pg_photo_log
   where pg_id = pg and private.email_key(email) = private.email_key(em);
  -- owners remove only photos they added; no practical limit on adding (100 is a safety ceiling)
  select coalesce(array_agg(u), '{}') into del from unnest(private.arr(changes->'remove_photos')) u where u = any(mine);
  select coalesce(array_agg(u), '{}') into add from (
    select u from unnest(private.own_photos(changes->'add_photos', 100)) u
     where not (u = any(coalesce(cur, '{}'))) limit greatest(0, 100 - (coalesce(cardinality(cur), 0) - cardinality(del)))) x;

  update public.pgs set
    rent_min = case when changes ? 'rent_min' then lo else rent_min end,
    rent_max = case when changes ? 'rent_max' then coalesce(hi, lo) else rent_max end,
    beds_free = case when changes ? 'beds_free' then bf else beds_free end,
    free_from = case when changes ? 'free_from' then ff else free_from end,
    photos = array(select u from unnest(coalesce(photos, '{}')) u where not (u = any(del))) || add,
    owner_updated_at = now()
  where id = pg;
  delete from public.pg_photo_log where pg_id = pg and url = any(del);
  insert into public.pg_photo_log (pg_id, url, email) select pg, u, em from unnest(add) u;
  insert into private.admin_log (email, action, target, detail)
  values (em, 'owner updated listing', pg::text, jsonb_strip_nulls(jsonb_build_object(
    'rent_min', lo, 'rent_max', hi, 'beds_free', bf, 'free_from', ff,
    'photos_added', nullif(cardinality(add), 0), 'photos_removed', nullif(cardinality(del), 0))));
end $$;
revoke all on function public.owner_update_pg(uuid, jsonb) from public, anon;
grant execute on function public.owner_update_pg(uuid, jsonb) to authenticated;

select 'owner photos ready' as status;
