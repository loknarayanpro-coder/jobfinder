/**
 * Server-side environment configuration checks.
 * NEVER import server-only secrets into client components.
 */
export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("postgres"));
}

export function isNeonAuthConfigured(): boolean {
  return Boolean(process.env.NEON_AUTH_BASE_URL && process.env.NEON_AUTH_BASE_URL.startsWith("http"));
}

export function isOpenAIConfigured(): boolean {
  const key = process.env.OPENAI_API_KEY;
  return Boolean(key && key.startsWith("sk-") && key.length > 20);
}

export function isRedisConfigured(): boolean {
  return Boolean(process.env.REDIS_URL);
}

export function isResendConfigured(): boolean {
  const key = process.env.RESEND_API_KEY;
  return Boolean(key && key.startsWith("re_") && key.length > 10);
}

export function isRazorpayConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
  );
}

export function isLinkedInOAuthConfigured(): boolean {
  return Boolean(
    process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET
  );
}

export function isIndeedConfigured(): boolean {
  return Boolean(
    process.env.INDEED_CLIENT_ID &&
      process.env.INDEED_CLIENT_SECRET &&
      process.env.INDEED_PUBLISHER_ID
  );
}

export function isAdzunaConfigured(): boolean {
  return Boolean(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY);
}

export function getAppUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(
    /\/$/,
    ""
  );
}

export function getSystemStatusSummary() {
  return {
    neonPostgres: isDatabaseConfigured(),
    neonAuth: isNeonAuthConfigured(),
    openai: isOpenAIConfigured(),
    redis: isRedisConfigured(),
    resend: isResendConfigured(),
    razorpay: isRazorpayConfigured(),
    linkedinOAuth: isLinkedInOAuthConfigured(),
    indeedApi: isIndeedConfigured(),
    adzunaApi: isAdzunaConfigured(),
  };
}
