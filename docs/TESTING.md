# Testing Instructions

## Automated Unit & Policy Tests (Vitest)

```bash
npm run test
```

Covers:
- Canonical URL normalization & duplicate key generation
- Skill extraction, salary parsing (INR LPA & USD), experience parsing
- 8-dimension weighted matching engine & seniority mismatch eligibility warning
- Application automation policy engine (LinkedIn assisted fallback, duplicate block, sensitive attestation gating)
- AES-256-GCM encryption/decryption roundtrip
- Constant-time HMAC-SHA256 Razorpay signature verification
- Audit log secret redaction
- Resume file type & 5 MB size validation
- Zod schema validation (matching weights summing to 100%, unsafe URL rejection)

## Static Verification

```bash
npm run typecheck
npm run worker:build
npm run lint
npm run build
```

## Manual End-to-End Test Plan (Sandbox / Staging)

1. Register User A & User B with separate emails; verify email confirmation flow.
2. Upload a real PDF/DOCX resume for User A during `/onboarding` and verify extracted fields.
3. Log in as User B and confirm RLS isolation: User B cannot fetch User A's resumes, applications, cover letters, or agent messages via API or Supabase REST.
4. Click **Sync live jobs** on `/jobs` and verify real postings load from Greenhouse/Lever/Remotive/Arbeitnow without duplicates.
5. Prepare an application on a LinkedIn URL and confirm automatic fallback to `assisted` mode.
6. Test `/api/billing/razorpay` using Razorpay **Test Mode** keys before switching to live keys.
7. Export data via `/settings` → Export JSON and verify encrypted credentials are NOT included.
