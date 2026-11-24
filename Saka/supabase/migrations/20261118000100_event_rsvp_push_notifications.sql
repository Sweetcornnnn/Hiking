create extension if not exists pg_net with schema extensions;

create table if not exists public.event_rsvp_push_tokens (
  expo_push_token text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now(),
  constraint event_rsvp_push_token_format
    check (expo_push_token ~ '^Expo(nent)?PushToken\[[^]]+\]$')
);

alter table public.event_rsvp_push_tokens enable row level security;
revoke all on public.event_rsvp_push_tokens from public, anon, authenticated;

create table if not exists public.event_rsvp_notification_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.event_rsvp_notification_queue enable row level security;
revoke all on public.event_rsvp_notification_queue from public, anon, authenticated;

create or replace function public.register_event_rsvp_push_token(
  p_expo_push_token text,
  p_platform text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
begin
  if auth.uid() is null then
    raise exception 'AUTHENTICATION_REQUIRED';
  end if;

  if p_platform not in ('ios', 'android') then
    raise exception 'UNSUPPORTED_PUSH_PLATFORM';
  end if;

  if p_expo_push_token is null
    or p_expo_push_token !~ '^Expo(nent)?PushToken\[[^]]+\]$'
  then
    raise exception 'INVALID_EXPO_PUSH_TOKEN';
  end if;

  insert into public.event_rsvp_push_tokens (expo_push_token, user_id, platform, updated_at)
  values (p_expo_push_token, auth.uid(), p_platform, now())
  on conflict (expo_push_token) do update
  set user_id = excluded.user_id,
      platform = excluded.platform,
      updated_at = now();
end;
$$;

create or replace function public.unregister_event_rsvp_push_token(p_expo_push_token text)
returns void
language sql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
  delete from public.event_rsvp_push_tokens
  where expo_push_token = p_expo_push_token
    and user_id = auth.uid();
$$;

revoke all on function public.register_event_rsvp_push_token(text, text) from public, anon;
revoke all on function public.unregister_event_rsvp_push_token(text) from public, anon;
grant execute on function public.register_event_rsvp_push_token(text, text) to authenticated;
grant execute on function public.unregister_event_rsvp_push_token(text) to authenticated;

create or replace function public.get_pending_event_rsvp_notifications()
returns table(notification_id uuid, payload jsonb)
language sql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
  select queue.id, queue.payload
  from public.event_rsvp_notification_queue queue
  where queue.user_id = auth.uid()
  order by queue.created_at
  limit 50;
$$;

create or replace function public.acknowledge_event_rsvp_notifications(
  p_notification_ids uuid[]
)
returns void
language sql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
  delete from public.event_rsvp_notification_queue
  where user_id = auth.uid()
    and id = any(coalesce(p_notification_ids, array[]::uuid[]));
$$;

revoke all on function public.get_pending_event_rsvp_notifications() from public, anon;
revoke all on function public.acknowledge_event_rsvp_notifications(uuid[]) from public, anon;
grant execute on function public.get_pending_event_rsvp_notifications() to authenticated;
grant execute on function public.acknowledge_event_rsvp_notifications(uuid[]) to authenticated;

create or replace function public.notify_event_rsvp_status_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
declare
  v_mode text;
  v_title text;
  v_body text;
  v_event_title text;
  v_mountain_name text;
  v_event_date date;
  v_end_date date;
  v_start_time time;
  v_end_time time;
  v_payload jsonb;
  v_token record;
begin
  if auth.uid() is null or auth.uid() = new.user_id then
    return new;
  end if;

  if old.status in ('pending', 'waitlist')
    and new.status = 'confirmed'
    and new.confirmed_by is not null
  then
    v_mode := 'approved';
    v_title := 'Your event RSVP was accepted';
    v_body := 'Your place for this hike is confirmed.';
  elsif old.status = 'confirmed'
    and old.confirmed_by is not null
    and new.status = 'cancelled'
  then
    v_mode := 'cancelled';
    v_title := 'Your event RSVP was declined';
    v_body := 'Your previously confirmed place is no longer available.';
  else
    return new;
  end if;

  select event.title, mountain.name, event.event_date, event.end_date,
         event.start_time, event.end_time
  into v_event_title, v_mountain_name, v_event_date, v_end_date,
       v_start_time, v_end_time
  from public.hiking_events event
  left join public.mountains mountain on mountain.id = event.mountain_id
  where event.id = new.event_id;

  if v_event_title is null then
    return new;
  end if;

  v_body := case
    when v_mode = 'approved'
      then format('Your place for %s is confirmed.', v_event_title)
    else format('Your confirmed place for %s is no longer available.', v_event_title)
  end;

  v_payload := jsonb_build_object(
    'type', 'event_rsvp_update',
    'updateKey', new.id::text || ':' || new.status || ':' || clock_timestamp()::text,
    'mode', v_mode,
    'eventId', new.event_id,
    'eventTitle', v_event_title,
    'mountain', v_mountain_name,
    'eventDate', v_event_date,
    'endDate', v_end_date,
    'startTime', v_start_time,
    'endTime', v_end_time,
    'guestCount', new.guest_count
  );

  insert into public.event_rsvp_notification_queue (user_id, payload)
  values (new.user_id, v_payload);

  for v_token in
    select expo_push_token
    from public.event_rsvp_push_tokens
    where user_id = new.user_id
  loop
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := jsonb_build_object(
        'to', v_token.expo_push_token,
        'title', v_title,
        'body', v_body,
        'sound', 'default',
        'channelId', 'event-updates',
        'data', v_payload
      ),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 5000
    );
  end loop;

  return new;
end;
$$;

drop trigger if exists event_rsvp_status_push_notification on public.event_rsvps;
create trigger event_rsvp_status_push_notification
  after update of status on public.event_rsvps
  for each row
  when (old.status is distinct from new.status)
  execute function public.notify_event_rsvp_status_change();

revoke all on function public.notify_event_rsvp_status_change() from public, anon, authenticated;
