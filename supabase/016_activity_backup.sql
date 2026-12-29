-- SafePlate · customer vs owner activity, and the weekly backup (Dec 2026). Safe to re-run.
-- Customers = students and residents (accounts, reviews, visit requests, reports, photos, PGs they added).
-- Owners    = PG owners (verification requests, cancellations, listing updates, replies to reviews).
-- Nothing new is stored: these read the existing tables. The weekly backup emails two separate files
-- (customers, owners) to the team inbox.

-- ───────────── admin: activity feed for customers or owners ─────────────
create or replace function public.admin_people_activity(pass text, who text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  if who = 'customers' then
    return (select coalesce(jsonb_agg(x order by x.at desc), '[]'::jsonb) from (
      select * from (
        select u.created_at as at, 'account' as kind, u.email as person, 'Signed up' as what, null::text as pg, 'Supabase Auth (accounts)' as stored_in
          from auth.users u where not exists (select 1 from public.owner_leads o where o.email = lower(u.email))
        union all
        select r.created_at, 'review', r.email, 'Wrote a review (' || coalesce(r.proof, 'no proof') || ', ' || r.status || ')', p.name, 'reviews'
          from public.reviews r join public.pgs p on p.id = r.pg_id
        union all
        select v.created_at, 'visit', v.name || ' · ' || v.phone, 'Asked to visit', p.name, 'visit_requests'
          from public.visit_requests v join public.pgs p on p.id = v.pg_id
        union all
        select rr.created_at, 'report', rr.email, 'Reported a review: ' || left(coalesce(rr.reason, ''), 60), p.name, 'review_reports'
          from public.review_reports rr join public.reviews r on r.id = rr.review_id join public.pgs p on p.id = r.pg_id
        union all
        select l.created_at, 'photo', l.email, 'Added a photo', p.name, 'pg_photo_log + photo storage'
          from public.pg_photo_log l join public.pgs p on p.id = l.pg_id
         where not exists (select 1 from public.owner_leads o where o.email = l.email and o.pg_id = l.pg_id and o.status = 'verified')
        union all
        select p.created_at, 'pg', p.added_by, 'Added a PG that was missing', p.name, 'pgs'
          from public.pgs p where p.source = 'resident'
      ) a order by at desc limit 300) x);
  elsif who = 'owners' then
    return (select coalesce(jsonb_agg(x order by x.at desc), '[]'::jsonb) from (
      select * from (
        select o.created_at as at, 'request' as kind, o.email || ' · ' || o.owner_name || ' · ' || o.phone as person,
               'Asked for verification' as what, o.pg_name as pg, 'owner_leads' as stored_in
          from public.owner_leads o
        union all
        select o.updated_at, 'status', o.email, case o.status when 'cancelled' then 'Cancelled the request' else 'Now: ' || o.status end, o.pg_name, 'owner_leads'
          from public.owner_leads o where o.status <> 'new'
        union all
        select g.at, 'listing', g.email, 'Updated listing: ' || left(coalesce(g.detail::text, ''), 80), p.name, 'pgs (logged in admin_log)'
          from private.admin_log g left join public.pgs p on p.id::text = g.target where g.action = 'owner updated listing'
        union all
        select rr.updated_at, 'reply', rr.email, case when rr.hidden then 'Replied to a review (hidden by team)' else 'Replied to a review' end, p.name, 'review_replies'
          from public.review_replies rr join public.pgs p on p.id = rr.pg_id
        union all
        select l.created_at, 'photo', l.email, 'Added a photo to own PG', p.name, 'pg_photo_log + photo storage'
          from public.pg_photo_log l join public.pgs p on p.id = l.pg_id
         where exists (select 1 from public.owner_leads o where o.email = l.email and o.pg_id = l.pg_id and o.status = 'verified')
      ) a order by at desc limit 300) x);
  end if;
  raise exception 'Choose customers or owners';
end $$;
revoke all on function public.admin_people_activity(text, text) from public, anon;
grant execute on function public.admin_people_activity(text, text) to authenticated;

-- ───────────── weekly backup: customers and owners as separate sets ─────────────
-- Called by the GitHub backup job with the scraper key (the same key as the scraper and the email job).
-- Rent-receipt photos are never included (they are deleted after the team decides).
create or replace function public.backup_export(k text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_scraper(k);
  return jsonb_build_object(
    'customers', jsonb_build_object(
      'accounts', (select coalesce(jsonb_agg(x order by x.joined), '[]'::jsonb) from (
        select u.email, u.created_at as joined, u.last_sign_in_at as last_seen,
               (select count(*) from public.reviews r where lower(r.email) = lower(u.email)) as reviews,
               exists (select 1 from public.owner_leads o where o.email = lower(u.email)) as also_owner
          from auth.users u) x),
      'reviews', (select coalesce(jsonb_agg(x order by x.created_at), '[]'::jsonb) from (
        select r.created_at, p.name as pg, p.sector, r.email, r.name, r.anonymous, r.proof, r.status, r.hidden,
               r.food, r.hygiene, r.amenities, r.security, array_to_string(r.issues, '; ') as tags, r.comment,
               r.moved_in, r.still_living, array_to_string(r.photos, ' ') as photos
          from public.reviews r join public.pgs p on p.id = r.pg_id) x),
      'visit_requests', (select coalesce(jsonb_agg(x order by x.created_at), '[]'::jsonb) from (
        select v.created_at, p.name as pg, v.name, v.phone, v.move_in, v.message, v.status
          from public.visit_requests v join public.pgs p on p.id = v.pg_id) x),
      'review_reports', (select coalesce(jsonb_agg(x order by x.created_at), '[]'::jsonb) from (
        select rr.created_at, p.name as pg, rr.email, rr.reason, r.comment as review
          from public.review_reports rr join public.reviews r on r.id = rr.review_id join public.pgs p on p.id = r.pg_id) x),
      'photos_added', (select coalesce(jsonb_agg(x order by x.created_at), '[]'::jsonb) from (
        select l.created_at, p.name as pg, l.email, l.url from public.pg_photo_log l join public.pgs p on p.id = l.pg_id) x),
      'pgs_added', (select coalesce(jsonb_agg(x order by x.created_at), '[]'::jsonb) from (
        select created_at, name, address, sector, added_by from public.pgs where source = 'resident') x),
      'feedback', (select coalesce(jsonb_agg(x order by x.created_at), '[]'::jsonb) from (
        select f.created_at, p.name as pg, f.helped, f.reason from public.feedback f left join public.pgs p on p.id = f.pg_id) x)),
    'owners', jsonb_build_object(
      'owner_requests', (select coalesce(jsonb_agg(x order by x.created_at), '[]'::jsonb) from (
        select o.created_at, o.updated_at, o.status, o.pg_name, o.area, o.owner_name, o.phone, o.email, o.visit_time,
               o.rent_min, o.rent_max, o.gender, o.meals, array_to_string(o.amenities, '; ') as amenities,
               array_to_string(o.photos, ' ') as photos, o.message, p.name as linked_pg, p.verified as pg_verified
          from public.owner_leads o left join public.pgs p on p.id = o.pg_id) x),
      'owner_replies', (select coalesce(jsonb_agg(x order by x.created_at), '[]'::jsonb) from (
        select rr.created_at, rr.updated_at, p.name as pg, rr.email, rr.body as reply, rr.hidden, r.comment as review
          from public.review_replies rr join public.pgs p on p.id = rr.pg_id join public.reviews r on r.id = rr.review_id) x),
      'listing_changes', (select coalesce(jsonb_agg(x order by x.at), '[]'::jsonb) from (
        select g.at, g.email, p.name as pg, g.detail::text as changes
          from private.admin_log g left join public.pgs p on p.id::text = g.target where g.action = 'owner updated listing') x),
      'verified_listings', (select coalesce(jsonb_agg(x order by x.name), '[]'::jsonb) from (
        select p.name, p.sector, p.rent_min, p.rent_max, p.beds_free, p.free_from, p.owner_updated_at, p.verified_at,
               (select o.email from public.owner_leads o where o.pg_id = p.id and o.status = 'verified' limit 1) as owner_email
          from public.pgs p where p.verified) x)));
end $$;
revoke all on function public.backup_export(text) from public;
grant execute on function public.backup_export(text) to anon, authenticated;

select 'activity and backup ready' as status;
