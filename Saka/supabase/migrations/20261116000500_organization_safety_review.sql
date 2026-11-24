-- Organization applications are reviewed before organizers can publish events.
alter table public.organizations
  add column if not exists review_status text not null default 'pending'
    check (review_status in ('pending', 'approved', 'rejected', 'suspended', 'reverification')),
  add column if not exists identity_verified_at timestamptz,
  add column if not exists organization_evidence_verified_at timestamptz,
  add column if not exists probation_events_remaining smallint not null default 0
    check (probation_events_remaining between 0 and 3),
  add column if not exists probation_event_capacity smallint not null default 10
    check (probation_event_capacity between 1 and 10);

update public.organizations
set review_status = 'approved',
    identity_verified_at = coalesce(identity_verified_at, now()),
    organization_evidence_verified_at = coalesce(organization_evidence_verified_at, now()),
    probation_events_remaining = 0
where is_verified is true;

create table if not exists public.organization_review_applications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  applicant_user_id uuid not null references auth.users(id) on delete cascade,
  organization_evidence_url text not null,
  registration_reference text,
  reference_name text,
  reference_email text,
  safety_agreement_version text not null,
  safety_agreed_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewer_id uuid references auth.users(id),
  reviewed_at timestamptz,
  review_notes text,
  identity_verified_at timestamptz,
  organization_evidence_verified_at timestamptz,
  created_at timestamptz not null default now(),
  constraint organization_review_evidence_url_nonempty
    check (length(btrim(organization_evidence_url)) between 8 and 500),
  constraint organization_review_agreement_nonempty
    check (length(btrim(safety_agreement_version)) between 1 and 40)
);

create unique index if not exists organization_review_one_pending_application
  on public.organization_review_applications (organization_id)
  where status = 'pending';

create index if not exists organization_review_applications_applicant
  on public.organization_review_applications (applicant_user_id, created_at desc);

create table if not exists public.organization_review_history (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  application_id uuid references public.organization_review_applications(id) on delete set null,
  actor_id uuid not null references auth.users(id),
  action text not null check (action in ('approved', 'rejected', 'suspended', 'reverification')),
  identity_verified boolean not null default false,
  organization_evidence_verified boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);

alter table public.organizations enable row level security;
alter table public.organization_review_applications enable row level security;
alter table public.organization_review_history enable row level security;

drop policy if exists "Organization applicants and admins can read review applications"
  on public.organization_review_applications;
create policy "Organization applicants and admins can read review applications"
  on public.organization_review_applications
  for select to authenticated
  using (applicant_user_id = auth.uid() or public.is_saka_admin());

drop policy if exists "Active organization managers can submit review applications"
  on public.organization_review_applications;
create policy "Active organization managers can submit review applications"
  on public.organization_review_applications
  for insert to authenticated
  with check (
    applicant_user_id = auth.uid()
    and status = 'pending'
    and reviewer_id is null
    and reviewed_at is null
    and review_notes is null
    and identity_verified_at is null
    and organization_evidence_verified_at is null
    and exists (
      select 1
      from public.organization_members member
      where member.organization_id = organization_review_applications.organization_id
        and member.user_id = auth.uid()
        and member.status = 'active'
        and member.role = 'manager'
    )
    and exists (
      select 1
      from public.organizations organization
      where organization.id = organization_review_applications.organization_id
        and organization.is_verified is false
        and organization.review_status in ('pending', 'rejected', 'suspended', 'reverification')
    )
  );

drop policy if exists "Admins can read organization review history"
  on public.organization_review_history;
create policy "Admins can read organization review history"
  on public.organization_review_history
  for select to authenticated
  using (public.is_saka_admin());

grant select, insert on public.organization_review_applications to authenticated;
grant select on public.organization_review_history to authenticated;
revoke update, delete on public.organization_review_applications from authenticated;
revoke insert, update, delete on public.organization_review_history from authenticated;

create or replace function public.protect_organization_review_fields()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.is_saka_admin() then
    new.is_verified := new.review_status = 'approved';
  end if;

  if not public.is_saka_admin()
    and (
      new.is_verified is distinct from old.is_verified
      or new.review_status is distinct from old.review_status
      or new.identity_verified_at is distinct from old.identity_verified_at
      or new.organization_evidence_verified_at is distinct from old.organization_evidence_verified_at
      or new.probation_events_remaining is distinct from old.probation_events_remaining
      or new.probation_event_capacity is distinct from old.probation_event_capacity
    )
  then
    raise exception 'ORGANIZATION_REVIEW_FIELDS_ARE_ADMIN_ONLY';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_organization_review_fields on public.organizations;
create trigger protect_organization_review_fields
  before update on public.organizations
  for each row execute function public.protect_organization_review_fields();

create or replace function public.admin_review_organization(
  p_organization_id uuid,
  p_action text,
  p_identity_verified boolean default false,
  p_organization_evidence_verified boolean default false,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  application public.organization_review_applications%rowtype;
  next_status text;
begin
  if not public.is_saka_admin() then
    raise exception 'ADMIN_REQUIRED';
  end if;

  if p_action not in ('approved', 'rejected', 'suspended', 'reverification') then
    raise exception 'INVALID_ORGANIZATION_REVIEW_ACTION';
  end if;

  if p_action in ('approved', 'rejected') then
    select *
    into application
    from public.organization_review_applications
    where organization_id = p_organization_id
      and status = 'pending'
    order by created_at desc
    limit 1
    for update;

    if not found then
      raise exception 'PENDING_ORGANIZATION_APPLICATION_NOT_FOUND';
    end if;
  end if;

  if p_action = 'approved' and (
    not coalesce(p_identity_verified, false)
    or not coalesce(p_organization_evidence_verified, false)
  ) then
    raise exception 'IDENTITY_AND_ORGANIZATION_EVIDENCE_MUST_BE_VERIFIED';
  end if;

  next_status := p_action;

  update public.organizations
  set review_status = next_status,
      is_verified = (next_status = 'approved'),
      identity_verified_at = case
        when next_status = 'approved' then now()
        else null
      end,
      organization_evidence_verified_at = case
        when next_status = 'approved' then now()
        else null
      end,
      probation_events_remaining = case
        when next_status = 'approved' then 3
        else 0
      end,
      probation_event_capacity = 10
  where id = p_organization_id;

  if not found then
    raise exception 'ORGANIZATION_NOT_FOUND';
  end if;

  if p_action in ('suspended', 'reverification') then
    update public.hiking_events
    set status = 'draft'
    where organization_id = p_organization_id
      and status = 'published';
  end if;

  if application.id is not null then
    update public.organization_review_applications
    set status = p_action,
        reviewer_id = auth.uid(),
        reviewed_at = now(),
        review_notes = nullif(btrim(p_notes), ''),
        identity_verified_at = case when p_identity_verified then now() else null end,
        organization_evidence_verified_at = case
          when p_organization_evidence_verified then now()
          else null
        end
    where id = application.id;
  end if;

  insert into public.organization_review_history (
    organization_id,
    application_id,
    actor_id,
    action,
    identity_verified,
    organization_evidence_verified,
    notes
  )
  values (
    p_organization_id,
    application.id,
    auth.uid(),
    p_action,
    coalesce(p_identity_verified, false),
    coalesce(p_organization_evidence_verified, false),
    nullif(btrim(p_notes), '')
  );
end;
$$;

grant execute on function public.admin_review_organization(uuid, text, boolean, boolean, text)
  to authenticated;

alter table public.hiking_events
  add column if not exists organization_review_status text not null default 'approved'
    check (organization_review_status in ('pending', 'approved', 'rejected'));

create table if not exists public.organization_event_review_history (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_id uuid not null references public.hiking_events(id) on delete cascade,
  actor_id uuid not null references auth.users(id),
  action text not null check (action in ('approved', 'rejected')),
  notes text,
  created_at timestamptz not null default now()
);

alter table public.organization_event_review_history enable row level security;
drop policy if exists "Admins can read organization event review history"
  on public.organization_event_review_history;
create policy "Admins can read organization event review history"
  on public.organization_event_review_history
  for select to authenticated
  using (public.is_saka_admin());
grant select on public.organization_event_review_history to authenticated;
revoke insert, update, delete on public.organization_event_review_history from authenticated;

create or replace function public.enforce_organization_event_review()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  organization_status text;
  events_remaining smallint;
  attendee_limit smallint;
  pending_event_count integer;
  admin_action boolean := public.is_saka_admin();
begin
  if tg_op = 'UPDATE' and not admin_action then
    if new.organization_id is distinct from old.organization_id
      or new.organization_review_status is distinct from old.organization_review_status
    then
      raise exception 'EVENT_REVIEW_FIELDS_ARE_ADMIN_ONLY';
    end if;
  elsif tg_op = 'INSERT' and not admin_action then
    new.organization_review_status := 'approved';
  end if;

  if not admin_action and new.status in ('published', 'ongoing', 'completed') then
    select review_status, probation_events_remaining, probation_event_capacity
    into organization_status, events_remaining, attendee_limit
    from public.organizations
    where id = new.organization_id
    for update;

    if not found or organization_status <> 'approved' then
      raise exception 'ORGANIZATION_REVIEW_REQUIRED';
    end if;

    if events_remaining > 0 then
      if new.capacity is null or new.capacity < 1 or new.capacity > attendee_limit then
        raise exception 'PROBATION_EVENT_CAPACITY_EXCEEDED';
      end if;

      if new.status <> 'published' then
        raise exception 'PROBATION_EVENT_REVIEW_REQUIRED';
      end if;

      select count(*)
      into pending_event_count
      from public.hiking_events pending_event
      where pending_event.organization_id = new.organization_id
        and pending_event.organization_review_status = 'pending'
        and pending_event.id is distinct from new.id;

      if pending_event_count >= events_remaining then
        raise exception 'PROBATION_REVIEW_LIMIT_REACHED';
      end if;

      new.status := 'draft';
      new.organization_review_status := 'pending';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_organization_event_review on public.hiking_events;
create trigger enforce_organization_event_review
  before insert or update on public.hiking_events
  for each row execute function public.enforce_organization_event_review();

create or replace function public.admin_review_organization_event(
  p_event_id uuid,
  p_approve boolean,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  event_row public.hiking_events%rowtype;
  org_row public.organizations%rowtype;
begin
  if not public.is_saka_admin() then
    raise exception 'ADMIN_REQUIRED';
  end if;

  select *
  into event_row
  from public.hiking_events
  where id = p_event_id
    and organization_review_status = 'pending'
  for update;

  if not found then
    raise exception 'PENDING_ORGANIZATION_EVENT_NOT_FOUND';
  end if;

  select *
  into org_row
  from public.organizations
  where id = event_row.organization_id
  for update;

  if not found or org_row.review_status <> 'approved' then
    raise exception 'ORGANIZATION_NOT_APPROVED';
  end if;

  if p_approve then
    if event_row.capacity is null
      or event_row.capacity < 1
      or event_row.capacity > org_row.probation_event_capacity
      or org_row.probation_events_remaining < 1
    then
      raise exception 'PROBATION_EVENT_CAPACITY_EXCEEDED';
    end if;

    update public.hiking_events
    set status = 'published',
        organization_review_status = 'approved'
    where id = p_event_id;

    update public.organizations
    set probation_events_remaining = probation_events_remaining - 1
    where id = event_row.organization_id;
  else
    update public.hiking_events
    set status = 'draft',
        organization_review_status = 'rejected'
    where id = p_event_id;
  end if;

  insert into public.organization_event_review_history (
    organization_id, event_id, actor_id, action, notes
  )
  values (
    event_row.organization_id,
    p_event_id,
    auth.uid(),
    case when p_approve then 'approved' else 'rejected' end,
    nullif(btrim(p_notes), '')
  );
end;
$$;

grant execute on function public.admin_review_organization_event(uuid, boolean, text)
  to authenticated;
