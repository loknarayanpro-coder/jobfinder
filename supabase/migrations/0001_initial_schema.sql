-- ============================================================================
-- AI Job Hunter SaaS — 0001_initial_schema.sql
-- Normalized PostgreSQL schema with pgvector support, constraints, and indexes
-- ============================================================================

-- Extensions
create extension if not exists "pgcrypto";
create extension if not exists "vector";

-- Helper: updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ============================================================================
-- 1. Plan Limits (Dynamic subscription configuration — no hardcoded frontend limits)
-- ============================================================================
create table if not exists public.plan_limits (
  plan_code text primary key check (plan_code in ('free', 'pro', 'premium')),
  display_name text not null,
  price_inr_monthly integer not null default 0 check (price_inr_monthly >= 0),
  max_job_searches_daily integer not null default 5,
  max_ai_requests_daily integer not null default 10,
  max_applications_daily integer not null default 0,
  max_resumes integer not null default 2,
  auto_apply_allowed boolean not null default false,
  interview_prep_allowed boolean not null default false,
  analytics_level text not null default 'basic' check (analytics_level in ('basic', 'standard', 'advanced')),
  features jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default timezone('utc', now())
);

-- ============================================================================
-- 2. User Profiles (1:1 with auth.users)
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  phone text,
  linkedin_url text,
  github_url text,
  portfolio_url text,
  education text,
  college text,
  graduation_year integer check (graduation_year is null or (graduation_year >= 1960 and graduation_year <= 2035)),
  experience_level text not null default 'fresher' check (experience_level in ('fresher', 'entry', 'mid', 'senior', 'lead')),
  years_of_experience numeric(4,1) not null default 0 check (years_of_experience >= 0 and years_of_experience <= 60),
  headline text,
  summary text,
  projects jsonb not null default '[]'::jsonb,
  internships jsonb not null default '[]'::jsonb,
  work_experience jsonb not null default '[]'::jsonb,
  certifications jsonb not null default '[]'::jsonb,
  verified_facts_confirmed boolean not null default false,
  onboarding_completed boolean not null default false,
  onboarding_step integer not null default 1 check (onboarding_step >= 1 and onboarding_step <= 5),
  is_suspended boolean not null default false,
  suspension_reason text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_profiles_user_id on public.profiles(user_id);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 3. Skills Taxonomy & User Skills
-- ============================================================================
create table if not exists public.skills (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  category text not null default 'general',
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_skills_category on public.skills(category);

create table if not exists public.user_skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  skill_id uuid not null references public.skills(id) on delete cascade,
  proficiency text not null default 'intermediate' check (proficiency in ('beginner', 'intermediate', 'advanced', 'expert')),
  verified boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  unique (user_id, skill_id)
);

create index if not exists idx_user_skills_user_id on public.user_skills(user_id);
create index if not exists idx_user_skills_skill_id on public.user_skills(skill_id);

-- ============================================================================
-- 4. Job Sources (Permitted APIs & public boards)
-- ============================================================================
create table if not exists public.job_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  provider_type text not null check (provider_type in ('greenhouse', 'lever', 'remotive', 'arbeitnow', 'adzuna', 'linkedin_official', 'indeed_official', 'custom_feed')),
  board_identifier text not null default '',
  api_base_url text,
  is_enabled boolean not null default true,
  sync_interval_minutes integer not null default 180 check (sync_interval_minutes >= 15),
  rate_limit_per_min integer not null default 30 check (rate_limit_per_min >= 1),
  status text not null default 'healthy' check (status in ('healthy', 'degraded', 'error', 'requires_credentials', 'disabled')),
  last_synced_at timestamptz,
  last_error text,
  jobs_indexed_count integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (provider_type, board_identifier)
);

drop trigger if exists trg_job_sources_updated_at on public.job_sources;
create trigger trg_job_sources_updated_at
  before update on public.job_sources
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 5. Jobs (Canonicalized & deduplicated)
-- ============================================================================
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  external_id text not null,
  source text not null,
  source_id uuid references public.job_sources(id) on delete set null,
  company text not null,
  title text not null,
  description text not null,
  required_skills text[] not null default '{}',
  preferred_skills text[] not null default '{}',
  location text not null default 'Not specified',
  work_mode text not null default 'unknown' check (work_mode in ('remote', 'hybrid', 'onsite', 'unknown')),
  salary_min integer,
  salary_max integer,
  salary_currency text not null default 'INR',
  experience_required text,
  experience_min_years numeric(4,1),
  employment_type text not null default 'full_time' check (employment_type in ('full_time', 'part_time', 'internship', 'contract', 'freelance')),
  canonical_url text not null,
  normalized_key text not null unique,
  application_url text not null,
  application_method text not null default 'external_assisted' check (application_method in ('authorized_api', 'greenhouse_api', 'webhook_partner', 'external_assisted', 'approval_required')),
  verification_status text not null default 'verified_feed' check (verification_status in ('verified_feed', 'pending_check', 'expired', 'unavailable')),
  posted_at timestamptz,
  deadline_at timestamptz,
  expires_at timestamptz,
  last_seen_at timestamptz not null default timezone('utc', now()),
  is_active boolean not null default true,
  embedding vector(1536),
  raw_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_jobs_active_posted on public.jobs(is_active, posted_at desc) where is_active = true;
create index if not exists idx_jobs_source on public.jobs(source);
create index if not exists idx_jobs_company_title on public.jobs(lower(company), lower(title));
create index if not exists idx_jobs_canonical_url on public.jobs(canonical_url);
create index if not exists idx_jobs_work_mode on public.jobs(work_mode) where is_active = true;
create index if not exists idx_jobs_required_skills on public.jobs using gin(required_skills);

drop trigger if exists trg_jobs_updated_at on public.jobs;
create trigger trg_jobs_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 6. Resumes (Private per user, versioned, provenance-tracked)
-- ============================================================================
create table if not exists public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Primary Resume',
  file_path text,
  file_name text,
  file_size integer,
  mime_type text,
  extracted_text text,
  structured_data jsonb not null default '{}'::jsonb,
  provenance_map jsonb not null default '{}'::jsonb,
  version integer not null default 1 check (version >= 1),
  is_primary boolean not null default false,
  parent_resume_id uuid references public.resumes(id) on delete set null,
  target_job_id uuid references public.jobs(id) on delete set null,
  verified_by_user boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_resumes_user_id on public.resumes(user_id, created_at desc);

drop trigger if exists trg_resumes_updated_at on public.resumes;
create trigger trg_resumes_updated_at
  before update on public.resumes
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 7. Job Preferences (1:1 per user, configurable matching weights)
-- ============================================================================
create table if not exists public.job_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  target_roles text[] not null default '{}',
  locations text[] not null default '{}',
  work_modes text[] not null default '{remote,hybrid,onsite}',
  employment_types text[] not null default '{full_time,internship}',
  min_salary integer,
  max_salary integer,
  salary_currency text not null default 'INR',
  minimum_match_score integer not null default 60 check (minimum_match_score >= 0 and minimum_match_score <= 100),
  target_companies text[] not null default '{}',
  excluded_companies text[] not null default '{}',
  excluded_categories text[] not null default '{}',
  matching_weights jsonb not null default '{"skills":30,"experience":20,"role":15,"education":10,"projects":10,"location":5,"salary":5,"employmentType":5}'::jsonb,
  daily_application_limit integer not null default 5 check (daily_application_limit >= 0 and daily_application_limit <= 100),
  auto_apply_enabled boolean not null default false,
  notification_preferences jsonb not null default '{"email_new_matches":true,"email_application_updates":true,"email_interview_reminders":true,"email_agent_failures":true,"email_weekly_report":true,"in_app_enabled":true}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_job_preferences_updated_at on public.job_preferences;
create trigger trg_job_preferences_updated_at
  before update on public.job_preferences
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 8. Job Matches (User <-> Job computed compatibility)
-- ============================================================================
create table if not exists public.job_matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  match_score integer not null check (match_score >= 0 and match_score <= 100),
  breakdown jsonb not null default '{}'::jsonb,
  matched_skills text[] not null default '{}',
  missing_skills text[] not null default '{}',
  eligibility_concerns text[] not null default '{}',
  reasons text[] not null default '{}',
  suggested_improvements text[] not null default '{}',
  explanation text not null default '',
  semantic_similarity numeric(5,4),
  is_saved boolean not null default false,
  is_dismissed boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, job_id)
);

create index if not exists idx_job_matches_user_score on public.job_matches(user_id, match_score desc);
create index if not exists idx_job_matches_saved on public.job_matches(user_id, is_saved) where is_saved = true;

drop trigger if exists trg_job_matches_updated_at on public.job_matches;
create trigger trg_job_matches_updated_at
  before update on public.job_matches
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 9. Cover Letters
-- ============================================================================
create table if not exists public.cover_letters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete set null,
  resume_id uuid references public.resumes(id) on delete set null,
  title text not null default 'Cover Letter',
  company text not null default '',
  job_title text not null default '',
  tone text not null default 'professional' check (tone in ('professional', 'concise', 'enthusiastic')),
  content text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_cover_letters_user_id on public.cover_letters(user_id, created_at desc);

drop trigger if exists trg_cover_letters_updated_at on public.cover_letters;
create trigger trg_cover_letters_updated_at
  before update on public.cover_letters
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 10. Applications (Full lifecycle tracker + duplicate prevention)
-- ============================================================================
create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  resume_id uuid references public.resumes(id) on delete set null,
  cover_letter_id uuid references public.cover_letters(id) on delete set null,
  status text not null default 'discovered' check (status in (
    'discovered',
    'shortlisted',
    'preparing',
    'awaiting_approval',
    'applied',
    'assessment_pending',
    'interview_scheduled',
    'rejected',
    'offer_received',
    'withdrawn'
  )),
  application_mode text not null default 'assisted' check (application_mode in ('automatic', 'approval_required', 'assisted')),
  submitted_at timestamptz,
  application_url text,
  submission_reference text,
  form_answers jsonb not null default '[]'::jsonb,
  sensitive_attestations_completed boolean not null default false,
  notes text not null default '',
  idempotency_key text not null unique,
  error_message text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, job_id)
);

create index if not exists idx_applications_user_status on public.applications(user_id, status, updated_at desc);
create index if not exists idx_applications_user_submitted on public.applications(user_id, submitted_at desc) where submitted_at is not null;

drop trigger if exists trg_applications_updated_at on public.applications;
create trigger trg_applications_updated_at
  before update on public.applications
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 11. Integrations (Encrypted OAuth / API credentials)
-- ============================================================================
create table if not exists public.integrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('linkedin', 'indeed', 'greenhouse', 'lever', 'google', 'custom_webhook')),
  account_label text,
  profile_url text,
  encrypted_credentials text,
  scopes text[] not null default '{}',
  connection_status text not null default 'disconnected' check (connection_status in ('connected', 'disconnected', 'pending_verification', 'requires_partner_access', 'error')),
  metadata jsonb not null default '{}'::jsonb,
  last_synced_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, provider)
);

create index if not exists idx_integrations_user_id on public.integrations(user_id);

drop trigger if exists trg_integrations_updated_at on public.integrations;
create trigger trg_integrations_updated_at
  before update on public.integrations
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 12. Personal AI Job Agent (Settings, Activity Logs, Chat History)
-- ============================================================================
create table if not exists public.agent_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  search_frequency text not null default 'daily' check (search_frequency in ('hourly', 'every_6h', 'daily', 'weekly')),
  max_applications_daily integer not null default 5 check (max_applications_daily >= 0 and max_applications_daily <= 50),
  auto_apply_mode text not null default 'approval_required' check (auto_apply_mode in ('automatic', 'approval_required', 'assisted')),
  minimum_match_score integer not null default 65 check (minimum_match_score >= 0 and minimum_match_score <= 100),
  paused boolean not null default false,
  career_goals text not null default '',
  last_run_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_agent_settings_updated_at on public.agent_settings;
create trigger trg_agent_settings_updated_at
  before update on public.agent_settings
  for each row execute function public.set_updated_at();

create table if not exists public.agent_activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  status text not null check (status in ('info', 'running', 'success', 'warning', 'error', 'paused')),
  description text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_agent_activity_user_created on public.agent_activity_logs(user_id, created_at desc);

create table if not exists public.agent_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  action_result jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_agent_messages_user_created on public.agent_messages(user_id, created_at asc);

-- ============================================================================
-- 13. Interviews & Preparation Progress
-- ============================================================================
create table if not exists public.interviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid references public.applications(id) on delete set null,
  job_id uuid references public.jobs(id) on delete set null,
  company text not null default '',
  role_title text not null default '',
  scheduled_at timestamptz,
  interview_type text not null default 'technical' check (interview_type in ('screening', 'technical', 'dsa', 'system_design', 'hr', 'mock', 'final')),
  status text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled', 'rescheduled')),
  notes text not null default '',
  prep_questions jsonb not null default '[]'::jsonb,
  mock_sessions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_interviews_user_scheduled on public.interviews(user_id, scheduled_at asc);

drop trigger if exists trg_interviews_updated_at on public.interviews;
create trigger trg_interviews_updated_at
  before update on public.interviews
  for each row execute function public.set_updated_at();

create table if not exists public.interview_prep_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null,
  topic text not null,
  questions_attempted integer not null default 0,
  correct_count integer not null default 0,
  average_score numeric(5,2) not null default 0,
  weak_areas text[] not null default '{}',
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, category, topic)
);

create index if not exists idx_interview_prep_user_id on public.interview_prep_progress(user_id);

-- ============================================================================
-- 14. Notifications
-- ============================================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null default 'info' check (type in ('new_match', 'application_update', 'interview_reminder', 'agent_alert', 'weekly_report', 'system', 'info')),
  title text not null,
  message text not null,
  action_url text,
  is_read boolean not null default false,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_notifications_user_unread on public.notifications(user_id, created_at desc) where is_read = false;
create index if not exists idx_notifications_user_created on public.notifications(user_id, created_at desc);

-- ============================================================================
-- 15. Subscriptions & Usage Metering (Razorpay-ready)
-- ============================================================================
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  plan_code text not null default 'free' references public.plan_limits(plan_code),
  status text not null default 'active' check (status in ('active', 'trialing', 'past_due', 'cancelled', 'expired')),
  razorpay_customer_id text,
  razorpay_subscription_id text,
  razorpay_order_id text,
  razorpay_payment_id text,
  current_period_start timestamptz not null default timezone('utc', now()),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_subscriptions_updated_at on public.subscriptions;
create trigger trg_subscriptions_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

create table if not exists public.usage_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  metric text not null check (metric in ('job_search', 'ai_request', 'application_auto', 'resume_generation')),
  period_key text not null, -- e.g. '2026-12-26'
  count integer not null default 0 check (count >= 0),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, metric, period_key)
);

create index if not exists idx_usage_records_lookup on public.usage_records(user_id, metric, period_key);

-- ============================================================================
-- 16. Audit Logs & Worker Telemetry
-- ============================================================================
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  actor_type text not null default 'user' check (actor_type in ('user', 'agent', 'admin', 'system', 'worker')),
  action text not null,
  resource_type text not null,
  resource_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_audit_logs_user_created on public.audit_logs(user_id, created_at desc);
create index if not exists idx_audit_logs_action_created on public.audit_logs(action, created_at desc);

create table if not exists public.worker_job_runs (
  id uuid primary key default gen_random_uuid(),
  queue_name text not null,
  job_id text not null,
  job_name text not null,
  status text not null check (status in ('queued', 'active', 'completed', 'failed', 'dead_letter')),
  attempts integer not null default 0,
  error_message text,
  duration_ms integer,
  metadata jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default timezone('utc', now()),
  finished_at timestamptz
);

create index if not exists idx_worker_job_runs_status on public.worker_job_runs(status, started_at desc);
create index if not exists idx_worker_job_runs_queue on public.worker_job_runs(queue_name, started_at desc);

-- ============================================================================
-- 17. Signup Provisioning Trigger (Strictly scoped, minimal SECURITY DEFINER)
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')
  )
  on conflict (user_id) do nothing;

  insert into public.job_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.agent_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.subscriptions (user_id, plan_code, status)
  values (new.id, 'free', 'active')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

-- Never expose trigger helper to public API callers
revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- 18. Semantic Vector Similarity Helper (SECURITY INVOKER — respects RLS)
-- ============================================================================
create or replace function public.match_jobs_semantic(
  query_embedding vector(1536),
  match_count integer default 25
)
returns table (
  id uuid,
  similarity double precision
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    j.id,
    1 - (j.embedding <=> query_embedding) as similarity
  from public.jobs j
  where j.is_active = true
    and j.embedding is not null
  order by j.embedding <=> query_embedding
  limit least(greatest(match_count, 1), 100);
$$;

-- ============================================================================
-- 19. Admin Aggregate Metrics View (No private resumes, cover letters, or creds)
-- ============================================================================
create or replace view public.admin_user_directory
with (security_invoker = true) as
select
  p.user_id,
  p.full_name,
  p.email,
  p.experience_level,
  p.onboarding_completed,
  p.is_suspended,
  p.created_at,
  s.plan_code,
  s.status as subscription_status
from public.profiles p
left join public.subscriptions s on s.user_id = p.user_id;
