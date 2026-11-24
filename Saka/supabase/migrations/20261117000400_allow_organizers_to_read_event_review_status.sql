grant select (organization_review_status)
  on public.hiking_events to authenticated;

drop policy if exists "Organizers can read their organization events"
  on public.hiking_events;
create policy "Organizers can read their organization events"
  on public.hiking_events
  for select
  to authenticated
  using (public.is_active_hiking_event_organizer(organization_id));
