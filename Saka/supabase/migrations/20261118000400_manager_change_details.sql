alter table public.manager_change_notifications
  add column if not exists details jsonb not null default '{}'::jsonb;

create or replace function public.notify_manager_change()
returns trigger
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_mountain_id uuid;
  v_entity_id text;
  v_action text;
  v_old_row jsonb := '{}'::jsonb;
  v_new_row jsonb := '{}'::jsonb;
  v_details jsonb := '{}'::jsonb;
  v_field record;
begin
  if tg_table_name = 'mountains' then
    v_mountain_id := coalesce(new.id, old.id);
    v_entity_id := v_mountain_id::text;
  elsif tg_table_name = 'viewpoints' then
    if coalesce(new.mountain_id, old.mountain_id) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_mountain_id := coalesce(new.mountain_id, old.mountain_id)::uuid;
    end if;
    v_entity_id := coalesce(new.id, old.id);
  elsif tg_table_name = 'mountain_manager_content' then
    v_mountain_id := coalesce(new.mountain_id, old.mountain_id);
    v_entity_id := v_mountain_id::text;
  elsif tg_table_name = 'hiking_journals' then
    v_mountain_id := coalesce(new.mountain_id, old.mountain_id);
    v_entity_id := coalesce(new.id, old.id)::text;
  elsif tg_table_name = 'chat_messages' then
    v_mountain_id := coalesce(new.mountain_id, old.mountain_id);
    v_entity_id := coalesce(new.id, old.id)::text;
  end if;

  if not public.is_saka_admin()
     and auth.uid() is not null
     and v_mountain_id is not null
     and public.manages_mountain(v_mountain_id) then
    v_action := case when tg_op = 'DELETE' then 'delete' when tg_op = 'INSERT' then 'create' else 'update' end;
    if tg_op in ('UPDATE', 'DELETE') then
      v_old_row := to_jsonb(old);
    end if;
    if tg_op in ('INSERT', 'UPDATE') then
      v_new_row := to_jsonb(new);
    end if;

    for v_field in
      select field.key
      from jsonb_object_keys(v_old_row || v_new_row) as field(key)
      where field.key not in ('id', 'created_at', 'updated_at')
    loop
      if (v_old_row -> v_field.key) is distinct from (v_new_row -> v_field.key) then
        v_details := v_details || jsonb_build_object(
          v_field.key,
          jsonb_build_object(
            'before', v_old_row -> v_field.key,
            'after', v_new_row -> v_field.key
          )
        );
      end if;
    end loop;

    insert into public.manager_change_notifications (manager_id, mountain_id, action, entity, entity_id, summary, details)
    values (
      auth.uid(),
      v_mountain_id,
      v_action,
      tg_table_name,
      v_entity_id,
      format('Manager %s %s (%s)', v_action, tg_table_name, v_entity_id),
      v_details
    );
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
