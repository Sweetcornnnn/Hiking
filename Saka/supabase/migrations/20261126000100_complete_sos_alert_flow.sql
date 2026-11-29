alter table public.hiker_locations
  add column if not exists resolved_at timestamptz,
  add column if not exists resolved_by uuid references public.profiles(id) on delete set null;

create or replace function public.admin_resolve_sos(p_sos_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_admin = true
  ) then
    raise exception 'Admin access required';
  end if;

  update public.hiker_locations
  set resolved_at = coalesce(resolved_at, now()),
      resolved_by = coalesce(resolved_by, auth.uid())
  where id = p_sos_id
    and is_sos = true;

  if not found then
    raise exception 'SOS alert not found';
  end if;
end;
$$;

revoke all on function public.admin_resolve_sos(uuid) from public, anon;
grant execute on function public.admin_resolve_sos(uuid) to authenticated;

do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'hiker_locations'
  ) then
    execute 'alter publication supabase_realtime add table public.hiker_locations';
  end if;
end;
$$;
