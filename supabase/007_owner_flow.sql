-- SafePlate · owner flow v2: claim an existing listing, 2-step details, status tracking, demand stats, funnel.
-- Safe to re-run.

-- ───────────── richer owner requests ─────────────
alter table public.owner_leads add column if not exists pg_id      uuid references public.pgs(id) on delete set null;
alter table public.owner_leads add column if not exists email      text;
alter table public.owner_leads add column if not exists visit_time text;
alter table public.owner_leads add column if not exists rent_min   int;
alter table public.owner_leads add column if not exists rent_max   int;
alter table public.owner_leads add column if not exists gender     text;
alter table public.owner_leads add column if not exists meals      text;
alter table public.owner_leads add column if not exists amenities  text[] default '{}';
alter table public.owner_leads add column if not exists photos     text[] default '{}';
alter table public.owner_leads add column if not exists updated_at timestamptz default now();

-- progress steps shown to the owner: new → contacted → visit_scheduled → verified (or rejected)
alter table public.owner_leads drop constraint if exists owner_leads_status_check;
update public.owner_leads set status = 'verified' where status = 'onboarded';
alter table public.owner_leads add constraint owner_leads_status_check
  check (status in ('new','contacted','visit_scheduled','verified','rejected'));

-- owners now submit through owner_submit() only (signed in with their email)
drop policy if exists "submit owner lead" on public.owner_leads;
revoke all on public.owner_leads from anon, authenticated;

-- create (no id) or update their own request (with id). Email always comes from the session.
create or replace function public.owner_submit(lead jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare em text := lower(auth.jwt()->>'email'); lid uuid := nullif(lead->>'id', '')::uuid; ph text;
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  ph := right(regexp_replace(coalesce(lead->>'phone', ''), '\D', '', 'g'), 10);
  if lid is null then
    insert into public.owner_leads (owner_name, phone, pg_name, area, beds, message, pg_id, email, visit_time)
    values (trim(lead->>'owner_name'), ph, trim(lead->>'pg_name'), nullif(trim(lead->>'area'), ''),
            nullif(lead->>'beds', '')::int, nullif(trim(lead->>'message'), ''),
            nullif(lead->>'pg_id', '')::uuid, em, nullif(lead->>'visit_time', ''))
    returning id into lid;
  else
    update public.owner_leads set
      rent_min  = coalesce(nullif(lead->>'rent_min', '')::int, rent_min),
      rent_max  = coalesce(nullif(lead->>'rent_max', '')::int, rent_max),
      gender    = coalesce(nullif(lead->>'gender', ''), gender),
      meals     = coalesce(nullif(lead->>'meals', ''), meals),
      beds      = coalesce(nullif(lead->>'beds', '')::int, beds),
      amenities = case when lead ? 'amenities' then private.arr(lead->'amenities') else amenities end,
      photos    = case when lead ? 'photos' then (private.arr(lead->'photos'))[1:8] else photos end,
      message   = coalesce(nullif(trim(lead->>'message'), ''), message),
      updated_at = now()
    where id = lid and email = em;
    if not found then raise exception 'Request not found'; end if;
  end if;
  return lid;
end $$;

-- the signed-in owner's own requests, with progress
create or replace function public.owner_my_leads() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare em text := lower(auth.jwt()->>'email');
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select o.id, o.pg_name, o.status, o.created_at, o.updated_at, o.pg_id, o.visit_time,
           p.verified as pg_verified, (o.rent_min is not null or cardinality(o.photos) > 0) as has_details
    from public.owner_leads o left join public.pgs p on p.id = o.pg_id
    where o.email = em) x);
end $$;

-- demand in an owner's area (last 7 days): PG views + visit requests in that sector
create or replace function public.area_demand(sec text) returns jsonb
language sql security definer set search_path = '' stable as $$
  select jsonb_build_object(
    'views', (select count(*) from public.events e join public.pgs p on p.id = e.pg_id
              where e.event = 'view_pg' and p.sector = sec and e.created_at > now() - interval '7 days'),
    'visits', (select count(*) from public.visit_requests v join public.pgs p on p.id = v.pg_id
               where p.sector = sec and v.created_at > now() - interval '7 days'),
    'pgs', (select count(*) from public.pgs where sector = sec));
$$;

grant execute on function public.owner_submit(jsonb), public.owner_my_leads(), public.area_demand(text) to anon, authenticated;

-- ───────────── team side ─────────────
create or replace function public.admin_owner_leads(pass text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  return (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select o.*, p.name as claimed_name, p.verified as pg_verified
    from public.owner_leads o left join public.pgs p on p.id = o.pg_id) x);
end $$;

create or replace function public.admin_set_owner_lead(pass text, lead_id uuid, new_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  update public.owner_leads set status = new_status, updated_at = now() where id = lead_id;
end $$;

-- after the team saves the PG listing for a request: link it (and mark verified if the PG is verified)
create or replace function public.admin_link_owner_lead(pass text, lead_id uuid, pg uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  update public.owner_leads o set pg_id = pg, updated_at = now(),
         status = case when (select verified from public.pgs where id = pg) then 'verified' else o.status end
   where o.id = lead_id;
end $$;
grant execute on function public.admin_owner_leads(text), public.admin_set_owner_lead(text, uuid, text),
  public.admin_link_owner_lead(text, uuid, uuid) to anon, authenticated;

-- owner funnel for the dashboard (unique sessions per step)
create or replace function public.admin_owner_funnel(pass text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  return jsonb_build_object(
    'clicked',   (select count(distinct session_id) from public.events where event in ('owner_cta', 'owner_open')),
    'started',   (select count(distinct session_id) from public.events where event = 'owner_form_start'),
    'submitted', (select count(*) from public.owner_leads),
    'details',   (select count(*) from public.owner_leads where rent_min is not null or cardinality(photos) > 0),
    'verified',  (select count(*) from public.owner_leads where status = 'verified'));
end $$;
grant execute on function public.admin_owner_funnel(text) to anon, authenticated;

-- owners can upload photos of their PG (folder owners/)
drop policy if exists "anyone upload review photos" on storage.objects;
create policy "anyone upload review photos" on storage.objects for insert
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] in ('reviews', 'owners'));

select 'owner flow ready' as status;
