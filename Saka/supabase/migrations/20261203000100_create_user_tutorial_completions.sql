create table if not exists public.user_tutorial_completions (
  user_id uuid not null references auth.users(id) on delete cascade,
  tutorial_id text not null check (
    tutorial_id in ('home', 'calendar', 'hikes', 'viewpoint', 'profile', 'wildtrack')
  ),
  completed_at timestamptz not null default now(),
  primary key (user_id, tutorial_id)
);

alter table public.user_tutorial_completions enable row level security;

drop policy if exists "Users manage their own tutorial completions"
  on public.user_tutorial_completions;
create policy "Users manage their own tutorial completions"
  on public.user_tutorial_completions
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete
  on public.user_tutorial_completions to authenticated;
