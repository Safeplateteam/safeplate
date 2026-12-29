-- SafePlate · no daily limit on owner verification requests (Dec 2026). Safe to re-run.
-- The team registers many PGs in a day during field visits. A signed-in, confirmed email is still required.

create or replace function public.owner_submit(lead jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare em text := private.me(); lid uuid := nullif(lead->>'id', '')::uuid; ph text;
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  ph := right(regexp_replace(coalesce(lead->>'phone', ''), '\D', '', 'g'), 10);
  if lid is null then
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

select 'owner request limit removed' as status;
