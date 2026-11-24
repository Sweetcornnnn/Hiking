create or replace function public.create_organization_with_owner(
  p_name text,
  p_slug text,
  p_description text default null,
  p_contact_email text default null,
  p_contact_phone text default null,
  p_website text default null,
  p_logo_url text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
declare
  v_user_id uuid := auth.uid();
  v_profile_role text;
  v_is_admin boolean;
  v_profile_org_id uuid;
  v_org_id uuid;
begin
  if v_user_id is null then
    raise exception 'AUTHENTICATION_REQUIRED';
  end if;

  if coalesce(length(btrim(p_name)), 0) < 2 then
    raise exception 'ORGANIZATION_NAME_TOO_SHORT';
  end if;

  if coalesce(length(btrim(p_slug)), 0) < 2
    or length(btrim(p_slug)) > 60
    or btrim(p_slug) !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  then
    raise exception 'INVALID_ORGANIZATION_SLUG';
  end if;

  select role, is_admin, profiles.organization_id
  into v_profile_role, v_is_admin, v_profile_org_id
  from public.profiles
  where id = v_user_id
  for update;

  if not found then
    raise exception 'PROFILE_NOT_FOUND';
  end if;

  if v_profile_org_id is not null
    or exists (
      select 1
      from public.organization_members member
      where member.user_id = v_user_id
        and member.status = 'active'
    )
  then
    raise exception 'ACTIVE_ORGANIZATION_MEMBERSHIP_EXISTS';
  end if;

  if not coalesce(v_is_admin, false)
    and coalesce(v_profile_role, '') not in ('hiker', 'manager')
  then
    raise exception 'ACCOUNT_ROLE_NOT_ELIGIBLE_FOR_ORGANIZATION';
  end if;

  insert into public.organizations (
    name,
    slug,
    description,
    contact_email,
    contact_phone,
    website,
    logo_url,
    is_verified,
    review_status
  )
  values (
    btrim(p_name),
    lower(btrim(p_slug)),
    nullif(btrim(p_description), ''),
    nullif(btrim(p_contact_email), ''),
    nullif(btrim(p_contact_phone), ''),
    nullif(btrim(p_website), ''),
    nullif(btrim(p_logo_url), ''),
    false,
    'pending'
  )
  returning id into v_org_id;

  insert into public.organization_members (
    organization_id,
    user_id,
    role,
    status
  )
  values (
    v_org_id,
    v_user_id,
    'manager',
    'active'
  );

  update public.profiles
  set organization_id = v_org_id,
      role = case
        when v_profile_role = 'hiker' and not coalesce(v_is_admin, false)
          then 'organization'
        else v_profile_role
      end
  where id = v_user_id;

  return v_org_id;
end;
$$;

revoke all on function public.create_organization_with_owner(text, text, text, text, text, text, text)
  from public, anon;
grant execute on function public.create_organization_with_owner(text, text, text, text, text, text, text)
  to authenticated;
