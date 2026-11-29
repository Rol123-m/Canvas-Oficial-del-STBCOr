alter table public.app_users add column if not exists is_ib_general_director boolean not null default false;
update public.app_users set is_ib_general_director = true, program_code = 'ib' where username = 'vitalia.delatorre' and role = 'ib_director';
