-- SafePlate · security hardening (Dec 2026). Safe to re-run.
--  1. Identity: an email only counts once Supabase has confirmed it (a password sign-up with someone
--     else's email can never act as them).
--  2. Fake-account control: Gmail aliases (a.b+1@gmail.com = ab@gmail.com) count as one person.
--  3. Rate limits on everything a visitor can send (spam, fake demand, filling the free database).
--  4. Size limits on every text a visitor can send.
--  5. Photos: only signed-in people can upload, max 40 an hour; nobody can list other people's files;
--     reviews/PG data can only point at SafePlate's own photo storage (no outside tracking images).
--  6. Reviews: a GPS position copied exactly from the PG's pin goes to the team; bursts of reviews on one
--     PG go to the team; max 3 reviews per person per month.
--  7. Removes unused code that could fetch outside web addresses, and a 1-second wait that could be
--     used to tie up the database.

-- ───────────── helpers ─────────────
-- the signed-in person's email, only if Supabase confirmed it (email code) and it matches their account
create or replace function private.me() returns text
language sql stable security definer set search_path = '' as $$
  select lower(u.email) from auth.users u
   where u.id = auth.uid() and u.email_confirmed_at is not null
     and lower(u.email) = lower(auth.jwt()->>'email')
$$;
create or replace function private.jwt_email() returns text
language sql stable security definer set search_path = '' as $$ select private.me() $$;

-- one key per real mailbox: lower case, no "+tag", and for Gmail no dots
create or replace function private.email_key(e text) returns text
language sql immutable set search_path = '' as $$
  select case when e is null then null else
    (case when split_part(lower(e), '@', 2) in ('gmail.com', 'googlemail.com')
          then replace(split_part(split_part(lower(e), '@', 1), '+', 1), '.', '') || '@gmail.com'
          else split_part(split_part(lower(e), '@', 1), '+', 1) || '@' || split_part(lower(e), '@', 2) end) end
$$;
alter table public.reviews add column if not exists email_key text;
update public.reviews set email_key = private.email_key(email) where email is not null and email_key is null;
create index if not exists reviews_email_key on public.reviews (email_key, pg_id);

-- the visitor's internet address (as seen by Supabase's gateway)
create or replace function private.client_ip() returns text
language sql stable set search_path = '' as $$
  select coalesce(
    nullif(current_setting('request.headers', true)::json->>'cf-connecting-ip', ''),
    nullif(trim(split_part(current_setting('request.headers', true)::json->>'x-forwarded-for', ',', 1)), ''),
    nullif(current_setting('request.headers', true)::json->>'x-real-ip', ''),
    'unknown')
$$;

-- rate limiter: true while `who` has done `what` fewer than `max_n` times in `win`
create table if not exists private.hits (
  what text not null,
  who  text not null,
  at   timestamptz not null default now()
);
create index if not exists hits_lookup on private.hits (what, who, at);
create or replace function private.allow(what text, who text, max_n int, win interval) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if random() < 0.02 then delete from private.hits where at < now() - interval '2 days'; end if;
  select count(*) into n from private.hits h where h.what = allow.what and h.who = allow.who and h.at > now() - win;
  if n >= max_n then return false; end if;
  insert into private.hits (what, who) values (allow.what, allow.who);
  return true;
end $$;

-- only pictures stored in SafePlate's own photo storage, at most `lim`
create or replace function private.own_photos(j jsonb, lim int) returns text[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(u), '{}') from (
    select u from unnest(private.arr(j)) u
     where u ~ '^https://agcvwaauvtofnvymwhsc\.supabase\.co/storage/v1/object/public/photos/(reviews|owners)/[A-Za-z0-9._-]+$'
     limit lim) x
$$;

-- ───────────── size limits on what visitors can send (old rows are left alone) ─────────────
do $$ begin
  alter table public.events add constraint events_sizes
    check (char_length(coalesce(session_id, '')) <= 64 and pg_column_size(meta) <= 2048) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.feedback add constraint feedback_sizes check (char_length(coalesce(session_id, '')) <= 64) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.visit_requests add constraint visit_sizes check (char_length(coalesce(move_in, '')) <= 40) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.owner_leads add constraint owner_sizes check (
    char_length(coalesce(visit_time, '')) <= 60 and char_length(coalesce(meals, '')) <= 60
    and coalesce(gender, 'boys') in ('boys', 'girls', 'coed')
    and coalesce(rent_min, 0) between 0 and 300000 and coalesce(rent_max, 0) between 0 and 300000
    and coalesce(beds, 0) between 0 and 2000
    and coalesce(cardinality(amenities), 0) <= 30 and coalesce(cardinality(photos), 0) <= 8) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.reviews add constraint review_sizes check (
    coalesce(cardinality(issues), 0) <= 25 and coalesce(cardinality(photos), 0) <= 5) not valid;
exception when duplicate_object then null; end $$;

-- ───────────── rate limits on direct inserts (analytics, "Did this help?", visit requests) ─────────────
create or replace function private.limit_inserts() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ip text := private.client_ip();
begin
  if tg_table_name = 'events' then
    if not private.allow('event', ip, 300, interval '1 hour') then return null; end if;   -- dropped quietly
  elsif tg_table_name = 'feedback' then
    if not private.allow('feedback', ip, 20, interval '1 hour') then
      raise exception 'Too many requests. Please try again later.'; end if;
  elsif tg_table_name = 'visit_requests' then
    if not private.allow('visit', ip, 5, interval '1 hour') or not private.allow('visit_day', ip, 15, interval '1 day') then
      raise exception 'Too many visit requests from this network. Please try again later.'; end if;
    new.status := 'new';
  end if;
  return new;
end $$;
drop trigger if exists limit_events on public.events;
create trigger limit_events before insert on public.events for each row execute function private.limit_inserts();
drop trigger if exists limit_feedback on public.feedback;
create trigger limit_feedback before insert on public.feedback for each row execute function private.limit_inserts();
drop trigger if exists limit_visits on public.visit_requests;
create trigger limit_visits before insert on public.visit_requests for each row execute function private.limit_inserts();

-- "Request this area": 10 an hour per network
create or replace function public.request_area(area text) returns text
language plpgsql security definer set search_path = '' as $$
declare a text := initcap(regexp_replace(trim(coalesce(area, '')), '\s+', ' ', 'g'));
        st text;
begin
  if char_length(a) < 2 or char_length(a) > 60 then raise exception 'Please type an area name (2–60 letters)'; end if;
  if not private.allow('area', private.client_ip(), 10, interval '1 hour') then
    raise exception 'Too many requests. Please try again later.'; end if;
  insert into public.scrape_areas (name, priority, status, request_count) values (a, 10, 'requested', 1)
  on conflict (lower(name)) do update set request_count = public.scrape_areas.request_count + 1
  returning status into st;
  return case when st = 'active' then 'We already cover ' || a || '. New PGs there are added every week.'
              else 'Thanks! The SafePlate team will add ' || a || ' soon.' end;
end $$;

-- ───────────── photos ─────────────
-- the upload check lives in its own tiny schema: storage rules run as the visitor, who has no access to "private"
create schema if not exists sp_check;
revoke all on schema sp_check from public;
grant usage on schema sp_check to authenticated;
create or replace function sp_check.upload_ok() returns boolean
language sql security definer set search_path = '' as $$
  select auth.uid() is not null and private.me() is not null
     and private.allow('upload', auth.uid()::text, 40, interval '1 hour')
     and private.allow('upload_day', auth.uid()::text, 200, interval '1 day')
$$;
revoke all on function sp_check.upload_ok() from public;
grant execute on function sp_check.upload_ok() to authenticated;
drop policy if exists "anyone upload review photos" on storage.objects;
drop policy if exists "signed-in upload photos" on storage.objects;
create policy "signed-in upload photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] in ('reviews', 'owners') and sp_check.upload_ok());
-- photos are still shown through their public links; nobody can list everyone's files any more
drop policy if exists "public read photos" on storage.objects;
drop policy if exists "own photos" on storage.objects;
create policy "own photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (owner = auth.uid() or owner_id = auth.uid()::text));
update storage.buckets set file_size_limit = 3145728, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'] where id = 'photos';

-- ───────────── reviews ─────────────
create or replace function public.submit_review(r jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
  em   text := private.me();
  ek   text := private.email_key(private.me());
  pid  uuid := (r->>'pg_id')::uuid;
  p    record;
  prf  text;
  st   text := 'published';
  doc  text := r->>'doc';
  mi   date;
  dist float8;
  nm   text := nullif(regexp_replace(trim(coalesce(r->>'name', '')), '[[:cntrl:]<>]', '', 'g'), '');
  anon boolean := coalesce((r->>'anonymous')::boolean, true);
  tags text[];
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  select id, lat, lng, qr_code into p from public.pgs where id = pid;
  if not found then raise exception 'PG not found'; end if;
  if exists (select 1 from public.owner_leads o where o.pg_id = pid and private.email_key(o.email) = ek and o.status <> 'cancelled') then
    raise exception 'Owners cannot review their own PG';
  end if;
  if exists (select 1 from public.reviews where pg_id = pid and email_key = ek) then
    raise exception 'You have already reviewed this PG';
  end if;
  if (select count(*) from public.reviews where email_key = ek and created_at > now() - interval '30 days') >= 3 then
    raise exception 'You have written 3 reviews this month. Please try again later.';
  end if;

  -- when they moved in (month); must have lived there at least about a month
  begin mi := to_date(r->>'moved_in', 'YYYY-MM'); exception when others then mi := null; end;
  if mi is null or mi < date '2000-01-01' then raise exception 'Please choose when you moved in'; end if;
  if mi > (date_trunc('month', now()) - interval '1 month')::date then
    raise exception 'You can review after living there for at least a month';
  end if;

  -- proof that they live there
  if coalesce(r->>'qr', '') <> '' and r->>'qr' = p.qr_code then
    prf := 'qr';
  elsif nullif(r->>'lat', '') is not null and nullif(r->>'lng', '') is not null then
    if p.lat is null then raise exception 'This PG has no map location yet. Please use your rent receipt instead.'; end if;
    dist := private.metres((r->>'lat')::float8, (r->>'lng')::float8, p.lat, p.lng);
    if dist > 150 then
      raise exception 'You seem to be % m away from this PG. Check in from inside the PG, or use your rent receipt.', round(dist);
    end if;
    prf := 'location';
    -- a position identical to the PG's map pin is almost always copied, not measured → team checks it
    if dist < 0.5 then st := 'pending'; end if;
  elsif coalesce(doc, '') <> '' then
    if doc !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' or length(doc) > 900000 then
      raise exception 'Please upload a clear photo of your rent receipt or agreement'; end if;
    prf := 'document'; st := 'pending';
  else
    raise exception 'Only residents can review. Please verify that you live here.';
  end if;
  -- many new reviews on one PG in a day looks like a campaign → the team checks the rest
  if st = 'published' and (select count(*) from public.reviews where pg_id = pid and created_at > now() - interval '1 day') >= 5 then
    st := 'pending';
  end if;

  select coalesce(array_agg(t), '{}') into tags from (
    select left(t, 40) t from unnest(private.arr(r->'issues')) t where t ~ '^[a-z0-9_]{1,40}$' limit 25) x;

  insert into public.reviews (pg_id, name, email, email_key, food, hygiene, amenities, security, issues, comment, photos,
                              months_stayed, is_resident, proof, status, anonymous, moved_in, still_living, verified_at)
  values (pid, coalesce(left(nm, 40), 'Resident'), em, ek,
          (r->>'food')::int, (r->>'hygiene')::int, (r->>'amenities')::int, (r->>'security')::int,
          tags, left(r->>'comment', 800), private.own_photos(r->'photos', 4),
          greatest(1, (extract(year from age(now(), mi)) * 12 + extract(month from age(now(), mi)))::int),
          true, prf, st, case when nm is null then true else anon end, mi,
          coalesce((r->>'still_living')::boolean, true),
          case when st = 'published' then now() end)
  returning id into new_id;
  if prf = 'document' then insert into private.review_proofs (review_id, image) values (new_id, doc); end if;
  return new_id;
exception when unique_violation then
  raise exception 'You have already reviewed this PG';
end $$;
revoke all on function public.submit_review(jsonb) from public, anon;
grant execute on function public.submit_review(jsonb) to authenticated;

create or replace function public.report_review(review uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare em text := private.me();
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  if not private.allow('report', em, 20, interval '1 day') then raise exception 'Too many reports today. Please try tomorrow.'; end if;
  insert into public.review_reports (review_id, email, reason) values (review, em, left(reason, 300))
  on conflict (review_id, email) do update set reason = excluded.reason, created_at = now();
end $$;
revoke all on function public.report_review(uuid, text) from public, anon;
grant execute on function public.report_review(uuid, text) to authenticated;

-- ───────────── owners ─────────────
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
    update public.owner_leads set
      rent_min  = coalesce(nullif(lead->>'rent_min', '')::int, rent_min),
      rent_max  = coalesce(nullif(lead->>'rent_max', '')::int, rent_max),
      gender    = coalesce(nullif(lead->>'gender', ''), gender),
      meals     = coalesce(left(nullif(lead->>'meals', ''), 60), meals),
      beds      = coalesce(nullif(lead->>'beds', '')::int, beds),
      amenities = case when lead ? 'amenities' then (select coalesce(array_agg(left(a, 40)), '{}') from
                    (select a from unnest(private.arr(lead->'amenities')) a limit 30) x) else amenities end,
      photos    = case when lead ? 'photos' then private.own_photos(lead->'photos', 8) else photos end,
      message   = coalesce(left(nullif(trim(lead->>'message'), ''), 400), message),
      updated_at = now()
    where id = lid and email = em;
    if not found then raise exception 'Request not found'; end if;
  end if;
  return lid;
end $$;
revoke all on function public.owner_submit(jsonb) from public, anon;
grant execute on function public.owner_submit(jsonb) to authenticated;

create or replace function public.owner_my_leads() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare em text := private.me();
begin
  if auth.uid() is null or em is null then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select o.id, o.pg_name, o.status, o.created_at, o.updated_at, o.pg_id, o.visit_time,
           p.verified as pg_verified, (o.rent_min is not null or cardinality(o.photos) > 0) as has_details
    from public.owner_leads o left join public.pgs p on p.id = o.pg_id
    where o.email = em and o.status <> 'cancelled') x);
end $$;
revoke all on function public.owner_my_leads() from public, anon;
grant execute on function public.owner_my_leads() to authenticated;

create or replace function public.owner_cancel(lead_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare em text := private.me();
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  update public.owner_leads set status = 'cancelled', updated_at = now()
   where id = lead_id and email = em and status <> 'verified';
  if not found then raise exception 'This request cannot be cancelled'; end if;
end $$;
revoke all on function public.owner_cancel(uuid) from public, anon;
grant execute on function public.owner_cancel(uuid) to authenticated;

-- ───────────── residents adding PGs and photos ─────────────
create or replace function public.resident_add_pg(pg jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  em  text := private.me();
  nm  text := regexp_replace(regexp_replace(trim(coalesce(pg->>'name', '')), '[[:cntrl:]<>]', '', 'g'), '\s+', ' ', 'g');
  ar  text := left(regexp_replace(trim(coalesce(pg->>'area', '')), '[[:cntrl:]<>]', '', 'g'), 120);
  sec text := coalesce((regexp_match(ar, '(?:sector|sec)\.?\s*-?\s*(\d{1,3})', 'i'))[1],
                       (regexp_match(ar, '^\s*(\d{1,3})\s*$'))[1]);
  la  double precision := nullif(pg->>'lat', '')::double precision;
  ln  double precision := nullif(pg->>'lng', '')::double precision;
  g   text := nullif(pg->>'gender', '');
  ph  text[] := private.own_photos(pg->'photos', 5);
  pid uuid;
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  if char_length(nm) not between 3 and 80 then raise exception 'Please enter the PG name'; end if;
  if char_length(ar) < 2 then raise exception 'Please enter the sector or area'; end if;
  if g is not null and g not in ('boys', 'girls', 'coed') then g := null; end if;
  if la is null or ln is null or la not between 28.30 and 28.56 or ln not between 76.85 and 77.15 then la := null; ln := null; end if;

  select p.id into pid from public.pgs p
   where lower(p.name) = lower(nm) and coalesce(p.sector, '') = coalesce(sec, '') limit 1;
  if pid is not null then
    update public.pgs set photos = ph where pgs.id = pid and source = 'resident' and cardinality(photos) = 0 and cardinality(ph) > 0;
    return pid;
  end if;

  if (select count(*) from public.pgs where private.email_key(added_by) = private.email_key(em)
        and created_at > now() - interval '1 day') >= 3 then
    raise exception 'You have added 3 PGs today. Please try again tomorrow.';
  end if;

  insert into public.pgs (name, address, sector, lat, lng, gender, photos, source, verified, added_by)
  values (nm, case when sec is null then ar else 'Sector ' || sec || ', Gurgaon' end, sec, la, ln, g, ph, 'resident', false, em)
  returning pgs.id into pid;
  return pid;
end $$;
revoke all on function public.resident_add_pg(jsonb) from public, anon;
grant execute on function public.resident_add_pg(jsonb) to authenticated;

create or replace function public.add_pg_photos(pg uuid, urls jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
  em   text := private.me();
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
  select count(*) into mine from public.pg_photo_log where pg_id = pg and private.email_key(email) = private.email_key(em);
  room := least(5 - mine, 12 - coalesce(cardinality(cur), 0));
  if room <= 0 then raise exception 'This PG already has enough photos from you. Thank you!'; end if;
  select coalesce(array_agg(u), '{}') into ph from (
    select u from unnest(private.own_photos(urls, 12)) u where not (u = any(coalesce(cur, '{}'))) limit room) x;
  if cardinality(ph) = 0 then return coalesce(cardinality(cur), 0); end if;
  update public.pgs set photos = coalesce(photos, '{}') || ph where id = pg;
  insert into public.pg_photo_log (pg_id, url, email) select pg, u, em from unnest(ph) u;
  return coalesce(cardinality(cur), 0) + cardinality(ph);
end $$;
revoke all on function public.add_pg_photos(uuid, jsonb) from public, anon;
grant execute on function public.add_pg_photos(uuid, jsonb) to authenticated;

-- ───────────── what customers can read about a PG ─────────────
-- only the fields the app shows; internal ones (QR code, who added it, scraper ids, scrape times) stay team-only
revoke select on public.pgs from anon, authenticated;
grant select (id, name, address, sector, lat, lng, verified, source, gender, rent_min, rent_max, meals, amenities, photos,
              web_rating, web_review_count, audit_food, audit_hygiene, audit_amenities, audit_security,
              audit_notes, audit_checklist, verified_at, created_at) on public.pgs to anon, authenticated;

-- ───────────── clean-ups ─────────────
-- scraper key is long and random: no need for a 1-second wait (which could tie up the database)
create or replace function private.check_scraper(k text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if k is null or k <> (select value from private.settings where key = 'scraper_key') then
    raise exception 'Wrong scraper key';
  end if;
end $$;
-- old phone check (no longer used) could fetch web addresses from inside the database
drop function if exists private.verified_phone(text);
drop extension if exists http;
create or replace function private.metres(lat1 float8, lng1 float8, lat2 float8, lng2 float8) returns float8
language sql immutable set search_path = '' as $$
  select 2 * 6371000 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2)
         + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

-- new tables and functions are closed by default (each one must be opened on purpose)
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema public revoke all on tables from anon;
revoke all on schema private from public, anon, authenticated;

-- ───────────── linter follow-ups ─────────────
revoke all on function public.admin_logout(text) from public, anon;
grant execute on function public.admin_logout(text) to authenticated;
-- analytics and "Did this help?" accept only well-formed rows (plus the rate limits above)
drop policy if exists "log event" on public.events;
create policy "log event" on public.events for insert to anon, authenticated
  with check (event ~ '^[a-z0-9_]{1,40}$' and pg_column_size(meta) <= 2048);
drop policy if exists "submit feedback" on public.feedback;
create policy "submit feedback" on public.feedback for insert to anon, authenticated
  with check (char_length(coalesce(reason, '')) <= 300 and char_length(coalesce(session_id, '')) <= 64);

select 'security hardening ready' as status;
