alter table public.profiles
    add column if not exists role text not null default 'student',
    add column if not exists requested_role text not null default 'student',
    add column if not exists account_status text not null default 'active';

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'profiles_requested_role_check'
          and conrelid = 'public.profiles'::regclass
    ) then
        alter table public.profiles
            add constraint profiles_requested_role_check
            check (requested_role in ('student', 'teacher', 'recruiter'));
    end if;

    if not exists (
        select 1
        from pg_constraint
        where conname = 'profiles_account_status_check'
          and conrelid = 'public.profiles'::regclass
    ) then
        alter table public.profiles
            add constraint profiles_account_status_check
            check (account_status in ('active', 'suspended'));
    end if;
end;
$$;

create or replace function public.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    requested_role_value text;
    display_name_value text;
begin
    requested_role_value := coalesce(new.raw_user_meta_data ->> 'requested_role', 'student');
    if requested_role_value not in ('student', 'teacher', 'recruiter') then
        requested_role_value := 'student';
    end if;

    display_name_value := coalesce(
        nullif(left(new.raw_user_meta_data ->> 'display_name', 80), ''),
        nullif(left(split_part(coalesce(new.email, ''), '@', 1), 80), ''),
        'CodeQuest user'
    );

    insert into public.profiles (id, display_name, requested_role)
    values (new.id, display_name_value, requested_role_value)
    on conflict (id) do update
        set display_name = excluded.display_name;

    return new;
end;
$$;

drop trigger if exists create_profile_after_auth_signup on auth.users;
create trigger create_profile_after_auth_signup
    after insert on auth.users
    for each row execute function public.create_profile_for_auth_user();

insert into public.profiles (id, display_name)
select
    auth_user.id,
    coalesce(
        nullif(left(auth_user.raw_user_meta_data ->> 'display_name', 80), ''),
        nullif(left(split_part(coalesce(auth_user.email, ''), '@', 1), 80), ''),
        'CodeQuest user'
    )
from auth.users as auth_user
on conflict (id) do nothing;

grant select on public.profiles to authenticated;
grant insert (id, display_name) on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
