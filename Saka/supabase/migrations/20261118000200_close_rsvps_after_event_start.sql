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
  o.is_verified as organization_is_verified,
  (e.event_date + e.start_time) <= (now() at time zone 'Asia/Manila') as has_started,
  (
    e.status <> 'completed'
    and (e.event_date + e.start_time) <= (now() at time zone 'Asia/Manila')
    and case
      when e.end_time is not null then
        (
          coalesce(e.end_date, e.event_date) + e.end_time
          + case
              when e.end_date is null and e.end_time <= e.start_time then interval '1 day'
              else interval '0'
            end
        ) > (now() at time zone 'Asia/Manila')
      when e.duration_hours is not null and e.duration_hours > 0 then
        (
          e.event_date + e.start_time
          + make_interval(secs => (e.duration_hours * 3600)::double precision)
        ) > (now() at time zone 'Asia/Manila')
      else
        (coalesce(e.end_date, e.event_date) + 1) > (now() at time zone 'Asia/Manila')
    end
  ) as is_ongoing
from public.hiking_events e
left join public.organizations o on o.id = e.organization_id
where e.is_public = true
  and e.status <> 'draft';

create index if not exists event_rsvp_notification_queue_user_created_idx
  on public.event_rsvp_notification_queue (user_id, created_at);

revoke all on public.public_hiking_events from public, anon, authenticated;
grant select on public.public_hiking_events to anon, authenticated;

create or replace function public.prevent_rsvp_after_event_start()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_start timestamp without time zone;
begin
  if auth.uid() is null
    or auth.uid() is distinct from new.user_id
    or new.status not in ('pending', 'waitlist')
  then
    return new;
  end if;

  select event.event_date + event.start_time
  into v_event_start
  from public.hiking_events event
  where event.id = new.event_id;

  if v_event_start <= (now() at time zone 'Asia/Manila') then
    raise exception 'EVENT_ALREADY_STARTED: New RSVPs are closed while this hike is underway.';
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_rsvp_after_event_start() from public, anon, authenticated;

drop trigger if exists prevent_rsvp_after_event_start on public.event_rsvps;
create trigger prevent_rsvp_after_event_start
  before insert or update on public.event_rsvps
  for each row
  execute function public.prevent_rsvp_after_event_start();
