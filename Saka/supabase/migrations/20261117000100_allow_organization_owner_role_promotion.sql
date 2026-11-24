create or replace function public.guard_profile_role_changes()
returns trigger
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
begin
  if auth.uid() is not null and not public.is_saka_admin() then
    if tg_op = 'INSERT' then
      new.is_admin := false;
      new.role := 'hiker';
    elsif new.is_admin is distinct from old.is_admin then
      raise exception 'Only administrators can change account roles';
    elsif new.role is distinct from old.role then
      if new.role is distinct from 'organization'
        or old.role is distinct from 'hiker'
        or new.organization_id is null
        or not exists (
          select 1
          from public.organization_members member
          where member.organization_id = new.organization_id
            and member.user_id = auth.uid()
            and member.status = 'active'
            and member.role = 'manager'
        )
      then
        raise exception 'Only administrators can change account roles';
      end if;
    end if;
  end if;
  return new;
end;
$$;
