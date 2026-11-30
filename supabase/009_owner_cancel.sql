-- SafePlate · owners can cancel their own verification request. Safe to re-run.

alter table public.owner_leads drop constraint if exists owner_leads_status_check;
alter table public.owner_leads add constraint owner_leads_status_check
  check (status in ('new','contacted','visit_scheduled','verified','rejected','cancelled'));

-- signed-in owner cancels one of their requests (not once it is verified)
create or replace function public.owner_cancel(lead_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare em text := lower(auth.jwt()->>'email');
begin
  if auth.uid() is null or em is null then raise exception 'Please sign in first'; end if;
  update public.owner_leads set status = 'cancelled', updated_at = now()
   where id = lead_id and email = em and status <> 'verified';
  if not found then raise exception 'This request cannot be cancelled'; end if;
end $$;
revoke all on function public.owner_cancel(uuid) from public, anon;
grant execute on function public.owner_cancel(uuid) to authenticated;

-- "My PG" no longer lists cancelled requests
create or replace function public.owner_my_leads() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare em text := lower(auth.jwt()->>'email');
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select o.id, o.pg_name, o.status, o.created_at, o.updated_at, o.pg_id, o.visit_time,
           p.verified as pg_verified, (o.rent_min is not null or cardinality(o.photos) > 0) as has_details
    from public.owner_leads o left join public.pgs p on p.id = o.pg_id
    where o.email = em and o.status <> 'cancelled') x);
end $$;

select 'owner cancel ready' as status;
