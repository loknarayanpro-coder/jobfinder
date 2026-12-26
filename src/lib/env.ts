/**
 * Server-side environment configuration check.
 * NEVER import server-only secrets into client components.
 */
export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(
    url &&
      anon &&
      !url.includes("YOUR_PROJECT_REF") &&
      url.startsWith("http")
  );
}

export function isServiceRoleConfigured(): boolean {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return Boolean(key && !key.startsWith("your-supabase-"));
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
    supabase: isSupabaseConfigured(),
    supabaseAdmin: isServiceRoleConfigured(),
    openai: isOpenAIConfigured(),
    redis: isRedisConfigured(),
    resend: isResendConfigured(),
    razorpay: isRazorpayConfigured(),
    linkedinOAuth: isLinkedInOAuthConfigured(),
    indeedApi: isIndeedConfigured(),
    adzunaApi: isAdzunaConfigured(),
  };
}
