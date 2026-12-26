# API Documentation — AI Job Hunter SaaS

All `/api/*` endpoints (except `/api/health` and `/api/billing/razorpay/webhook`) enforce:
- Supabase Auth session verification (`401` if unauthenticated)
- Same-origin CSRF verification on mutating methods (`POST`, `PUT`, `PATCH`, `DELETE`)
- Fixed-window rate limiting (`429` with `Retry-After`)
- Strict Zod input validation (`400` on invalid payload)
- Row Level Security scoping to the authenticated user

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/api/health` | Public | Returns service configuration readiness flags (no secrets) |
| `GET` | `/api/profile` | User | Fetch profile, normalized skills, preferences, subscription & admin flag |
| `PATCH` | `/api/profile` | User | Update profile fields, experience, projects & sync `user_skills` |
| `GET/PATCH` | `/api/preferences` | User | Read or update job preferences & matching weights (must sum to 100%) |
| `GET` | `/api/resumes` | User | List user's versioned resumes |
| `POST` | `/api/resumes` | User | Upload PDF/DOCX (`multipart/form-data`, max 5 MB), extract text & optional AI parse |
| `POST` | `/api/resumes/tailor` | User | Generate provenance-verified job-specific resume version via OpenAI |
| `GET` | `/api/resumes/:id` | User | Download ATS-clean PDF generated via `pdf-lib` |
| `PATCH/DELETE` | `/api/resumes/:id` | User | Update metadata/structured data or delete resume + storage object |
| `GET` | `/api/jobs` | User | Query active indexed jobs joined with user's `job_matches` & `applications` |
| `POST` | `/api/jobs/sync` | User | Sync permitted job sources (or enqueue to BullMQ when `async: true`) & recompute matches |
| `POST` | `/api/jobs/:id/save` | User | Save or dismiss a job match |
| `GET/POST` | `/api/cover-letters` | User | List or generate grounded AI cover letters |
| `PATCH/DELETE` | `/api/cover-letters/:id` | User | Edit or delete a cover letter |
| `GET/POST` | `/api/applications` | User | List tracked applications or prepare a new application through the Policy Engine |
| `PATCH/DELETE` | `/api/applications/:id` | User | Update status, notes, approve `awaiting_approval` items, or delete |
| `GET/PATCH` | `/api/agent/settings` | User | Get/update AI agent settings, pause/resume master switch, activity logs & messages |
| `POST` | `/api/agent/chat` | User | Send command to user's personal AI agent (real DB queries & actions) |
| `GET/POST` | `/api/interviews` | User | List interviews/progress, schedule interviews, or generate AI question sets |
| `POST` | `/api/interviews/evaluate` | User | Evaluate mock interview answer & update progress/weak areas |
| `GET` | `/api/analytics` | User | Real KPIs, 14-day submission cadence, status breakdown, source yield & funnel |
| `GET/POST` | `/api/integrations` | User | Read provider status, save LinkedIn URL/encrypted creds, or disconnect |
| `GET` | `/api/integrations/linkedin/start` | User | Start official LinkedIn OIDC OAuth (`openid profile email`) |
| `GET` | `/api/integrations/linkedin/callback` | User | Verify CSRF state & exchange code for encrypted token |
| `GET/PATCH` | `/api/notifications` | User | Fetch notifications or mark individual/all read |
| `POST/PUT` | `/api/billing/razorpay` | User | Create Razorpay order (DB-priced) & verify HMAC-SHA256 payment signature |
| `POST` | `/api/billing/razorpay/webhook` | Signature | Verified Razorpay webhook handler (`payment.captured`) |
| `GET` | `/api/account/export` | User | Download full JSON export of user data (excludes encrypted secrets) |
| `DELETE` | `/api/account/delete` | User | Requires `{ confirm: "DELETE_MY_ACCOUNT" }`; removes files, signs out, deletes auth user |
| `GET/PATCH` | `/api/admin/overview` | Admin | System metrics, user metadata directory, suspend/unsuspend, update `plan_limits` |
| `POST` | `/api/admin/sources` | Admin | Add, toggle, or trigger sync on job source connectors |
