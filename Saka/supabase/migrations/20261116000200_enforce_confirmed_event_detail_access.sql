create or replace function public.is_confirmed_event_participant(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.event_rsvps as r
    where r.event_id = p_event_id
      and r.user_id = auth.uid()
      and r.status = 'confirmed'
  );
$$;

revoke all on function public.is_confirmed_event_participant(uuid) from public, anon;
grant execute on function public.is_confirmed_event_participant(uuid) to authenticated;

drop policy if exists "Confirmed hikers can read confirmed event attendees" on public.event_rsvps;
create policy "Confirmed hikers can read confirmed event attendees"
  on public.event_rsvps
  for select
  to authenticated
  using (
    status = 'confirmed'
    and public.is_confirmed_event_participant(event_id)
  );

create or replace function public.is_hiking_event_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_admin = true
  );
$$;

create or replace function public.is_active_hiking_event_organizer(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = auth.uid()
      and om.status = 'active'
  );
$$;

create or replace function public.is_hiking_event_organizer(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.hiking_events e
    join public.organization_members om on om.organization_id = e.organization_id
    where e.id = p_event_id
      and om.user_id = auth.uid()
      and om.status = 'active'
  );
$$;

revoke all on function public.is_hiking_event_admin() from public, anon;
revoke all on function public.is_active_hiking_event_organizer(uuid) from public, anon;
revoke all on function public.is_hiking_event_organizer(uuid) from public, anon;
grant execute on function public.is_hiking_event_admin() to authenticated;
grant execute on function public.is_active_hiking_event_organizer(uuid) to authenticated;
grant execute on function public.is_hiking_event_organizer(uuid) to authenticated;

create or replace view public.public_hiking_events
with (security_barrier = true)
as
select
  e.id,
  e.organization_id,
  e.mountain_id,
  e.title,
  e.event_date,
  e.end_date,
  e.difficulty,
  e.is_public,
  e.allow_walkins,
  e.status,
  e.created_at,
  e.updated_at,
  case
    when e.start_time >= time '05:00' and e.start_time < time '12:00' then 'Morning hike'
    when e.start_time >= time '12:00' and e.start_time < time '17:00' then 'Afternoon hike'
    when e.start_time >= time '17:00' and e.start_time < time '21:00' then 'Evening hike'
    else 'Night hike'
  end as time_window,
  o.name as organization_name,
  o.logo_url as organization_logo_url,
  o.is_verified as organization_is_verified
from public.hiking_events e
left join public.organizations o on o.id = e.organization_id
where e.is_public = true
  and e.status <> 'draft';

revoke all on public.public_hiking_events from public, anon, authenticated;
grant select on public.public_hiking_events to anon, authenticated;

revoke select on public.hiking_events from public, anon, authenticated;
grant select (
  id,
  organization_id,
  mountain_id,
  title,
  event_date,
  end_date,
  difficulty,
  is_public,
  allow_walkins,
  status,
  created_at,
  updated_at
) on public.hiking_events to anon, authenticated;

drop policy if exists "Public can read published hiking events" on public.hiking_events;
drop policy if exists "Public can read visible hiking event summaries" on public.hiking_events;
create policy "Public can read visible hiking event summaries"
  on public.hiking_events
  for select
  to anon, authenticated
  using (is_public = true and status <> 'draft');

drop policy if exists "Admins can read all hiking events" on public.hiking_events;
create policy "Admins can read all hiking events"
  on public.hiking_events
  for select
  to authenticated
  using (public.is_hiking_event_admin());

create or replace function public.get_event_private_details(p_event_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(e)
  from public.hiking_events e
  where e.id = p_event_id
    and (
      public.is_hiking_event_admin()
      or public.is_confirmed_event_participant(e.id)
      or public.is_active_hiking_event_organizer(e.organization_id)
    );
$$;

revoke all on function public.get_event_private_details(uuid) from public, anon;
grant execute on function public.get_event_private_details(uuid) to authenticated;

create or replace function public.get_organization_hiking_events(p_organization_id uuid)
returns setof public.hiking_events
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (
    public.is_hiking_event_admin()
    or public.is_active_hiking_event_organizer(p_organization_id)
  ) then
    raise exception 'Not authorized to view organization events' using errcode = '42501';
  end if;

  return query
    select e.*
    from public.hiking_events e
    where e.organization_id = p_organization_id
    order by e.created_at desc;
end;
$$;

create or replace function public.admin_list_hiking_events()
returns setof public.hiking_events
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_hiking_event_admin() then
    raise exception 'Not authorized to list all hiking events' using errcode = '42501';
  end if;

  return query
    select e.*
    from public.hiking_events e
    order by e.created_at desc;
end;
$$;

revoke all on function public.get_organization_hiking_events(uuid) from public, anon;
revoke all on function public.admin_list_hiking_events() from public, anon;
grant execute on function public.get_organization_hiking_events(uuid) to authenticated;
grant execute on function public.admin_list_hiking_events() to authenticated;

create or replace function public.get_confirmed_event_rsvp_counts(p_event_ids uuid[])
returns table (
  event_id uuid,
  confirmed bigint,
  waitlist bigint,
  total bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.event_id,
    coalesce(sum(r.guest_count) filter (where r.status = 'confirmed'), 0) as confirmed,
    coalesce(sum(r.guest_count) filter (where r.status = 'waitlist'), 0) as waitlist,
    coalesce(sum(r.guest_count), 0) as total
  from public.event_rsvps r
  where r.event_id = any(p_event_ids)
    and r.status in ('confirmed', 'waitlist')
    and public.is_confirmed_event_participant(r.event_id)
  group by r.event_id;
$$;

revoke all on function public.get_confirmed_event_rsvp_counts(uuid[]) from public, anon;
grant execute on function public.get_confirmed_event_rsvp_counts(uuid[]) to authenticated;

do $$
declare
  count_function regprocedure;
begin
  for count_function in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'get_event_rsvp_counts'
  loop
    execute format(
      'revoke execute on function %s from public, anon, authenticated',
      count_function
    );
  end loop;
end;
$$;

drop policy if exists "Event organizers and admins can read RSVPs" on public.event_rsvps;
create policy "Event organizers and admins can read RSVPs"
  on public.event_rsvps
  for select
  to authenticated
  using (
    public.is_hiking_event_admin()
    or public.is_hiking_event_organizer(event_rsvps.event_id)
  );

drop policy if exists "Event organizers and admins can update RSVPs" on public.event_rsvps;
create policy "Event organizers and admins can update RSVPs"
  on public.event_rsvps
  for update
  to authenticated
  using (
    public.is_hiking_event_admin()
    or public.is_hiking_event_organizer(event_rsvps.event_id)
  )
  with check (
    public.is_hiking_event_admin()
    or public.is_hiking_event_organizer(event_rsvps.event_id)
  );

drop policy if exists "Admins can update hiking events" on public.hiking_events;
create policy "Admins can update hiking events"
  on public.hiking_events
  for update
  to authenticated
  using (public.is_hiking_event_admin())
  with check (public.is_hiking_event_admin());

drop policy if exists "Users can create rsvps for public or visible events" on public.event_rsvps;
drop policy if exists "Users can update their own rsvps" on public.event_rsvps;

revoke insert, update on public.event_rsvps from authenticated;
grant update (status, checked_in) on public.event_rsvps to authenticated;

do $$
declare
  rsvp_function regprocedure;
begin
  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'rsvp_to_event'
      and p.prosecdef
  ) then
    raise exception 'rsvp_to_event must be a SECURITY DEFINER function before RSVP table writes are restricted';
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'cancel_my_rsvp'
      and p.prosecdef
  ) then
    raise exception 'cancel_my_rsvp must be a SECURITY DEFINER function before RSVP table writes are restricted';
  end if;

  for rsvp_function in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('rsvp_to_event', 'cancel_my_rsvp')
      and p.prosecdef
  loop
    execute format('revoke execute on function %s from public, anon', rsvp_function);
    execute format('grant execute on function %s to authenticated', rsvp_function);
  end loop;
end;
$$;
