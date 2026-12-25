alter table public.organization_review_history
  drop constraint if exists organization_review_history_action_check;

alter table public.organization_review_history
  add constraint organization_review_history_action_check
  check (action in ('approved', 'rejected', 'suspended', 'reverification', 'unsuspended'));

create or replace function public.admin_unsuspend_organization(p_organization_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_saka_admin() then
    raise exception 'ADMIN_REQUIRED';
  end if;

  update public.organizations
  set review_status = 'approved',
      is_verified = true,
      identity_verified_at = coalesce(identity_verified_at, now()),
      organization_evidence_verified_at = coalesce(organization_evidence_verified_at, now()),
      probation_events_remaining = 0
  where id = p_organization_id
    and review_status = 'suspended';

  if not found then
    raise exception 'ORGANIZATION_NOT_SUSPENDED_OR_NOT_FOUND';
  end if;

  insert into public.organization_review_history (
    organization_id,
    actor_id,
    action,
    identity_verified,
    organization_evidence_verified,
    notes
  )
  values (
    p_organization_id,
    auth.uid(),
    'unsuspended',
    true,
    true,
    'Organization unsuspended by an administrator.'
  );
end;
$$;

revoke all on function public.admin_unsuspend_organization(uuid) from public, anon;
grant execute on function public.admin_unsuspend_organization(uuid) to authenticated;
