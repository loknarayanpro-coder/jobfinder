# Deployment Instructions

## 1. Supabase (Database, Auth & Storage)

1. Create a new Supabase project.
2. Open **SQL Editor** and execute in order:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_and_storage.sql`
   - `supabase/seed.sql`
3. Under **Authentication → Providers**, enable:
   - Email (confirm email enabled)
   - Google OAuth (configure callback URL: `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`)
4. Under **Authentication → URL Configuration**, set Site URL to your production Vercel URL and add `/auth/callback` to Redirect URLs.
5. To grant an account administrator access, set `raw_app_meta_data` (NOT `user_metadata`!):
   ```sql
   update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
   where email = 'admin@yourdomain.com';
   ```

## 2. Redis (Managed)

Provision a Redis-compatible instance (Upstash Redis, Redis Cloud, Railway, or Render Redis) and copy its `REDIS_URL`.

## 3. Frontend & API (Vercel)

1. Import the repository into Vercel.
2. Set all required environment variables from `.env.example` (never prefix `SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`, `ENCRYPTION_KEY`, `RAZORPAY_KEY_SECRET`, or `REDIS_URL` with `NEXT_PUBLIC_`).
3. Deploy using the default Next.js build command (`npm run build`).

## 4. Background Worker Service (Railway / Render / Fly.io / VPS)

Deploy `Dockerfile.worker` with the same server environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`, `REDIS_URL`, `RESEND_API_KEY`, `WORKER_CONCURRENCY`, `WORKER_HEALTH_PORT=4001`).

Verify worker liveness via `GET http://<worker-host>:4001/health`.

## 5. Razorpay Webhooks

Configure webhook URL `https://yourdomain.com/api/billing/razorpay/webhook` for `payment.captured` events using `RAZORPAY_WEBHOOK_SECRET`.
