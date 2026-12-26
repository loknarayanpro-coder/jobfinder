-- ============================================================================
-- AI Job Hunter SaaS — 0002_rls_and_storage.sql
-- Row Level Security policies on EVERY public table + private Storage policies
--
-- Security invariants enforced:
-- 1. Never use auth.role() — always use TO authenticated / TO anon.
-- 2. Always pair TO authenticated with ownership predicate (select auth.uid()) = user_id.
-- 3. Always include WITH CHECK on UPDATE policies.
-- 4. Never read user_metadata for authorization — strictly app_metadata -> 'role'.
-- 5. Admins NEVER get unrestricted RLS access to private resumes, cover_letters,
--    application form answers, or encrypted integration credentials.
-- ============================================================================

-- Ensure helper checks app_metadata (NOT user_metadata)
create or replace function public.is_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

-- Enable RLS on ALL public tables
alter table public.plan_limits enable row level security;
alter table public.profiles enable row level security;
alter table public.skills enable row level security;
alter table public.user_skills enable row level security;
alter table public.job_sources enable row level security;
alter table public.jobs enable row level security;
alter table public.resumes enable row level security;
alter table public.job_preferences enable row level security;
alter table public.job_matches enable row level security;
alter table public.cover_letters enable row level security;
alter table public.applications enable row level security;
alter table public.integrations enable row level security;
alter table public.agent_settings enable row level security;
alter table public.agent_activity_logs enable row level security;
alter table public.agent_messages enable row level security;
alter table public.interviews enable row level security;
alter table public.interview_prep_progress enable row level security;
alter table public.notifications enable row level security;
alter table public.subscriptions enable row level security;
alter table public.usage_records enable row level security;
alter table public.audit_logs enable row level security;
alter table public.worker_job_runs enable row level security;

-- Explicit table grants (supports locked-down Supabase Data API settings)
grant select on public.plan_limits, public.skills, public.jobs to anon, authenticated;
grant select, insert, update, delete on
  public.profiles,
  public.user_skills,
  public.resumes,
  public.job_preferences,
  public.job_matches,
  public.cover_letters,
  public.applications,
  public.integrations,
  public.agent_settings,
  public.agent_activity_logs,
  public.agent_messages,
  public.interviews,
  public.interview_prep_progress,
  public.notifications
to authenticated;
grant select on public.subscriptions, public.usage_records, public.audit_logs to authenticated;
grant select, insert, update, delete on public.job_sources, public.plan_limits, public.worker_job_runs to authenticated;
grant select on public.admin_user_directory to authenticated;

-- ----------------------------------------------------------------------------
-- plan_limits (public read, admin write)
-- ----------------------------------------------------------------------------
create policy "plan_limits_public_read" on public.plan_limits
  for select to anon, authenticated using (true);

create policy "plan_limits_admin_write" on public.plan_limits
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ----------------------------------------------------------------------------
-- skills (public read, admin write)
-- ----------------------------------------------------------------------------
create policy "skills_public_read" on public.skills
  for select to anon, authenticated using (true);

create policy "skills_admin_write" on public.skills
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ----------------------------------------------------------------------------
-- job_sources (admin read/write; authenticated users can view enabled sources)
-- ----------------------------------------------------------------------------
create policy "job_sources_auth_read" on public.job_sources
  for select to authenticated
  using (is_enabled = true or (select public.is_admin()));

create policy "job_sources_admin_write" on public.job_sources
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ----------------------------------------------------------------------------
-- jobs (public read for active jobs, admin full read/write)
-- ----------------------------------------------------------------------------
create policy "jobs_public_read_active" on public.jobs
  for select to anon, authenticated
  using (is_active = true or (select public.is_admin()));

create policy "jobs_admin_write" on public.jobs
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ----------------------------------------------------------------------------
-- profiles (strict user isolation; admin can view directory metadata & suspend)
-- ----------------------------------------------------------------------------
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "profiles_delete_own" on public.profiles
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- user_skills (strict user isolation)
-- ----------------------------------------------------------------------------
create policy "user_skills_select_own" on public.user_skills
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "user_skills_insert_own" on public.user_skills
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "user_skills_update_own" on public.user_skills
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "user_skills_delete_own" on public.user_skills
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- resumes (STRICT owner-only — NO admin bypass policy)
-- ----------------------------------------------------------------------------
create policy "resumes_select_own" on public.resumes
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "resumes_insert_own" on public.resumes
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "resumes_update_own" on public.resumes
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "resumes_delete_own" on public.resumes
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- job_preferences (strict owner-only)
-- ----------------------------------------------------------------------------
create policy "job_preferences_select_own" on public.job_preferences
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "job_preferences_insert_own" on public.job_preferences
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "job_preferences_update_own" on public.job_preferences
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "job_preferences_delete_own" on public.job_preferences
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- job_matches (strict owner-only)
-- ----------------------------------------------------------------------------
create policy "job_matches_select_own" on public.job_matches
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "job_matches_insert_own" on public.job_matches
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "job_matches_update_own" on public.job_matches
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "job_matches_delete_own" on public.job_matches
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- cover_letters (STRICT owner-only — NO admin bypass policy)
-- ----------------------------------------------------------------------------
create policy "cover_letters_select_own" on public.cover_letters
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "cover_letters_insert_own" on public.cover_letters
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "cover_letters_update_own" on public.cover_letters
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "cover_letters_delete_own" on public.cover_letters
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- applications (STRICT owner-only — NO admin bypass policy)
-- ----------------------------------------------------------------------------
create policy "applications_select_own" on public.applications
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "applications_insert_own" on public.applications
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "applications_update_own" on public.applications
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "applications_delete_own" on public.applications
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- integrations (STRICT owner-only — encrypted credentials never exposed to others)
-- ----------------------------------------------------------------------------
create policy "integrations_select_own" on public.integrations
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "integrations_insert_own" on public.integrations
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "integrations_update_own" on public.integrations
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "integrations_delete_own" on public.integrations
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- agent_settings, agent_activity_logs, agent_messages (STRICT owner-only)
-- ----------------------------------------------------------------------------
create policy "agent_settings_select_own" on public.agent_settings
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "agent_settings_insert_own" on public.agent_settings
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "agent_settings_update_own" on public.agent_settings
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "agent_activity_select_own" on public.agent_activity_logs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "agent_activity_insert_own" on public.agent_activity_logs
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "agent_messages_select_own" on public.agent_messages
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "agent_messages_insert_own" on public.agent_messages
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "agent_messages_delete_own" on public.agent_messages
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- interviews & interview_prep_progress (STRICT owner-only)
-- ----------------------------------------------------------------------------
create policy "interviews_select_own" on public.interviews
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "interviews_insert_own" on public.interviews
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "interviews_update_own" on public.interviews
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "interviews_delete_own" on public.interviews
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "interview_prep_select_own" on public.interview_prep_progress
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "interview_prep_insert_own" on public.interview_prep_progress
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "interview_prep_update_own" on public.interview_prep_progress
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- notifications (STRICT owner-only)
-- ----------------------------------------------------------------------------
create policy "notifications_select_own" on public.notifications
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "notifications_insert_own" on public.notifications
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "notifications_update_own" on public.notifications
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "notifications_delete_own" on public.notifications
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- subscriptions & usage_records (owner read, admin read, service_role mutates)
-- ----------------------------------------------------------------------------
create policy "subscriptions_select_own_or_admin" on public.subscriptions
  for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

create policy "usage_records_select_own_or_admin" on public.usage_records
  for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

-- ----------------------------------------------------------------------------
-- audit_logs & worker_job_runs (admin read; users can see their own audit trail)
-- ----------------------------------------------------------------------------
create policy "audit_logs_select_own_or_admin" on public.audit_logs
  for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

create policy "worker_job_runs_admin_select" on public.worker_job_runs
  for select to authenticated
  using ((select public.is_admin()));

-- ============================================================================
-- Private Supabase Storage Bucket: resumes
-- Path convention: {auth.uid()}/{timestamp}-{sanitized-filename}
-- NOTE: Upsert requires INSERT + SELECT + UPDATE policies.
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'resumes',
  'resumes',
  false,
  5242880, -- 5 MB max
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword'
  ]
)
on conflict (id) do nothing;

create policy "resumes_storage_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "resumes_storage_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "resumes_storage_update_own" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "resumes_storage_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
