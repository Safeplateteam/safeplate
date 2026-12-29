-- SafePlate · one-tap "add from Google Maps" for the team (Dec 2026). Safe to re-run.
-- The admin searches Google Maps through the place-lookup Edge Function (it holds the Apify key),
-- then taps a result: admin_import_place adds it like the weekly scraper does, or says it already exists.

-- the Edge Function asks this to confirm the caller is a signed-in team member with a live admin session
create or replace function public.admin_ping(pass text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  return private.jwt_email();
end $$;
revoke all on function public.admin_ping(text) from public, anon;
grant execute on function public.admin_ping(text) to authenticated;

create or replace function public.admin_import_place(pass text, item jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pid uuid; found_name text; rv jsonb;
        la float8 := (item->>'lat')::float8; ln float8 := (item->>'lng')::float8;
begin
  perform private.check_admin(pass);
  if coalesce(item->>'place_id', '') = '' or coalesce(item->>'name', '') = '' or la is null or ln is null then
    raise exception 'This result has no Google place, name or map location. Try another result.';
  end if;
  -- already on SafePlate? (same Google place, or same name within 150 m)
  select id, name into pid, found_name from public.pgs where ext_ref = item->>'place_id' limit 1;
  if pid is null then
    select id, name into pid, found_name from public.pgs
     where lower(trim(name)) = lower(trim(item->>'name')) and lat is not null
       and private.metres(lat, lng, la, ln) < 150 limit 1;
  end if;
  if pid is not null then
    return jsonb_build_object('id', pid, 'existed', true, 'name', found_name);
  end if;

  insert into public.pgs (name, address, sector, lat, lng, gender, photos, web_rating, web_review_count,
                          ext_ref, source, verified, detail_level, last_seen_at)
  values (left(item->>'name', 120), left(item->>'address', 200), nullif(item->>'sector', ''), la, ln,
          case when item->>'gender' in ('boys', 'girls', 'coed') then item->>'gender' end,
          (select coalesce(array_agg(u), '{}') from (select u from unnest(private.arr(item->'photos')) u
             where u ~ '^https://' limit 10) x),
          nullif(item->>'rating', '')::numeric, nullif(item->>'review_count', '')::int,
          item->>'place_id', 'web', false, 'full', now())
  returning id into pid;
  if jsonb_typeof(item->'reviews') = 'array' then
    for rv in select * from jsonb_array_elements(item->'reviews') limit 10 loop
      insert into public.web_reviews (pg_id, author, rating, body, photos, posted)
      values (pid, left(rv->>'author', 40), nullif(rv->>'rating', '')::int, left(rv->>'body', 700),
              private.arr(rv->'photos'), rv->>'posted');
    end loop;
  end if;
  return jsonb_build_object('id', pid, 'existed', false, 'name', item->>'name');
end $$;
revoke all on function public.admin_import_place(text, jsonb) from public, anon;
grant execute on function public.admin_import_place(text, jsonb) to authenticated;

select 'google import ready' as status;
