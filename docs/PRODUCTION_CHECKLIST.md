# Production Readiness Checklist

- [ ] Supabase migrations `0001_initial_schema.sql`, `0002_rls_and_storage.sql`, and `seed.sql` applied on production database.
- [ ] RLS verified enabled on all 22 tables in `public` schema (`supabase db advisors` passes with no warnings).
- [ ] Admin role assigned strictly via `auth.users.raw_app_meta_data` (never `user_metadata`).
- [ ] Strong 32-byte hex `ENCRYPTION_KEY` generated via `openssl rand -hex 32` and stored in server env only.
- [ ] `SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`, `RESEND_API_KEY`, and `RAZORPAY_KEY_SECRET` never exposed to browser bundle.
- [ ] Managed Redis running and BullMQ worker container healthy (`/health` returning HTTP 200).
- [ ] Resend sender domain verified (SPF/DKIM/DMARC) for email notifications.
- [ ] Razorpay live keys + webhook secret configured and tested end-to-end.
- [ ] Google OAuth & LinkedIn OIDC redirect URIs registered for production domain.
- [ ] Error monitoring (e.g., Sentry) and uptime alerts attached to `/api/health` and worker `/health`.
- [ ] Periodic database backups and storage retention policy configured in Supabase.
