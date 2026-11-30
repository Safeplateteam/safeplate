-- SafePlate · residents can add a missing PG and rate it. Safe to re-run.

alter table public.pgs drop constraint if exists pgs_source_check;
alter table public.pgs add constraint pgs_source_check check (source in ('web', 'safeplate', 'resident'));
alter table public.pgs add column if not exists added_by text;   -- email of the resident (private, not granted)

-- signed-in residents only; at most 3 new PGs per person per day; same name + sector → existing PG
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
  id  uuid;
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  if char_length(nm) not between 3 and 80 then raise exception 'Please enter the PG name'; end if;
  if char_length(ar) < 2 then raise exception 'Please enter the sector or area'; end if;
  if g is not null and g not in ('boys', 'girls', 'coed') then g := null; end if;
  -- keep only a location inside Gurgaon
  if la is null or ln is null or la not between 28.30 and 28.56 or ln not between 76.85 and 77.15 then la := null; ln := null; end if;

  select p.id into id from public.pgs p
   where lower(p.name) = lower(nm) and coalesce(p.sector, '') = coalesce(sec, '') limit 1;
  if id is not null then return id; end if;

  if (select count(*) from public.pgs where added_by = em and created_at > now() - interval '1 day') >= 3 then
    raise exception 'You have added 3 PGs today. Please try again tomorrow.';
  end if;

  insert into public.pgs (name, address, sector, lat, lng, gender, source, verified, added_by)
  values (nm, case when sec is null then ar else 'Sector ' || sec || ', Gurgaon' end, sec, la, ln, g, 'resident', false, em)
  returning pgs.id into id;
  return id;
end $$;
revoke all on function public.resident_add_pg(jsonb) from public, anon;
grant execute on function public.resident_add_pg(jsonb) to authenticated;

-- team can remove a wrong or duplicate PG (its reviews go with it)
create or replace function public.admin_delete_pg(pass text, pg uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  delete from public.pgs where id = pg and not verified;
end $$;
grant execute on function public.admin_delete_pg(text, uuid) to anon, authenticated;

select 'resident add PG ready' as status;
