update public.manager_change_notifications
set read_at = now()
where read_at is null;
