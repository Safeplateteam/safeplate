-- SafePlate · only verified residents can review. Safe to re-run.
-- Proof (one is enough):  qr = scanned the PG's poster · location = inside the PG (≤150 m)
--                         document = rent receipt / agreement photo, checked by the team (then deleted)
--                         team = checked by the SafePlate team (for reviews written before these checks)
-- Reviews are anonymous by default. Only verified reviews count in the score.

alter table public.reviews add column if not exists proof        text check (proof in ('qr', 'location', 'document', 'team'));
alter table public.reviews add column if not exists status       text not null default 'published' check (status in ('published', 'pending', 'rejected'));
alter table public.reviews add column if not exists anonymous    boolean not null default true;
alter table public.reviews add column if not exists moved_in     date;
alter table public.reviews add column if not exists still_living boolean;
alter table public.reviews add column if not exists verified_at  timestamptz;
-- reviews from before this change: keep their QR proof, the rest stay unverified (team can verify them)
update public.reviews set proof = 'qr', verified_at = coalesce(verified_at, created_at) where is_resident and proof is null;
-- reviews from before this change were written when names were shown, so keep showing them
-- (new reviews always have moved_in, so this only touches the old ones and is safe to re-run)
update public.reviews set anonymous = false where moved_in is null and anonymous;

-- rent receipt / agreement photos: private schema, never reachable through the API, deleted after the check
create table if not exists private.review_proofs (
  review_id  uuid primary key references public.reviews(id) on delete cascade,
  image      text not null,                 -- small JPEG as a data URL
  created_at timestamptz not null default now()
);

create table if not exists public.review_reports (
  review_id  uuid not null references public.reviews(id) on delete cascade,
  email      text not null,
  reason     text check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  primary key (review_id, email)
);
alter table public.review_reports enable row level security;
revoke all on public.review_reports from anon, authenticated;

-- public view: no email/phone; no name when anonymous; only published reviews
create or replace view public.reviews_public as
  select id, pg_id,
         case when anonymous then null else name end as name,
         food, hygiene, amenities, security, issues, comment,
         photos, months_stayed, is_resident, created_at, phone_verified,
         (phone_verified or email is not null) as verified,
         proof, anonymous, moved_in, still_living
  from public.reviews where hidden = false and status = 'published';
grant select on public.reviews_public to anon, authenticated;

-- scores: only verified resident reviews count
create or replace view public.pg_scores as
  select p.id as pg_id,
         count(r.id)                         as review_count,
         round(avg(r.food)::numeric,1)       as food,
         round(avg(r.hygiene)::numeric,1)    as hygiene,
         round(avg(r.amenities)::numeric,1)  as amenities,
         round(avg(r.security)::numeric,1)   as security,
         round((
           case
             when count(r.id) > 0 and p.audit_food is not null then
               0.6 * avg((r.food + r.hygiene + r.amenities + r.security) / 4.0)
             + 0.4 * ((p.audit_food + p.audit_hygiene + p.audit_amenities + p.audit_security) / 4.0)
             when count(r.id) > 0 then avg((r.food + r.hygiene + r.amenities + r.security) / 4.0)
             when p.audit_food is not null then (p.audit_food + p.audit_hygiene + p.audit_amenities + p.audit_security) / 4.0
           end)::numeric, 1)                 as trust_score
  from public.pgs p
  left join public.reviews r on r.pg_id = p.id and r.hidden = false and r.status = 'published' and r.proof is not null
  group by p.id;
grant select on public.pg_scores to anon, authenticated;

-- distance in metres between two points
create or replace function private.metres(lat1 float8, lng1 float8, lat2 float8, lng2 float8) returns float8
language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2)
         + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

create or replace function public.submit_review(r jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
  em   text := lower(auth.jwt()->>'email');
  pid  uuid := (r->>'pg_id')::uuid;
  p    record;
  prf  text;
  st   text := 'published';
  doc  text := r->>'doc';
  mi   date;
  dist float8;
  nm   text := nullif(trim(coalesce(r->>'name', '')), '');
  anon boolean := coalesce((r->>'anonymous')::boolean, true);
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  select id, lat, lng, qr_code into p from public.pgs where id = pid;
  if not found then raise exception 'PG not found'; end if;
  if exists (select 1 from public.owner_leads where pg_id = pid and email = em and status <> 'cancelled') then
    raise exception 'Owners cannot review their own PG';
  end if;

  -- when they moved in (month); must have lived there at least about a month
  begin mi := to_date(r->>'moved_in', 'YYYY-MM'); exception when others then mi := null; end;
  if mi is null then raise exception 'Please choose when you moved in'; end if;
  if mi > (date_trunc('month', now()) - interval '1 month')::date then
    raise exception 'You can review after living there for at least a month';
  end if;
  if mi < date '2000-01-01' then raise exception 'Please choose when you moved in'; end if;

  -- proof that they live there
  if coalesce(r->>'qr', '') <> '' and r->>'qr' = p.qr_code then
    prf := 'qr';
  elsif r ? 'lat' and r ? 'lng' and nullif(r->>'lat', '') is not null then
    if p.lat is null then raise exception 'This PG has no map location yet. Please use your rent receipt instead.'; end if;
    dist := private.metres((r->>'lat')::float8, (r->>'lng')::float8, p.lat, p.lng);
    if dist > 150 then
      raise exception 'You seem to be % m away from this PG. Check in from inside the PG, or use your rent receipt.', round(dist);
    end if;
    prf := 'location';
  elsif coalesce(doc, '') <> '' then
    if doc not like 'data:image/jpeg;base64,%' or length(doc) > 900000 then raise exception 'Please upload a clear photo of your rent receipt or agreement'; end if;
    prf := 'document'; st := 'pending';
  else
    raise exception 'Only residents can review. Please verify that you live here.';
  end if;

  insert into public.reviews (pg_id, name, email, food, hygiene, amenities, security, issues, comment, photos,
                              months_stayed, is_resident, proof, status, anonymous, moved_in, still_living, verified_at)
  values (pid, coalesce(left(nm, 40), 'Resident'), em,
          (r->>'food')::int, (r->>'hygiene')::int, (r->>'amenities')::int, (r->>'security')::int,
          private.arr(r->'issues'), r->>'comment', private.arr(r->'photos'),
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

-- anyone signed in can report a review once
create or replace function public.report_review(review uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare em text := lower(auth.jwt()->>'email');
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  insert into public.review_reports (review_id, email, reason) values (review, em, left(reason, 300))
  on conflict (review_id, email) do update set reason = excluded.reason, created_at = now();
end $$;
revoke all on function public.report_review(uuid, text) from public, anon;
grant execute on function public.report_review(uuid, text) to authenticated;

-- ───────── team ─────────
create or replace function public.admin_review_queue(pass text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  return jsonb_build_object(
    'pending', (select coalesce(jsonb_agg(x order by x.created_at), '[]'::jsonb) from (
       select r.id, p.name pg, r.name, r.email, r.moved_in, r.still_living, r.food, r.hygiene, r.amenities, r.security,
              r.comment, r.created_at
       from public.reviews r join public.pgs p on p.id = r.pg_id where r.status = 'pending') x),
    'reported', (select coalesce(jsonb_agg(x order by x.n desc), '[]'::jsonb) from (
       select r.id, p.name pg, r.name, r.email, r.comment, r.hidden, r.proof, count(*) n,
              jsonb_agg(rr.reason) filter (where rr.reason is not null and rr.reason <> '') reasons
       from public.review_reports rr join public.reviews r on r.id = rr.review_id join public.pgs p on p.id = r.pg_id
       group by r.id, p.name) x),
    'unverified', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
       select r.id, p.name pg, r.name, r.email, r.comment, r.created_at
       from public.reviews r join public.pgs p on p.id = r.pg_id
       where r.proof is null and r.status = 'published' and not r.hidden) x));
end $$;

create or replace function public.admin_review_proof(pass text, review uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  return (select image from private.review_proofs where review_id = review);
end $$;

-- approve / reject a rent-receipt review; the photo is deleted either way
create or replace function public.admin_decide_review(pass text, review uuid, approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  update public.reviews set status = case when approve then 'published' else 'rejected' end,
                            verified_at = case when approve then now() end
   where id = review and status = 'pending';
  delete from private.review_proofs where review_id = review;
end $$;

-- team checked an older review themselves
create or replace function public.admin_team_verify(pass text, review uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  update public.reviews set proof = 'team', verified_at = now() where id = review and proof is null;
end $$;

grant execute on function public.admin_review_queue(text), public.admin_review_proof(text, uuid),
  public.admin_decide_review(text, uuid, boolean), public.admin_team_verify(text, uuid) to anon, authenticated;

-- dashboard: proof + status in the team's review list
create or replace function public.admin_dashboard(pass text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  return jsonb_build_object(
    'pgs_total',        (select count(*) from public.pgs),
    'pgs_verified',     (select count(*) from public.pgs where verified),
    'reviews',          (select count(*) from public.reviews),
    'resident_reviews', (select count(*) from public.reviews where proof is not null and status = 'published'),
    'pending_reviews',  (select count(*) from public.reviews where status = 'pending'),
    'helped_yes',       (select count(*) from public.feedback where helped),
    'helped_no',        (select count(*) from public.feedback where not helped),
    'visit_requests',   (select count(*) from public.visit_requests),
    'sessions',         (select count(distinct session_id) from public.events),
    'issue_counts',     (select coalesce(jsonb_object_agg(tag, n), '{}'::jsonb) from
                          (select unnest(issues) tag, count(*) n from public.reviews group by 1) t),
    'recent_reviews',   (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from
                          (select r.id, p.name pg, r.name, coalesce(r.email, r.phone) as phone, r.food, r.hygiene,
                                  r.amenities, r.security, r.comment, r.is_resident, r.hidden, r.created_at,
                                  r.proof, r.status, r.anonymous
                           from public.reviews r join public.pgs p on p.id = r.pg_id
                           order by r.created_at desc limit 50) x),
    'visits',           (select coalesce(jsonb_agg(v order by v.created_at desc), '[]'::jsonb) from
                          (select vr.*, p.name pg from public.visit_requests vr join public.pgs p on p.id = vr.pg_id
                           order by vr.created_at desc limit 50) v)
  );
end $$;

select 'verified reviews ready' as status;
