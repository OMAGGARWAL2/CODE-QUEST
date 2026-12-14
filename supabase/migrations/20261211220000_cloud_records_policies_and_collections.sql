-- Expand cloud_records collections and add chat membership + exam/interview assignment RLS policies.
-- Run this migration after 20261211210000_create_cloud_records.sql.

alter table public.cloud_records
    drop constraint if exists cloud_records_collection_check;

alter table public.cloud_records
    add constraint cloud_records_collection_check check (collection in (
        'course',
        'course_snapshot',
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
        'job_application',
        'dsa_problem',
        'recruiter_post',
        'published_result',
        'circular',
        'question_pool',
        'official_application',
        'student_profile',
        'student_invite',
        'student_progress',
        'testpad_exam',
        'testpad_attempt',
        'testpad_course',
        'testpad_course_progress',
        'kv_store'
    ));

alter table public.cloud_records
    drop constraint if exists cloud_records_visibility_check;

alter table public.cloud_records
    add constraint cloud_records_visibility_check check (
        visibility = 'private'
        or collection in (
            'course',
            'course_snapshot',
            'university',
            'job_posting',
            'dsa_problem',
            'recruiter_post',
            'published_result',
            'circular',
            'exam',
            'interview',
            'testpad_exam',
            'testpad_course'
        )
    );

create or replace function public.current_user_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
    select lower(coalesce((select email from auth.users where id = (select auth.uid())), ''));
$$;

create or replace function public.is_active_user()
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
    );
$$;

create or replace function public.is_admin_user()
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
          and profile.role in ('admin', 'administrator', 'superadmin')
    );
$$;

create or replace function public.is_in_batch(batch_record_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.cloud_records as b
        where b.collection = 'batch'
          and b.record_id = batch_record_id
          and (
              b.owner_id = (select auth.uid())
              or (b.data -> 'members') ? (select auth.uid())::text
              or (b.data -> 'members') ? public.current_user_email()
              or (b.data -> 'students') ? (select auth.uid())::text
              or (b.data -> 'students') ? public.current_user_email()
          )
    );
$$;

create or replace function public.is_chat_group_member(group_record_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.cloud_records as g
        where g.collection = 'chat_group'
          and g.record_id = group_record_id
          and (
              g.owner_id = (select auth.uid())
              or g.visibility = 'universal'
              or coalesce(g.data ->> 'visibility', '') = 'public'
              or (g.data -> 'members') ? (select auth.uid())::text
              or (g.data -> 'members') ? public.current_user_email()
              or (
                  coalesce(g.data ->> 'batchId', '') <> ''
                  and public.is_in_batch(g.data ->> 'batchId')
              )
          )
    );
$$;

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
              profile.role in ('admin', 'administrator', 'superadmin')
              or (collection_name in ('course', 'course_snapshot', 'batch', 'exam', 'interview', 'dsa_problem', 'question_pool', 'circular', 'published_result', 'testpad_exam', 'testpad_course')
                  and profile.role in ('teacher', 'faculty', 'head_teacher'))
              or (collection_name in ('university', 'student_invite')
                  and profile.role in ('university_head', 'teacher', 'faculty'))
              or (collection_name in ('job_posting', 'recruiter_post', 'interview', 'published_result')
                  and profile.role in ('recruiter', 'employer', 'hr', 'company_recruiter'))
              or collection_name in (
                  'course_progress',
                  'exam_attempt',
                  'interview_attempt',
                  'chat_group',
                  'chat_message',
                  'resume',
                  'job_application',
                  'official_application',
                  'student_profile',
                  'student_progress',
                  'testpad_attempt',
                  'testpad_course_progress',
                  'kv_store'
              )
          )
    );
$$;

-- Drop and recreate universal read policy with expanded universal collections
drop policy if exists "Active users can read universal course, university, and job records" on public.cloud_records;
create policy "Active users can read universal cloud records"
    on public.cloud_records for select to authenticated
    using (
        visibility = 'universal'
        and collection in (
            'course',
            'course_snapshot',
            'university',
            'job_posting',
            'dsa_problem',
            'recruiter_post',
            'published_result',
            'circular',
            'exam',
            'interview',
            'testpad_exam',
            'testpad_course'
        )
        and public.is_active_user()
    );

-- Chat membership: read chat_group if owner, public, or member
drop policy if exists "Members can read chat groups" on public.cloud_records;
create policy "Members can read chat groups"
    on public.cloud_records for select to authenticated
    using (
        collection = 'chat_group'
        and public.is_active_user()
        and (
            owner_id = (select auth.uid())
            or coalesce(data ->> 'visibility', '') = 'public'
            or (data -> 'members') ? (select auth.uid())::text
            or (data -> 'members') ? public.current_user_email()
            or (
                coalesce(data ->> 'batchId', '') <> ''
                and public.is_in_batch(data ->> 'batchId')
            )
        )
    );

-- Chat membership: read chat_message if owner or member of the group
drop policy if exists "Group members can read chat messages" on public.cloud_records;
create policy "Group members can read chat messages"
    on public.cloud_records for select to authenticated
    using (
        collection = 'chat_message'
        and public.is_active_user()
        and (
            owner_id = (select auth.uid())
            or public.is_chat_group_member(coalesce(data ->> 'groupId', ''))
        )
    );

-- Chat membership: insert chat_message only if member of the group (or no groupId for own)
drop policy if exists "Users can create permitted cloud records" on public.cloud_records;
create policy "Users can create permitted cloud records"
    on public.cloud_records for insert to authenticated
    with check (
        owner_id = (select auth.uid())
        and public.can_write_cloud_record(collection)
        and (
            collection <> 'chat_message'
            or coalesce(data ->> 'groupId', '') = ''
            or public.is_chat_group_member(data ->> 'groupId')
        )
    );

-- Exam & Interview assignment rules: students can read assigned exams, interviews, and batches
drop policy if exists "Assigned users can read exams and interviews" on public.cloud_records;
create policy "Assigned users can read exams and interviews"
    on public.cloud_records for select to authenticated
    using (
        collection in ('exam', 'interview', 'testpad_exam')
        and public.is_active_user()
        and (
            owner_id = (select auth.uid())
            or visibility = 'universal'
            or coalesce(data ->> 'assignedToAll', '') = 'true'
            or (data -> 'assignedStudents') ? (select auth.uid())::text
            or (data -> 'assignedStudents') ? public.current_user_email()
            or (data -> 'allowedUsers') ? (select auth.uid())::text
            or (data -> 'allowedUsers') ? public.current_user_email()
            or (
                coalesce(data ->> 'batchId', '') <> ''
                and public.is_in_batch(data ->> 'batchId')
            )
        )
    );

-- Batch membership: students can read batches they belong to
drop policy if exists "Members can read assigned batches" on public.cloud_records;
create policy "Members can read assigned batches"
    on public.cloud_records for select to authenticated
    using (
        collection = 'batch'
        and public.is_active_user()
        and (
            owner_id = (select auth.uid())
            or (data -> 'members') ? (select auth.uid())::text
            or (data -> 'members') ? public.current_user_email()
            or (data -> 'students') ? (select auth.uid())::text
            or (data -> 'students') ? public.current_user_email()
        )
    );

-- Teachers/recruiters can read attempts, progress, and applications for their own exams/interviews/jobs/courses; admins can read all
drop policy if exists "Creators and admins can read submissions" on public.cloud_records;
create policy "Creators and admins can read submissions"
    on public.cloud_records for select to authenticated
    using (
        public.is_admin_user()
        or (
            collection in ('exam_attempt', 'interview_attempt', 'testpad_attempt', 'job_application', 'course_progress', 'testpad_course_progress')
            and public.is_active_user()
            and exists (
                select 1
                from public.cloud_records as parent
                where parent.owner_id = (select auth.uid())
                  and parent.record_id in (
                      coalesce(cloud_records.data ->> 'examId', ''),
                      coalesce(cloud_records.data ->> 'testId', ''),
                      coalesce(cloud_records.data ->> 'interviewId', ''),
                      coalesce(cloud_records.data ->> 'jobId', ''),
                      coalesce(cloud_records.data ->> 'courseId', '')
                  )
            )
        )
    );
