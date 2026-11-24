create or replace function public.is_hiking_event_completed(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.hiking_events e
    where e.id = p_event_id
      and (
        e.status = 'completed'
        or (
          case
            when e.end_time is not null then
              coalesce(e.end_date, e.event_date) + e.end_time
              + case
                  when e.end_date is null and e.end_time <= e.start_time
                    then interval '1 day'
                  else interval '0'
                end
            when e.duration_hours is not null and e.duration_hours > 0 then
              e.event_date + e.start_time
              + make_interval(secs => (e.duration_hours * 3600)::double precision)
            else
              coalesce(e.end_date, e.event_date) + 1
          end
        ) <= timezone('Asia/Manila', now())
      )
  );
$$;

revoke all on function public.is_hiking_event_completed(uuid) from public, anon;
grant execute on function public.is_hiking_event_completed(uuid) to authenticated;

drop policy if exists "Confirmed hikers can read confirmed event attendees"
  on public.event_rsvps;
create policy "Confirmed hikers can read confirmed event attendees"
  on public.event_rsvps
  for select
  to authenticated
  using (
    status = 'confirmed'
    and (
      public.is_confirmed_event_participant(event_id)
      or public.is_hiking_event_completed(event_id)
    )
  );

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
      or public.is_hiking_event_completed(e.id)
    );
$$;

revoke all on function public.get_event_private_details(uuid) from public, anon;
grant execute on function public.get_event_private_details(uuid) to authenticated;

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
    and (
      public.is_confirmed_event_participant(r.event_id)
      or public.is_hiking_event_completed(r.event_id)
    )
  group by r.event_id;
$$;

revoke all on function public.get_confirmed_event_rsvp_counts(uuid[]) from public, anon;
grant execute on function public.get_confirmed_event_rsvp_counts(uuid[]) to authenticated;
