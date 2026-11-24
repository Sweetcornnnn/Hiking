create or replace function public.admin_remove_reported_chat_message(p_report_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report public.chat_reports%rowtype;
  v_deleted_count integer;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_admin = true
  ) then
    raise exception 'Admin access required';
  end if;

  select *
  into v_report
  from public.chat_reports
  where id::text = p_report_id
  for update;

  if not found then
    raise exception 'Report not found';
  end if;

  if v_report.status <> 'open' then
    raise exception 'Only open reports can be actioned';
  end if;

  if v_report.reported_user_id is null then
    raise exception 'The reported user is unavailable; the message was not removed';
  end if;

  if v_report.message_type = 'world' then
    delete from public.chat_messages
    where id::text = v_report.message_id::text
      and user_id = v_report.reported_user_id;
  elsif v_report.message_type = 'private' then
    delete from public.private_messages
    where id::text = v_report.message_id::text
      and sender_id = v_report.reported_user_id;
  elsif v_report.message_type = 'group' then
    delete from public.group_messages
    where id::text = v_report.message_id::text
      and sender_id = v_report.reported_user_id;
  else
    raise exception 'Unsupported chat type';
  end if;

  get diagnostics v_deleted_count = row_count;
  if v_deleted_count = 0 then
    raise exception 'The reported message was not found or no longer matches the reported user';
  end if;

  update public.chat_reports
  set status = 'resolved',
      resolved_by = auth.uid(),
      resolved_at = now()
  where id = v_report.id;

  return true;
end;
$$;

revoke all on function public.admin_remove_reported_chat_message(text) from public, anon;
grant execute on function public.admin_remove_reported_chat_message(text) to authenticated;
