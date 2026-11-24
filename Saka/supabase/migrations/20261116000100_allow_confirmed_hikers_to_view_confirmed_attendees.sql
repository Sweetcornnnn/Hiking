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
