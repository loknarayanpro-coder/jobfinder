# AI Job Hunter SaaS

Production-ready multi-user AI career assistant built with **Next.js (App Router, TypeScript)**, **Tailwind CSS v4**, **Supabase (PostgreSQL + pgvector + Auth + Storage + RLS)**, **OpenAI API**, **BullMQ + Redis**, and **Razorpay**.

## Key Features

- **Real Authentication & Tenant Isolation**: Email/password registration with verification, Google OAuth, forgot/reset password, protected routes via Next.js middleware, and strict Supabase Row Level Security on every table (`app_metadata.role` for admin checks — never `user_metadata`).
- **Guided 5-Step Onboarding**: PDF/DOCX resume upload with server-side text extraction (`pdf-parse` / `mammoth`), structured OpenAI extraction, explicit user verification of all 19 profile fields, and preference setup.
- **Permitted Job Discovery Engine**: Dedicated connectors for real public JSON feeds (**Greenhouse**, **Lever**, **Remotive**, **Arbeitnow**) plus credential-gated **Adzuna**, **LinkedIn Official OAuth (OIDC)**, and **Indeed Partner API** connectors. Zero scraping, canonical URL deduplication, and expiration sweeps.
- **Explainable Job Matching Engine**: Configurable 8-dimension weighted scoring (default 30/20/15/10/10/5/5/5) + optional OpenAI vector embedding similarity. Explicitly separates similarity from eligibility concerns.
- **Personal AI Job Agent**: Independent conversational assistant per user with master pause/resume switch, daily quota limits, activity logs, and structured DB actions.
- **Provenance-Safe Resume Studio**: Versioned resumes, AI job-specific tailoring that filters out any unverified skills/projects, live preview, and ATS-clean PDF export (`pdf-lib`).
- **AI Cover Letter Generator**: Grounded in verified profile facts with `professional`, `concise`, and `enthusiastic` styles.
- **Policy-Gated Application Engine**: Mode A (Automatic — authorized APIs only), Mode B (Approval required — default), Mode C (Assisted fallback). Enforces duplicate blocking, active-listing check, quota checks, and explicit sensitive attestations.
- **Application Tracker**: Kanban & Table views across all 10 lifecycle stages.
- **AI Interview Preparation**: Job-specific, Java, DSA, Frontend, MCQ, HR, and company-specific question generation + AI mock interview evaluation with weak-area tracking.
- **Admin Dashboard**: Role-gated metrics, user suspension, job source sync controls, plan limit configuration, and worker telemetry — without unrestricted access to private resumes or cover letters.
- **Background Worker**: Standalone Node.js BullMQ + Redis worker (`worker/index.ts`) with retries, exponential backoff, dead-letter queue, repeatable schedules, and `/health` check endpoint.
- **Monetization**: Dynamic DB-driven plan limits (`plan_limits`) and Razorpay server-side order creation + HMAC-SHA256 webhook verification.

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env.local

# 3. Apply Supabase database migrations and seed data
# Run in Supabase SQL Editor in order:
#   supabase/migrations/0001_initial_schema.sql
#   supabase/migrations/0002_rls_and_storage.sql
#   supabase/seed.sql

# 4. Run development server
npm run dev

# 5. (Optional) Start Redis + Background Worker
docker compose up -d redis
npm run worker:dev
```

## Verification Commands

```bash
npm run typecheck
npm run test
npm run lint
npm run build
npm run worker:build
```

## Documentation

- [API Documentation](docs/API.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Testing Instructions](docs/TESTING.md)
- [Production Readiness Checklist](docs/PRODUCTION_CHECKLIST.md)
