update public.hiking_events
set is_public = true
where is_public is distinct from true;

alter table public.hiking_events
  alter column is_public set default true;

alter table public.hiking_events
  drop constraint if exists hiking_events_must_be_public;

alter table public.hiking_events
  add constraint hiking_events_must_be_public check (is_public = true);

alter table public.event_rsvps
  add column if not exists confirmed_by uuid references auth.users(id) on delete set null;

alter table public.event_rsvps
  add column if not exists confirmed_at timestamptz;

update public.event_rsvps r
set status = 'pending',
    checked_in = false
from public.hiking_events e
where r.event_id = e.id
  and r.status = 'confirmed'
  and r.confirmed_by is null
  and e.event_date >= current_date
  and e.status in ('published', 'full');

create or replace function public.is_confirmed_event_participant(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.event_rsvps r
    where r.event_id = p_event_id
      and r.user_id = auth.uid()
      and r.status = 'confirmed'
      and (
        r.confirmed_by is not null
        or exists (
          select 1
          from public.hiking_events e
          where e.id = p_event_id
            and coalesce(e.end_date, e.event_date) < current_date
        )
      )
  );
$$;

revoke all on function public.is_confirmed_event_participant(uuid) from public, anon;
grant execute on function public.is_confirmed_event_participant(uuid) to authenticated;

create or replace function public.request_event_rsvp(
  p_event_id uuid,
  p_guest_count integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_event public.hiking_events%rowtype;
  v_existing public.event_rsvps%rowtype;
  v_existing_found boolean;
  v_confirmed integer;
  v_status text;
begin
  if v_user_id is null then
    raise exception 'You must be signed in to request an RSVP' using errcode = '42501';
  end if;

  if p_guest_count is null or p_guest_count < 1 then
    raise exception 'Guest count must be at least one' using errcode = '22023';
  end if;

  select e.*
  into v_event
  from public.hiking_events e
  where e.id = p_event_id
  for update;

  if not found then
    raise exception 'Event not found';
  end if;

  if not v_event.is_public or v_event.status not in ('published', 'full') then
    raise exception 'This event is not accepting RSVP requests';
  end if;

  if v_event.event_date < current_date then
    raise exception 'This event has already started';
  end if;

  select r.*
  into v_existing
  from public.event_rsvps r
  where r.event_id = p_event_id
    and r.user_id = v_user_id
  for update;
  v_existing_found := found;

  if v_existing_found
    and (
      (v_existing.status = 'confirmed' and v_existing.confirmed_by is not null)
      or v_existing.status in ('pending', 'waitlist')
    ) then
    return jsonb_build_object('status', v_existing.status);
  end if;

  select coalesce(sum(r.guest_count), 0)::integer
  into v_confirmed
  from public.event_rsvps r
  where r.event_id = p_event_id
    and r.status = 'confirmed'
    and r.confirmed_by is not null;

  if v_event.status = 'full'
    or (v_event.capacity is not null and v_confirmed + p_guest_count > v_event.capacity) then
    v_status := 'waitlist';
  else
    v_status := 'pending';
  end if;

  if v_existing_found then
    update public.event_rsvps
    set status = v_status,
        guest_count = p_guest_count,
        checked_in = false,
        confirmed_by = null,
        confirmed_at = null
    where id = v_existing.id;
  else
    insert into public.event_rsvps (event_id, user_id, status, guest_count)
    values (p_event_id, v_user_id, v_status, p_guest_count);
  end if;

  return jsonb_build_object('status', v_status);
end;
$$;

revoke all on function public.request_event_rsvp(uuid, integer) from public, anon;
grant execute on function public.request_event_rsvp(uuid, integer) to authenticated;

do $$
declare
  old_rsvp_function regprocedure;
begin
  for old_rsvp_function in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'rsvp_to_event'
  loop
    execute format(
      'revoke execute on function %s from public, anon, authenticated',
      old_rsvp_function
    );
  end loop;
end;
$$;

create or replace function public.update_event_rsvp_status(
  p_rsvp_id uuid,
  p_status text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid;
  v_event public.hiking_events%rowtype;
  v_rsvp public.event_rsvps%rowtype;
  v_confirmed integer;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to update an RSVP' using errcode = '42501';
  end if;

  if p_status is null or p_status not in ('confirmed', 'waitlist', 'cancelled') then
    raise exception 'Unsupported RSVP status' using errcode = '22023';
  end if;

  select r.event_id
  into v_event_id
  from public.event_rsvps r
  where r.id = p_rsvp_id;

  if not found then
    raise exception 'RSVP not found';
  end if;

  select e.*
  into v_event
  from public.hiking_events e
  where e.id = v_event_id
  for update;

  if not found then
    raise exception 'Event not found';
  end if;

  if not public.is_hiking_event_admin()
    and not public.is_hiking_event_organizer(v_event.id) then
    raise exception 'Not authorized to manage RSVPs' using errcode = '42501';
  end if;

  select r.*
  into v_rsvp
  from public.event_rsvps r
  where r.id = p_rsvp_id
  for update;

  if not found then
    raise exception 'RSVP not found';
  end if;

  if p_status = 'confirmed' then
    if v_event.status not in ('published', 'full') then
      raise exception 'RSVPs cannot be confirmed for this event';
    end if;

    select coalesce(sum(r.guest_count), 0)::integer
    into v_confirmed
    from public.event_rsvps r
    where r.event_id = v_event.id
      and r.status = 'confirmed'
      and r.confirmed_by is not null
      and r.id <> p_rsvp_id;

    if v_event.capacity is not null
      and v_confirmed + v_rsvp.guest_count > v_event.capacity then
      raise exception 'Event capacity has been reached';
    end if;
  end if;

  update public.event_rsvps
  set status = p_status,
      confirmed_by = case when p_status = 'confirmed' then auth.uid() else null end,
      confirmed_at = case when p_status = 'confirmed' then now() else null end
  where id = p_rsvp_id;

  return p_status;
end;
$$;

revoke all on function public.update_event_rsvp_status(uuid, text) from public, anon;
grant execute on function public.update_event_rsvp_status(uuid, text) to authenticated;

revoke update (status) on public.event_rsvps from authenticated;
