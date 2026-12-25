create or replace function public.admin_delete_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
begin
  if auth.uid() is null or not public.is_saka_admin() then
    raise exception 'Only administrators can delete users';
  end if;

  if p_user_id is null or p_user_id = auth.uid() then
    raise exception 'Administrators cannot delete their own account';
  end if;

  perform 1
  from auth.users
  where id = p_user_id
  for update;

  if not found then
    raise exception 'The selected user does not exist';
  end if;

  update public.organization_review_applications
  set reviewer_id = null
  where reviewer_id = p_user_id;

  delete from public.organization_review_history
  where actor_id = p_user_id;

  delete from public.organization_event_review_history
  where actor_id = p_user_id;

  update public.mountain_manager_assignments
  set assigned_by = null
  where assigned_by = p_user_id;

  delete from public.hiking_events
  where created_by = p_user_id;

  delete from auth.users
  where id = p_user_id;
end;
$$;

revoke all on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;
