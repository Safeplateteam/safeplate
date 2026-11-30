-- SafePlate · residents can add photos when they add a missing PG. Safe to re-run.

create or replace function public.resident_add_pg(pg jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  em  text := lower(auth.jwt()->>'email');
  nm  text := regexp_replace(trim(coalesce(pg->>'name', '')), '\s+', ' ', 'g');
  ar  text := trim(coalesce(pg->>'area', ''));
  -- "Sector 30", "sec-30" or just "30" → 30;  "DLF Phase 3" stays an area name
  sec text := coalesce((regexp_match(ar, '(?:sector|sec)\.?\s*-?\s*(\d{1,3})', 'i'))[1],
                       (regexp_match(ar, '^\s*(\d{1,3})\s*$'))[1]);
  la  double precision := nullif(pg->>'lat', '')::double precision;
  ln  double precision := nullif(pg->>'lng', '')::double precision;
  g   text := nullif(pg->>'gender', '');
  -- optional photos: only images uploaded to SafePlate's own storage, max 5
  ph  text[] := coalesce((select array_agg(u) from (select u from unnest(private.arr(pg->'photos')) u
                 where u like 'https://agcvwaauvtofnvymwhsc.supabase.co/storage/v1/object/public/photos/%' limit 5) x), '{}');
  pid uuid;
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  if char_length(nm) not between 3 and 80 then raise exception 'Please enter the PG name'; end if;
  if char_length(ar) < 2 then raise exception 'Please enter the sector or area'; end if;
  if g is not null and g not in ('boys', 'girls', 'coed') then g := null; end if;
  -- keep only a location inside Gurgaon
  if la is null or ln is null or la not between 28.30 and 28.56 or ln not between 76.85 and 77.15 then la := null; ln := null; end if;

  select p.id into pid from public.pgs p
   where lower(p.name) = lower(nm) and coalesce(p.sector, '') = coalesce(sec, '') limit 1;
  if pid is not null then
    update public.pgs set photos = ph where pgs.id = pid and source = 'resident' and cardinality(photos) = 0 and cardinality(ph) > 0;
    return pid;
  end if;

  if (select count(*) from public.pgs where added_by = em and created_at > now() - interval '1 day') >= 3 then
    raise exception 'You have added 3 PGs today. Please try again tomorrow.';
  end if;

  insert into public.pgs (name, address, sector, lat, lng, gender, photos, source, verified, added_by)
  values (nm, case when sec is null then ar else 'Sector ' || sec || ', Gurgaon' end, sec, la, ln, g, ph, 'resident', false, em)
  returning pgs.id into pid;
  return pid;
end $$;
revoke all on function public.resident_add_pg(jsonb) from public, anon;
grant execute on function public.resident_add_pg(jsonb) to authenticated;

select 'resident PG photos ready' as status;
