alter table public.chat_reports
  drop constraint if exists chat_reports_messages_id_fkey,
  drop constraint if exists chat_reports_message_id_fkey;

create or replace function public.submit_chat_report(
  p_message_type text,
  p_message_id bigint,
  p_reported_user_id uuid,
  p_message_content text,
  p_reason text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report_id text;
  v_message_author_id uuid;
  v_message_content text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_message_type not in ('world', 'private', 'group') then
    raise exception 'Invalid message type';
  end if;

  if coalesce(length(trim(p_reason)), 0) = 0 then
    raise exception 'A report reason is required';
  end if;

  if p_message_type = 'world' then
    select user_id, content
      into v_message_author_id, v_message_content
    from public.chat_messages
    where id = p_message_id;
  elsif p_message_type = 'group' then
    select sender_id, content
      into v_message_author_id, v_message_content
    from public.group_messages
    where id = p_message_id;
  else
    select sender_id, content
      into v_message_author_id, v_message_content
    from public.private_messages
    where id = p_message_id
      and (sender_id = auth.uid() or recipient_id = auth.uid());
  end if;

  if not found then
    raise exception 'Message not found or unavailable for reporting';
  end if;

  insert into public.chat_reports (
    reporter_id,
    reported_user_id,
    message_type,
    message_id,
    message_content,
    reason
  )
  values (
    auth.uid(),
    v_message_author_id,
    p_message_type,
    p_message_id,
    left(coalesce(v_message_content, ''), 5000),
    left(trim(p_reason), 100)
  )
  on conflict do nothing
  returning id::text into v_report_id;

  if v_report_id is null then
    raise exception 'This message has already been reported';
  end if;

  return v_report_id;
end;
$$;

revoke all on function public.submit_chat_report(text, bigint, uuid, text, text) from public, anon;
grant execute on function public.submit_chat_report(text, bigint, uuid, text, text) to authenticated;
