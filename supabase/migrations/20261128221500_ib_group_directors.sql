create table if not exists public.program_group_directors (
  id text primary key,
  group_id text not null references public.program_groups(id) on delete cascade,
  director_username text not null references public.app_users(username) on delete cascade,
  assigned_at timestamptz not null default now(),
  constraint program_group_directors_one_group_per_director unique (director_username),
  constraint program_group_directors_group_user_unique unique (group_id, director_username)
);
create index if not exists idx_program_group_directors_group on public.program_group_directors(group_id);
alter table public.program_group_directors enable row level security;
grant all on public.program_group_directors to service_role;
