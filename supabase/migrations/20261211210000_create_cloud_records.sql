create table if not exists public.cloud_records (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references auth.users (id) on delete cascade,
    collection text not null check (collection in (
        'course',
        'course_progress',
        'batch',
        'exam',
        'exam_attempt',
        'interview',
        'interview_attempt',
        'chat_group',
        'chat_message',
        'resume',
        'university',
        'job_posting',
        'job_application'
    )),
    record_id text not null check (char_length(record_id) between 1 and 160),
    visibility text not null default 'private' check (visibility in ('private', 'universal')),
    data jsonb not null check (jsonb_typeof(data) = 'object'),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (owner_id, collection, record_id),
    check (
        visibility = 'private'
        or collection in ('course', 'university', 'job_posting')
    )
);

alter table public.cloud_records enable row level security;

create or replace function public.can_write_cloud_record(collection_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.profiles as profile
        where profile.id = (select auth.uid())
          and profile.account_status = 'active'
          and (
              (collection_name in ('course', 'batch', 'exam', 'interview')
                  and profile.role in ('teacher', 'faculty', 'head_teacher', 'admin', 'administrator', 'superadmin'))
              or (collection_name = 'university'
                  and profile.role in ('university_head', 'admin', 'administrator', 'superadmin'))
              or (collection_name = 'job_posting'
                  and profile.role in ('recruiter', 'employer', 'hr', 'company_recruiter', 'admin', 'administrator', 'superadmin'))
              or collection_name in (
                  'course_progress',
                  'exam_attempt',
                  'interview_attempt',
                  'chat_group',
                  'chat_message',
                  'resume',
                  'job_application'
              )
          )
    );
$$;

create policy "Active users can read owned cloud records"
    on public.cloud_records for select to authenticated
    using (
        owner_id = (select auth.uid())
        and exists (
            select 1 from public.profiles as profile
            where profile.id = (select auth.uid())
              and profile.account_status = 'active'
        )
    );

create policy "Active users can read universal course, university, and job records"
    on public.cloud_records for select to authenticated
    using (
        visibility = 'universal'
        and collection in ('course', 'university', 'job_posting')
        and exists (
            select 1 from public.profiles as profile
            where profile.id = (select auth.uid())
              and profile.account_status = 'active'
        )
    );

create policy "Users can create permitted cloud records"
    on public.cloud_records for insert to authenticated
    with check (
        owner_id = (select auth.uid())
        and public.can_write_cloud_record(collection)
    );

create policy "Owners can update permitted cloud records"
    on public.cloud_records for update to authenticated
    using (
        owner_id = (select auth.uid())
        and public.can_write_cloud_record(collection)
    )
    with check (
        owner_id = (select auth.uid())
        and public.can_write_cloud_record(collection)
    );

create policy "Owners can delete permitted cloud records"
    on public.cloud_records for delete to authenticated
    using (
        owner_id = (select auth.uid())
        and public.can_write_cloud_record(collection)
    );

revoke all on public.cloud_records from anon, authenticated;
grant select, insert, update, delete on public.cloud_records to authenticated;

create index if not exists cloud_records_collection_visibility_idx
    on public.cloud_records (collection, visibility, updated_at desc);
create index if not exists cloud_records_owner_collection_idx
    on public.cloud_records (owner_id, collection, updated_at desc);

create or replace function public.set_cloud_record_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists set_cloud_record_updated_at on public.cloud_records;
create trigger set_cloud_record_updated_at
    before update on public.cloud_records
    for each row execute function public.set_cloud_record_updated_at();
