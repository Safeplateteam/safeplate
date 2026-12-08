-- SafePlate · stronger admin. Safe to re-run.
-- 1. Two locks: signed in with an approved team email (email code) + the team passphrase.
-- 2. Lockout: 5 wrong passphrases in 15 minutes locks that email out for 15 minutes.
-- 3. Admin sessions: a correct login gives a 12-hour session key; every admin action needs it
--    (the passphrase itself is no longer sent with each action, so it can't be brute-forced there).
-- 4. Activity log: every change the team makes is recorded (who, what, when).
-- 5. Users: look up a person by email/phone, see their data, delete it on request.
-- 6. Export + dashboard stats.

create table if not exists private.admins (
  email    text primary key,
  role     text not null default 'admin',
  added_at timestamptz not null default now()
);
insert into private.admins (email) values ('safeplateindia.team@gmail.com') on conflict do nothing;

create table if not exists private.admin_attempts (
  id    bigint generated always as identity primary key,
  email text not null,
  ok    boolean not null,
  at    timestamptz not null default now()
);
create table if not exists private.admin_sessions (
  token      uuid primary key default gen_random_uuid(),
  email      text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '12 hours'
);
create table if not exists private.admin_log (
  id     bigint generated always as identity primary key,
  email  text,
  action text not null,
  target text,
  detail jsonb,
  at     timestamptz not null default now()
);
create index if not exists admin_log_at on private.admin_log (at desc);

create or replace function private.jwt_email() returns text
language sql stable set search_path = '' as $$ select lower(nullif(auth.jwt()->>'email', '')) $$;

-- step 1: passphrase check with lockout → session key (never raises, so failed tries are recorded)
create or replace function public.admin_login(pass text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare em text := private.jwt_email(); fails int; tok uuid;
begin
  if auth.uid() is null or em is null then return jsonb_build_object('error', 'Sign in with your team email first'); end if;
  if not exists (select 1 from private.admins where email = em) then
    insert into private.admin_log (email, action) values (em, 'admin login refused: not a team email');
    return jsonb_build_object('error', 'This email is not a SafePlate admin');
  end if;
  select count(*) into fails from private.admin_attempts where email = em and not ok and at > now() - interval '15 minutes';
  if fails >= 5 then return jsonb_build_object('error', 'Too many wrong tries. Admin is locked for 15 minutes.'); end if;
  if pass is null or pass <> (select value from private.settings where key = 'admin_passphrase') then
    perform pg_sleep(1);
    insert into private.admin_attempts (email, ok) values (em, false);
    return jsonb_build_object('error', format('Wrong passphrase. %s tries left.', 4 - fails));
  end if;
  insert into private.admin_attempts (email, ok) values (em, true);
  delete from private.admin_sessions where expires_at < now();
  insert into private.admin_sessions (email) values (em) returning token into tok;
  insert into private.admin_log (email, action) values (em, 'admin login');
  return jsonb_build_object('token', tok, 'email', em, 'expires_at', now() + interval '12 hours');
end $$;
revoke all on function public.admin_login(text) from public, anon;
grant execute on function public.admin_login(text) to authenticated;

create or replace function public.admin_logout(pass text) returns void
language sql security definer set search_path = '' as $$
  delete from private.admin_sessions where token::text = pass and email = private.jwt_email();
$$;
grant execute on function public.admin_logout(text) to authenticated;

-- every admin function calls this with the session key (the parameter is still called "pass")
create or replace function private.check_admin(pass text) returns void
language plpgsql security definer set search_path = '' as $$
declare em text := private.jwt_email(); ok boolean;
begin
  begin
    select true into ok from private.admin_sessions s join private.admins a on a.email = s.email
     where s.token = pass::uuid and s.email = em and s.expires_at > now();
  exception when others then ok := null;
  end;
  if ok is null then raise exception 'Admin session expired. Please sign in to admin again.'; end if;
  perform set_config('safeplate.admin', em, true);   -- for the activity log triggers below
end $$;

-- ───────── activity log: record every change made through an admin action ─────────
create or replace function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who text := nullif(current_setting('safeplate.admin', true), ''); d jsonb; o jsonb; n jsonb; row_id text;
begin
  if who is null then return coalesce(new, old); end if;   -- not an admin action (users, scraper)
  if tg_op = 'DELETE' then
    o := to_jsonb(old); row_id := o->>'id'
    ; d := jsonb_strip_nulls(jsonb_build_object('name', coalesce(o->>'name', o->>'pg_name'), 'email', o->>'email'));
  elsif tg_op = 'INSERT' then
    n := to_jsonb(new); row_id := n->>'id'; d := jsonb_strip_nulls(jsonb_build_object('name', coalesce(n->>'name', n->>'pg_name')));
  else
    o := to_jsonb(old); n := to_jsonb(new); row_id := n->>'id';
    select jsonb_object_agg(k, case when length(v::text) > 160 then to_jsonb(left(v::text, 160) || '…') else v end) into d
      from jsonb_each(n) as e(k, v) where o->k is distinct from v and k not in ('updated_at', 'last_seen_at');
    if d is null then return new; end if;
    d := d || jsonb_strip_nulls(jsonb_build_object('_name', coalesce(n->>'name', n->>'pg_name')));
  end if;
  insert into private.admin_log (email, action, target, detail) values (who, lower(tg_op) || ' ' || tg_table_name, row_id, d);
  return coalesce(new, old);
end $$;

do $$ declare t text; begin
  foreach t in array array['pgs', 'reviews', 'owner_leads', 'scrape_areas', 'visit_requests'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s for each row execute function private.audit()', t);
  end loop;
end $$;

create or replace function public.admin_activity(pass text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  return (select coalesce(jsonb_agg(x order by x.at desc), '[]'::jsonb) from
          (select id, email, action, target, detail, at from private.admin_log order by at desc limit 300) x);
end $$;

-- ───────── people: search, see their data, delete on request ─────────
create or replace function public.admin_users(pass text, q text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t text := lower(trim(coalesce(q, '')));
begin
  perform private.check_admin(pass);
  return (select coalesce(jsonb_agg(x order by x.last_seen desc nulls last), '[]'::jsonb) from (
    select u.email, u.created_at as joined, u.last_sign_in_at as last_seen,
           (select count(*) from public.reviews r where lower(r.email) = lower(u.email)) as reviews,
           (select count(*) from public.owner_leads o where o.email = lower(u.email)) as owner_requests,
           exists (select 1 from private.admins a where a.email = lower(u.email)) as is_admin
    from auth.users u
    where t = '' or lower(u.email) like '%' || t || '%'
    order by u.last_sign_in_at desc nulls last limit 100) x);
end $$;

create or replace function public.admin_user_data(pass text, who text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare em text := lower(trim(who));
begin
  perform private.check_admin(pass);
  insert into private.admin_log (email, action, target) values (private.jwt_email(), 'viewed person data', em);
  return jsonb_build_object(
    'account', (select jsonb_build_object('email', email, 'joined', created_at, 'last_seen', last_sign_in_at) from auth.users where lower(email) = em),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'pg', p.name, 'created_at', r.created_at, 'proof', r.proof, 'status', r.status, 'anonymous', r.anonymous, 'hidden', r.hidden, 'comment', r.comment)), '[]'::jsonb)
                from public.reviews r join public.pgs p on p.id = r.pg_id where lower(r.email) = em),
    'owner_requests', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'pg_name', pg_name, 'phone', phone, 'status', status, 'created_at', created_at)), '[]'::jsonb) from public.owner_leads where email = em),
    'reports', (select count(*) from public.review_reports where email = em),
    'photos_added', (select count(*) from public.pg_photo_log where email = em),
    'pgs_added', (select coalesce(jsonb_agg(name), '[]'::jsonb) from public.pgs where added_by = em));
end $$;

-- delete everything linked to an email (needs the email typed again to confirm)
create or replace function public.admin_delete_person(pass text, who text, confirm text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare em text := lower(trim(who)); n_rev int; n_own int; n_rep int; n_ph int;
begin
  perform private.check_admin(pass);
  if em is null or em = '' or lower(trim(confirm)) <> em then raise exception 'Type the email again to confirm'; end if;
  if exists (select 1 from private.admins where email = em) then raise exception 'Remove admin access before deleting a team account'; end if;
  delete from public.reviews where lower(email) = em; get diagnostics n_rev = row_count;
  delete from public.owner_leads where email = em; get diagnostics n_own = row_count;
  delete from public.review_reports where email = em; get diagnostics n_rep = row_count;
  delete from public.pg_photo_log where email = em; get diagnostics n_ph = row_count;
  update public.pgs set added_by = null where added_by = em;
  delete from auth.users where lower(email) = em;
  insert into private.admin_log (email, action, target, detail)
  values (private.jwt_email(), 'deleted person data', em, jsonb_build_object('reviews', n_rev, 'owner_requests', n_own, 'reports', n_rep, 'photo_logs', n_ph));
  return jsonb_build_object('reviews', n_rev, 'owner_requests', n_own, 'reports', n_rep, 'photo_logs', n_ph);
end $$;

-- ───────── export (CSV is made in the browser) ─────────
create or replace function public.admin_export(pass text, what text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare out jsonb;
begin
  perform private.check_admin(pass);
  if what = 'reviews' then
    select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into out from (
      select r.created_at, p.name as pg, p.sector, r.email, case when r.anonymous then '' else r.name end as shown_name, r.anonymous,
             r.proof, r.status, r.hidden, r.food, r.hygiene, r.amenities, r.security, array_to_string(r.issues, '; ') as tags,
             r.comment, r.moved_in, r.still_living
      from public.reviews r join public.pgs p on p.id = r.pg_id) x;
  elsif what = 'owners' then
    select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into out from (
      select o.created_at, o.pg_name, o.area, o.owner_name, o.phone, o.email, o.status, o.visit_time, o.rent_min, o.rent_max,
             o.gender, o.meals, array_to_string(o.amenities, '; ') as amenities, o.message
      from public.owner_leads o) x;
  elsif what = 'visits' then
    select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into out from (
      select v.created_at, p.name as pg, p.sector, v.name, v.phone, v.move_in, v.message, v.status
      from public.visit_requests v join public.pgs p on p.id = v.pg_id) x;
  elsif what = 'feedback' then
    select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into out from (
      select f.created_at, p.name as pg, f.helped, f.reason from public.feedback f left join public.pgs p on p.id = f.pg_id) x;
  elsif what = 'users' then
    select coalesce(jsonb_agg(x order by x.joined desc), '[]'::jsonb) into out from (
      select email, created_at as joined, last_sign_in_at as last_seen from auth.users) x;
  elsif what = 'pgs' then
    select coalesce(jsonb_agg(x order by x.name), '[]'::jsonb) into out from (
      select p.name, p.sector, p.address, p.gender, p.verified, p.source, p.web_rating, p.web_review_count,
             s.review_count as resident_reviews, s.trust_score, p.rent_min, p.rent_max
      from public.pgs p left join public.pg_scores s on s.pg_id = p.id) x;
  else raise exception 'Unknown export';
  end if;
  insert into private.admin_log (email, action, target, detail) values (private.jwt_email(), 'exported', what, jsonb_build_object('rows', jsonb_array_length(out)));
  return out;
end $$;

-- ───────── dashboard numbers ─────────
create or replace function public.admin_stats(pass text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_admin(pass);
  return jsonb_build_object(
    'users', (select count(*) from auth.users),
    'users_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'active_7d', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'reviews_verified', (select count(*) from public.reviews where proof is not null and status = 'published' and not hidden),
    'reviews_pending', (select count(*) from public.reviews where status = 'pending'),
    'reviews_unverified', (select count(*) from public.reviews where proof is null and not hidden),
    'reports_open', (select count(distinct rr.review_id) from public.review_reports rr join public.reviews r on r.id = rr.review_id where not r.hidden),
    'owners_open', (select count(*) from public.owner_leads where status in ('new', 'contacted', 'visit_scheduled')),
    'visits_new', (select count(*) from public.visit_requests where status = 'new'),
    'pgs_resident', (select count(*) from public.pgs where source = 'resident' and not verified),
    'reviews_by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d::date, 'n', (select count(*) from public.reviews r where r.created_at::date = d::date)) order by d), '[]'::jsonb)
                       from generate_series(current_date - 13, current_date, interval '1 day') d),
    'views_by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d::date, 'n', (select count(distinct session_id) from public.events e where e.created_at::date = d::date)) order by d), '[]'::jsonb)
                     from generate_series(current_date - 13, current_date, interval '1 day') d),
    'top_sectors', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
                      select p.sector, count(*) as views from public.events e join public.pgs p on p.id = e.pg_id
                      where e.event = 'view_pg' and e.created_at > now() - interval '30 days' and p.sector is not null
                      group by p.sector order by count(*) desc limit 8) x));
end $$;

grant execute on function public.admin_activity(text), public.admin_users(text, text), public.admin_user_data(text, text),
  public.admin_delete_person(text, text, text), public.admin_export(text, text), public.admin_stats(text) to authenticated;
-- admin functions now need a signed-in team email: take them away from signed-out visitors
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'admin\_%' and p.proname not in ('admin_login', 'admin_logout') loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

select 'admin security ready' as status;
