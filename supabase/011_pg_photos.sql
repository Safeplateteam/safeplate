-- SafePlate · signed-in users can add photos to PGs that are not verified yet. Safe to re-run.

-- who added which photo (private: for moderation and limits)
create table if not exists public.pg_photo_log (
  id         uuid primary key default gen_random_uuid(),
  pg_id      uuid not null references public.pgs(id) on delete cascade,
  url        text not null,
  email      text not null,
  created_at timestamptz not null default now()
);
alter table public.pg_photo_log enable row level security;
revoke all on public.pg_photo_log from anon, authenticated;

-- max 5 photos per person per PG, max 12 photos per PG; verified PGs keep the team's photos
create or replace function public.add_pg_photos(pg uuid, urls jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
  em   text := lower(auth.jwt()->>'email');
  cur  text[];
  ver  boolean;
  mine int;
  room int;
  ph   text[];
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  select photos, verified into cur, ver from public.pgs where id = pg;
  if not found then raise exception 'PG not found'; end if;
  if ver then raise exception 'Photos of verified PGs are added by the SafePlate team'; end if;
  select count(*) into mine from public.pg_photo_log where pg_id = pg and email = em;
  room := least(5 - mine, 12 - coalesce(cardinality(cur), 0));
  if room <= 0 then raise exception 'This PG already has enough photos from you. Thank you!'; end if;
  select coalesce(array_agg(u), '{}') into ph from (
    select u from unnest(private.arr(urls)) u
     where u like 'https://agcvwaauvtofnvymwhsc.supabase.co/storage/v1/object/public/photos/%'
       and not (u = any(coalesce(cur, '{}')))
     limit room) x;
  if cardinality(ph) = 0 then return coalesce(cardinality(cur), 0); end if;
  update public.pgs set photos = coalesce(photos, '{}') || ph where id = pg;
  insert into public.pg_photo_log (pg_id, url, email) select pg, u, em from unnest(ph) u;
  return coalesce(cardinality(cur), 0) + cardinality(ph);
end $$;
revoke all on function public.add_pg_photos(uuid, jsonb) from public, anon;
grant execute on function public.add_pg_photos(uuid, jsonb) to authenticated;

select 'pg photos ready' as status;
