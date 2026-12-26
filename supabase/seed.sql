-- ============================================================================
-- AI Job Hunter SaaS — seed.sql
-- Static reference data ONLY: subscription plans, skills taxonomy, and
-- officially permitted public job board sources. (NO fabricated job listings!)
-- ============================================================================

insert into public.plan_limits (
  plan_code, display_name, price_inr_monthly,
  max_job_searches_daily, max_ai_requests_daily, max_applications_daily, max_resumes,
  auto_apply_allowed, interview_prep_allowed, analytics_level, features
)
values
  (
    'free', 'Free', 0,
    5, 10, 0, 2,
    false, false, 'basic',
    '["Public job discovery (5 syncs/day)","Deterministic match scoring","2 resume versions","Manual & assisted application tracking"]'::jsonb
  ),
  (
    'pro', 'Pro', 999,
    30, 100, 15, 10,
    true, true, 'standard',
    '["30 job searches/day across all connected sources","AI resume tailoring & keyword optimization","AI cover letter generator","15 authorized automated/approval applications/day","Full Kanban tracker & interview prep"]'::jsonb
  ),
  (
    'premium', 'Premium', 2499,
    100, 500, 50, 50,
    true, true, 'advanced',
    '["High-frequency personal AI job agent","50 authorized applications/day","AI mock interviews with rubric scoring","Advanced conversion & match analytics","Priority BullMQ worker queue"]'::jsonb
  )
on conflict (plan_code) do update set
  display_name = excluded.display_name,
  price_inr_monthly = excluded.price_inr_monthly,
  max_job_searches_daily = excluded.max_job_searches_daily,
  max_ai_requests_daily = excluded.max_ai_requests_daily,
  max_applications_daily = excluded.max_applications_daily,
  max_resumes = excluded.max_resumes,
  auto_apply_allowed = excluded.auto_apply_allowed,
  interview_prep_allowed = excluded.interview_prep_allowed,
  analytics_level = excluded.analytics_level,
  features = excluded.features;

-- Skills taxonomy
insert into public.skills (name, category) values
  ('Java', 'backend'),
  ('Spring Boot', 'backend'),
  ('Microservices', 'backend'),
  ('REST API', 'backend'),
  ('GraphQL', 'backend'),
  ('Node.js', 'backend'),
  ('Express.js', 'backend'),
  ('Python', 'backend'),
  ('Django', 'backend'),
  ('FastAPI', 'backend'),
  ('Go', 'backend'),
  ('C++', 'systems'),
  ('C#', 'backend'),
  ('.NET', 'backend'),
  ('SQL', 'database'),
  ('PostgreSQL', 'database'),
  ('MySQL', 'database'),
  ('MongoDB', 'database'),
  ('Redis', 'database'),
  ('Hibernate', 'backend'),
  ('Maven', 'tools'),
  ('Gradle', 'tools'),
  ('JavaScript', 'frontend'),
  ('TypeScript', 'frontend'),
  ('React', 'frontend'),
  ('Next.js', 'frontend'),
  ('Vue.js', 'frontend'),
  ('Angular', 'frontend'),
  ('HTML', 'frontend'),
  ('CSS', 'frontend'),
  ('Tailwind CSS', 'frontend'),
  ('Redux', 'frontend'),
  ('Data Structures', 'cs_fundamentals'),
  ('Algorithms', 'cs_fundamentals'),
  ('System Design', 'cs_fundamentals'),
  ('OOP', 'cs_fundamentals'),
  ('Docker', 'devops'),
  ('Kubernetes', 'devops'),
  ('AWS', 'cloud'),
  ('Azure', 'cloud'),
  ('GCP', 'cloud'),
  ('CI/CD', 'devops'),
  ('Git', 'tools'),
  ('Linux', 'systems'),
  ('Terraform', 'devops'),
  ('JUnit', 'testing'),
  ('Jest', 'testing'),
  ('Playwright', 'testing'),
  ('Selenium', 'testing'),
  ('Kafka', 'data'),
  ('Spark', 'data'),
  ('Machine Learning', 'ai'),
  ('OpenAI API', 'ai'),
  ('LangChain', 'ai'),
  ('PyTorch', 'ai'),
  ('NLP', 'ai'),
  ('Supabase', 'cloud'),
  ('Prisma', 'database')
on conflict (name) do nothing;

-- Permitted public job board sources (Real public JSON APIs — NO scraping)
insert into public.job_sources (name, provider_type, board_identifier, api_base_url, is_enabled, sync_interval_minutes, rate_limit_per_min, status)
values
  ('Remotive Public Remote Jobs', 'remotive', 'software-dev', 'https://remotive.com/api/remote-jobs', true, 180, 20, 'healthy'),
  ('Arbeitnow Public Job Board', 'arbeitnow', 'default', 'https://www.arbeitnow.com/api/job-board-api', true, 180, 20, 'healthy'),
  ('Greenhouse — Stripe (Public Board)', 'greenhouse', 'stripe', 'https://boards-api.greenhouse.io/v1/boards/stripe/jobs', true, 360, 30, 'healthy'),
  ('Greenhouse — Razorpay (Public Board)', 'greenhouse', 'razorpaysoftwareprivatelimited', 'https://boards-api.greenhouse.io/v1/boards/razorpaysoftwareprivatelimited/jobs', true, 360, 30, 'healthy'),
  ('Greenhouse — GitLab (Public Board)', 'greenhouse', 'gitlab', 'https://boards-api.greenhouse.io/v1/boards/gitlab/jobs', true, 360, 30, 'healthy'),
  ('Lever — Atlassian (Public Board)', 'lever', 'atlassian', 'https://api.lever.co/v0/postings/atlassian', true, 360, 30, 'healthy'),
  ('Adzuna API (Authorized)', 'adzuna', 'in', 'https://api.adzuna.com/v1/api/jobs', false, 240, 20, 'requires_credentials'),
  ('LinkedIn Official Partner API', 'linkedin_official', 'official', null, false, 360, 10, 'requires_credentials'),
  ('Indeed Authorized Publisher API', 'indeed_official', 'official', null, false, 360, 10, 'requires_credentials')
on conflict (provider_type, board_identifier) do nothing;
