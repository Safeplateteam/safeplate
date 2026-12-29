-- SafePlate · owner trust features (Dec 2026). Safe to re-run.
--  1. Ownership proof: a request can only become "Verified" after the team ticks
--     "Owner / lease proof checked" on the PG's visit checklist.
--  2+3. Emails: owners hear about every status change; the team hears about every new or cancelled
--     request. Emails wait in private.outbox; a GitHub job sends them every 10 minutes.
--  4. Verified owners can update rent, free beds and photos of their own PG.
--  5. Verified owners can post one public reply under each review (the team can hide it).

-- ───────────── 1. ownership proof before "Verified" ─────────────
create or replace function private.owner_proof_ok(lead_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare r record;
begin
  select o.pg_id, p.verified, coalesce((p.audit_checklist->>'owner_proof')::boolean, false) as proof into r
    from public.owner_leads o left join public.pgs p on p.id = o.pg_id where o.id = lead_id;
  if not found then return 'Request not found'; end if;
  if r.pg_id is null then return 'Link this request to a PG first: press "Audit & verify listing".'; end if;
  if not coalesce(r.verified, false) then return 'Verify the PG listing first (tick "Verified" in the listing editor).'; end if;
  if not r.proof then return 'Tick "Owner / lease proof checked" in the PG''s visit checklist first (electricity bill, rent agreement or ID).'; end if;
  return null;
end $$;

create or replace function public.admin_set_owner_lead(pass text, lead_id uuid, new_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare why text;
begin
  perform private.check_admin(pass);
  if new_status = 'verified' then
    why := private.owner_proof_ok(lead_id);
    if why is not null then raise exception '%', why; end if;
  end if;
  update public.owner_leads set status = new_status, updated_at = now() where id = lead_id;
end $$;

-- after the team saves the PG listing: link it; mark the request verified only with ownership proof
create or replace function public.admin_link_owner_lead(pass text, lead_id uuid, pg uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  update public.owner_leads o set pg_id = pg, updated_at = now() where o.id = lead_id;
  if private.owner_proof_ok(lead_id) is null then
    update public.owner_leads set status = 'verified', updated_at = now() where id = lead_id and status <> 'verified';
  end if;
end $$;
revoke all on function public.admin_set_owner_lead(text, uuid, text), public.admin_link_owner_lead(text, uuid, uuid) from public, anon;
grant execute on function public.admin_set_owner_lead(text, uuid, text), public.admin_link_owner_lead(text, uuid, uuid) to authenticated;

-- ───────────── 2+3. emails ─────────────
create table if not exists private.outbox (
  id         bigint generated always as identity primary key,
  to_email   text not null,
  subject    text not null,
  body       text not null,
  kind       text,
  created_at timestamptz not null default now(),
  tries      int not null default 0,
  tried_at   timestamptz,
  sent_at    timestamptz,
  last_error text
);
create index if not exists outbox_unsent on private.outbox (created_at) where sent_at is null;

create or replace function private.queue_mail(to_email text, subject text, body text, kind text) returns void
language sql security definer set search_path = '' as $$
  insert into private.outbox (to_email, subject, body, kind)
  select lower(to_email), left(subject, 150), body, kind where coalesce(to_email, '') like '%@%';
$$;

create or replace function private.owner_lead_mail() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  site text := 'https://safeplateteam.github.io/safeplate/';
  pg   text := coalesce(new.pg_name, 'your PG');
  hi   text := 'Hi ' || coalesce(nullif(split_part(trim(new.owner_name), ' ', 1), ''), 'there') || E',\n\n';
  sign text := E'\n\nTeam SafePlate\n' || site;
  team text;
begin
  if tg_op = 'INSERT' then
    for team in select email from private.admins loop
      perform private.queue_mail(team, 'New owner request: ' || pg,
        'A PG owner asked for a verification visit.' || E'\n\n' ||
        'PG: ' || pg || coalesce(' (' || new.area || ')', '') || E'\n' ||
        'Owner: ' || coalesce(new.owner_name, '') || ' · ' || coalesce(new.phone, '') || E'\n' ||
        'Best time: ' || coalesce(new.visit_time, 'any time') || E'\n' ||
        case when new.pg_id is not null then E'Claims an existing listing.\n' else E'New PG (not on SafePlate yet).\n' end ||
        E'\nPlease call within 2 days. Open admin: ' || site || 'admin/#/', 'team_new');
    end loop;
    perform private.queue_mail(new.email, 'We got your request for ' || pg,
      hi || 'Thank you for asking SafePlate to verify ' || pg || '. Our team will call you within 2 days ' ||
      'to fix a visit time (you chose: ' || coalesce(new.visit_time, 'any time') || ').' || E'\n\n' ||
      'You can follow every step in "My PG": ' || site || '#/my-pg' || E'\n' ||
      'What verification means: ' || site || '#/verification' || sign, 'owner_new');
    return new;
  end if;

  if new.status is not distinct from old.status then return new; end if;
  if new.status = 'cancelled' then
    for team in select email from private.admins loop
      perform private.queue_mail(team, 'Owner cancelled: ' || pg,
        coalesce(new.owner_name, 'The owner') || ' (' || coalesce(new.phone, '') || ') cancelled the verification request for ' || pg || '.' ||
        E'\nNo visit needed. Open admin: ' || site || 'admin/#/', 'team_cancel');
    end loop;
  elsif new.status = 'contacted' then
    perform private.queue_mail(new.email, pg || ': we spoke with you',
      hi || 'Thanks for speaking with the SafePlate team about ' || pg || '. Next step: our verification visit.' || E'\n\n' ||
      'Follow the progress in "My PG": ' || site || '#/my-pg' || sign, 'owner_status');
  elsif new.status = 'visit_scheduled' then
    perform private.queue_mail(new.email, pg || ': visit scheduled',
      hi || 'Our verification visit to ' || pg || E' is scheduled. Please keep these ready:\n\n' ||
      E'• Proof that you own or manage the PG: electricity bill, rent/lease agreement or ID\n' ||
      E'• Kitchen and washrooms open for a quick look\n' ||
      E'• RO service and pest-control dates, if you have them\n' ||
      E'• CCTV and power backup working\n\n' ||
      'What we check and what the badge means: ' || site || '#/verification' || sign, 'owner_status');
  elsif new.status = 'verified' then
    perform private.queue_mail(new.email, pg || ' is now Verified by SafePlate',
      hi || 'Congratulations! ' || pg || ' now shows the "Verified by SafePlate" badge and appears first in search.' || E'\n\n' ||
      E'From "My PG" you can now:\n• update rent and free beds\n• add photos\n• reply to resident reviews\n\n' ||
      site || '#/my-pg' || E'\n\nWe re-check verified PGs every 3 months. Details: ' || site || '#/verification' || sign, 'owner_status');
  elsif new.status = 'rejected' then
    perform private.queue_mail(new.email, 'About your request for ' || pg,
      hi || 'Thank you for your interest in SafePlate. We could not verify ' || pg || ' this time. ' ||
      'If you think this is a mistake, or things have changed, just reply to this email or register again from the app.' || sign, 'owner_status');
  end if;
  return new;
end $$;
drop trigger if exists owner_lead_mail on public.owner_leads;
create trigger owner_lead_mail after insert or update of status on public.owner_leads
  for each row execute function private.owner_lead_mail();

-- the sending job (GitHub Actions) takes a batch with the scraper key, then reports back
create or replace function public.mailer_take(k text, n int default 20) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare out jsonb;
begin
  perform private.check_scraper(k);
  delete from private.outbox where sent_at < now() - interval '30 days' or (tries >= 5 and created_at < now() - interval '30 days');
  with b as (
    select id from private.outbox
     where sent_at is null and tries < 5 and (tried_at is null or tried_at < now() - interval '9 minutes')
     order by id limit least(greatest(coalesce(n, 20), 1), 50) for update skip locked),
  u as (update private.outbox o set tries = o.tries + 1, tried_at = now() from b where o.id = b.id
        returning o.id, o.to_email, o.subject, o.body)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'to', to_email, 'subject', subject, 'body', body) order by id), '[]'::jsonb)
    into out from u;
  return out;
end $$;
create or replace function public.mailer_done(k text, sent bigint[], failed jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_scraper(k);
  update private.outbox set sent_at = now(), last_error = null where id = any(coalesce(sent, '{}'));
  update private.outbox o set last_error = left(f.value, 300)
    from jsonb_each_text(coalesce(failed, '{}'::jsonb)) f where o.id = f.key::bigint;
end $$;
revoke all on function public.mailer_take(text, int), public.mailer_done(text, bigint[], jsonb) from public;
grant execute on function public.mailer_take(text, int), public.mailer_done(text, bigint[], jsonb) to anon, authenticated;

create or replace function public.admin_outbox(pass text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  return (select coalesce(jsonb_agg(x order by x.id desc), '[]'::jsonb) from (
    select id, to_email, subject, kind, created_at, tries, sent_at, last_error from private.outbox order by id desc limit 100) x);
end $$;
revoke all on function public.admin_outbox(text) from public, anon;
grant execute on function public.admin_outbox(text) to authenticated;

-- ───────────── 4. verified owners update their listing ─────────────
alter table public.pgs add column if not exists beds_free int;
alter table public.pgs add column if not exists free_from date;
alter table public.pgs add column if not exists owner_updated_at timestamptz;
do $$ begin
  alter table public.pgs add constraint pgs_beds_free check (beds_free is null or beds_free between 0 and 500);
exception when duplicate_object then null; end $$;
grant select (beds_free, free_from, owner_updated_at) on public.pgs to anon, authenticated;

create or replace function private.my_verified_pg(pg uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.owner_leads o
                  where o.pg_id = pg and o.status = 'verified' and o.email = private.me())
$$;

create or replace function public.owner_update_pg(pg uuid, changes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  em   text := private.me();
  lo   int;  hi int;  bf int;  ff date;
  cur  text[];
  mine text[];
  add  text[];
  del  text[];
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  if not private.my_verified_pg(pg) then raise exception 'Only the verified owner of this PG can update it.'; end if;
  if not private.allow('owner_edit', em, 30, interval '1 day') then raise exception 'Too many updates today. Please try tomorrow.'; end if;
  begin
    lo := nullif(changes->>'rent_min', '')::int; hi := nullif(changes->>'rent_max', '')::int;
    bf := nullif(changes->>'beds_free', '')::int; ff := nullif(changes->>'free_from', '')::date;
  exception when others then raise exception 'Please check the numbers you entered.';
  end;
  if (lo is not null and lo not between 1000 and 100000) or (hi is not null and hi not between 1000 and 100000) then
    raise exception 'Rent should be between ₹1,000 and ₹1,00,000 per month.'; end if;
  if lo is not null and hi is not null and lo > hi then raise exception '"Rent from" is more than "Rent up to".'; end if;
  if bf is not null and bf not between 0 and 500 then raise exception 'Please check the number of free beds.'; end if;
  if ff is not null and ff not between current_date - 31 and current_date + 180 then raise exception 'Pick a date within the next 6 months.'; end if;

  select photos into cur from public.pgs where id = pg;
  select coalesce(array_agg(url), '{}') into mine from public.pg_photo_log
   where pg_id = pg and private.email_key(email) = private.email_key(em);
  -- owners remove only photos they added; add up to 10 photos in total
  select coalesce(array_agg(u), '{}') into del from unnest(private.arr(changes->'remove_photos')) u where u = any(mine);
  select coalesce(array_agg(u), '{}') into add from (
    select u from unnest(private.own_photos(changes->'add_photos', 10)) u
     where not (u = any(coalesce(cur, '{}'))) limit greatest(0, 10 - (coalesce(cardinality(cur), 0) - cardinality(del)))) x;

  update public.pgs set
    rent_min = case when changes ? 'rent_min' then lo else rent_min end,
    rent_max = case when changes ? 'rent_max' then coalesce(hi, lo) else rent_max end,
    beds_free = case when changes ? 'beds_free' then bf else beds_free end,
    free_from = case when changes ? 'free_from' then ff else free_from end,
    photos = array(select u from unnest(coalesce(photos, '{}')) u where not (u = any(del))) || add,
    owner_updated_at = now()
  where id = pg;
  delete from public.pg_photo_log where pg_id = pg and url = any(del);
  insert into public.pg_photo_log (pg_id, url, email) select pg, u, em from unnest(add) u;
  insert into private.admin_log (email, action, target, detail)
  values (em, 'owner updated listing', pg::text, jsonb_strip_nulls(jsonb_build_object(
    'rent_min', lo, 'rent_max', hi, 'beds_free', bf, 'free_from', ff,
    'photos_added', nullif(cardinality(add), 0), 'photos_removed', nullif(cardinality(del), 0))));
end $$;
revoke all on function public.owner_update_pg(uuid, jsonb) from public, anon;
grant execute on function public.owner_update_pg(uuid, jsonb) to authenticated;

-- "My PG" also returns the listing of verified PGs, for the edit form
create or replace function public.owner_my_leads() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare em text := private.me();
begin
  if auth.uid() is null or em is null then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select o.id, o.pg_name, o.status, o.created_at, o.updated_at, o.pg_id, o.visit_time,
           p.verified as pg_verified, (o.rent_min is not null or cardinality(o.photos) > 0) as has_details,
           case when o.status = 'verified' and p.id is not null then jsonb_build_object(
             'rent_min', p.rent_min, 'rent_max', p.rent_max, 'beds_free', p.beds_free, 'free_from', p.free_from,
             'owner_updated_at', p.owner_updated_at, 'photos', p.photos,
             'my_photos', (select coalesce(jsonb_agg(l.url), '[]'::jsonb) from public.pg_photo_log l
                            where l.pg_id = p.id and private.email_key(l.email) = private.email_key(em))) end as listing
    from public.owner_leads o left join public.pgs p on p.id = o.pg_id
    where o.email = em and o.status <> 'cancelled') x);
end $$;
revoke all on function public.owner_my_leads() from public, anon;
grant execute on function public.owner_my_leads() to authenticated;

-- ───────────── 5. owner replies to reviews ─────────────
create table if not exists public.review_replies (
  review_id  uuid primary key references public.reviews(id) on delete cascade,
  pg_id      uuid not null references public.pgs(id) on delete cascade,
  email      text not null,
  body       text not null check (char_length(body) between 2 and 500),
  hidden     boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.review_replies enable row level security;
revoke all on public.review_replies from anon, authenticated;

create or replace function public.owner_reply(review uuid, body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  em  text := private.me();
  pid uuid;
  b   text := trim(regexp_replace(coalesce(body, ''), '[\x01-\x09\x0B-\x1F\x7F]', '', 'g'));
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  select r.pg_id into pid from public.reviews r where r.id = review and r.status = 'published' and not r.hidden;
  if pid is null then raise exception 'Review not found'; end if;
  if not private.my_verified_pg(pid) then raise exception 'Only the verified owner of this PG can reply.'; end if;
  if not private.allow('owner_reply', em, 20, interval '1 day') then raise exception 'Too many replies today. Please try tomorrow.'; end if;
  if b = '' then delete from public.review_replies where review_id = review; return; end if;
  if char_length(b) < 2 or char_length(b) > 500 then raise exception 'Replies can be up to 500 characters.'; end if;
  insert into public.review_replies (review_id, pg_id, email, body) values (review, pid, em, b)
  on conflict (review_id) do update set body = excluded.body, email = excluded.email, updated_at = now();
end $$;
revoke all on function public.owner_reply(uuid, text) from public, anon;
grant execute on function public.owner_reply(uuid, text) to authenticated;

-- public reviews now carry the owner's reply (new columns at the end)
create or replace view public.reviews_public as
  select r.id, r.pg_id,
         case when r.anonymous then null else r.name end as name,
         r.food, r.hygiene, r.amenities, r.security, r.issues, r.comment,
         r.photos, r.months_stayed, r.is_resident, r.created_at, r.phone_verified,
         (r.phone_verified or r.email is not null) as verified,
         r.proof, r.anonymous, r.moved_in, r.still_living,
         rr.body as owner_reply, rr.updated_at as owner_reply_at
  from public.reviews r
  left join public.review_replies rr on rr.review_id = r.id and not rr.hidden
  where r.hidden = false and r.status = 'published';
grant select on public.reviews_public to anon, authenticated;

create or replace function public.admin_replies(pass text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  return (select coalesce(jsonb_agg(x order by x.updated_at desc), '[]'::jsonb) from (
    select rr.review_id, rr.body, rr.hidden, rr.email, rr.updated_at, p.name as pg, r.comment as review
      from public.review_replies rr join public.pgs p on p.id = rr.pg_id join public.reviews r on r.id = rr.review_id
     order by rr.updated_at desc limit 100) x);
end $$;
create or replace function public.admin_set_reply_hidden(pass text, review uuid, hide boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  update public.review_replies set hidden = hide where review_id = review;
end $$;
revoke all on function public.admin_replies(text), public.admin_set_reply_hidden(text, uuid, boolean) from public, anon;
grant execute on function public.admin_replies(text), public.admin_set_reply_hidden(text, uuid, boolean) to authenticated;
drop trigger if exists audit_review_replies on public.review_replies;
create trigger audit_review_replies after insert or update or delete on public.review_replies
  for each row execute function private.audit();

-- deleting a person on request also removes their replies and queued emails
create or replace function public.admin_delete_person(pass text, who text, confirm text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare em text := lower(trim(who)); n_rev int; n_own int; n_rep int; n_ph int; n_rr int;
begin
  perform private.check_admin(pass);
  if em is null or em = '' or lower(trim(confirm)) <> em then raise exception 'Type the email again to confirm'; end if;
  if exists (select 1 from private.admins where email = em) then raise exception 'Remove admin access before deleting a team account'; end if;
  delete from public.review_replies where email = em; get diagnostics n_rr = row_count;
  delete from public.reviews where lower(email) = em; get diagnostics n_rev = row_count;
  delete from public.owner_leads where email = em; get diagnostics n_own = row_count;
  delete from public.review_reports where email = em; get diagnostics n_rep = row_count;
  delete from public.pg_photo_log where email = em; get diagnostics n_ph = row_count;
  delete from private.outbox where to_email = em;
  update public.pgs set added_by = null where added_by = em;
  delete from auth.users where lower(email) = em;
  insert into private.admin_log (email, action, target, detail)
  values (private.jwt_email(), 'deleted person data', em,
          jsonb_build_object('reviews', n_rev, 'owner_requests', n_own, 'reports', n_rep, 'photo_logs', n_ph, 'replies', n_rr));
  return jsonb_build_object('reviews', n_rev, 'owner_requests', n_own, 'reports', n_rep, 'photo_logs', n_ph, 'replies', n_rr);
end $$;
revoke all on function public.admin_delete_person(text, text, text) from public, anon;
grant execute on function public.admin_delete_person(text, text, text) to authenticated;

select 'owner trust ready' as status;
