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


-- ───────────── weekly scraper: keep lasting photos ─────────────
create or replace function public.scraper_import(k text, area_id int, mode text, items jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare it jsonb; rv jsonb; pid uuid; n int := 0;
begin
  perform private.check_scraper(k);
  for it in select * from jsonb_array_elements(coalesce(items, '[]'::jsonb)) loop
    insert into public.pgs (name, address, sector, lat, lng, gender, photos, web_rating, web_review_count,
                            ext_ref, source, verified, detail_level, last_seen_at)
    values (it->>'name', it->>'address', it->>'sector', (it->>'lat')::float8, (it->>'lng')::float8, it->>'gender',
            private.arr(it->'photos'), (it->>'rating')::numeric, (it->>'review_count')::int,
            it->>'place_id', 'web', false, mode, now())
    on conflict (ext_ref) do update set
      -- never overwrite what the team entered for a Verified PG
      name    = case when public.pgs.verified then public.pgs.name else excluded.name end,
      address = coalesce(public.pgs.address, excluded.address),
      lat = coalesce(public.pgs.lat, excluded.lat), lng = coalesce(public.pgs.lng, excluded.lng),
      gender  = coalesce(public.pgs.gender, excluded.gender),
      -- lasting photos (copied into SafePlate storage) always beat Google's expiring links
      photos  = case when public.pgs.verified then public.pgs.photos
                     when array_to_string(excluded.photos, ' ') like '%supabase.co/storage%' then excluded.photos
                     when array_to_string(public.pgs.photos, ' ') like '%supabase.co/storage%' then public.pgs.photos
                     when cardinality(public.pgs.photos) > cardinality(excluded.photos) then public.pgs.photos
                     else excluded.photos end,
      web_rating = coalesce(excluded.web_rating, public.pgs.web_rating),
      web_review_count = coalesce(excluded.web_review_count, public.pgs.web_review_count),
      detail_level = case when excluded.detail_level = 'full' then 'full' else public.pgs.detail_level end,
      last_seen_at = now()
    returning id into pid;
    if mode = 'full' and jsonb_typeof(it->'reviews') = 'array' then
      delete from public.web_reviews where pg_id = pid;
      for rv in select * from jsonb_array_elements(it->'reviews') loop
        insert into public.web_reviews (pg_id, author, rating, body, photos, posted)
        values (pid, rv->>'author', (rv->>'rating')::int, left(rv->>'body', 700), private.arr(rv->'photos'), rv->>'posted');
      end loop;
    end if;
    n := n + 1;
  end loop;
  update public.scrape_areas set last_found = n,
         basic_at = now(), full_at = case when mode = 'full' then now() else full_at end
   where id = area_id;
  return n;
end $$;

-- PGs whose photos are still Google's expiring links, most-viewed first (the scraper refreshes them)
create or replace function public.scraper_photo_queue(k text, n int) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_scraper(k);
  return (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select p.ext_ref as place_id, p.name
      from public.pgs p
     where p.ext_ref is not null and not p.verified
       and array_to_string(coalesce(p.photos, '{}'), ' ') not like '%supabase.co/storage%'
     order by (select count(*) from public.events e where e.pg_id = p.id and e.created_at > now() - interval '60 days') desc,
              coalesce(p.web_review_count, 0) desc
     limit least(greatest(coalesce(n, 50), 1), 500)) x);
end $$;
revoke all on function public.scraper_photo_queue(text, int) from public;
grant execute on function public.scraper_photo_queue(text, int) to anon, authenticated;

-- save refreshed lasting photos for PGs (never touches verified PGs)
create or replace function public.scraper_set_photos(k text, items jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare it jsonb; n int := 0; c int;
begin
  perform private.check_scraper(k);
  for it in select * from jsonb_array_elements(coalesce(items, '[]'::jsonb)) loop
    update public.pgs set photos = (select coalesce(array_agg(u), '{}') from unnest(private.arr(it->'photos')) u
                                     where u like 'https://agcvwaauvtofnvymwhsc.supabase.co/storage/%'),
                          web_rating = coalesce(nullif(it->>'rating', '')::numeric, web_rating),
                          web_review_count = coalesce(nullif(it->>'review_count', '')::int, web_review_count)
     where ext_ref = it->>'place_id' and not verified and jsonb_array_length(coalesce(it->'photos', '[]'::jsonb)) > 0;
    get diagnostics c = row_count; n := n + c;
  end loop;
  return n;
end $$;
revoke all on function public.scraper_set_photos(text, jsonb) from public;
grant execute on function public.scraper_set_photos(text, jsonb) to anon, authenticated;

select 'google import ready' as status;
