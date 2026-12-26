import { dbQuery, isDatabaseConfigured } from "@/lib/db/pool";

export interface AuthUserLike {
  id: string;
  email?: string | null;
  name?: string | null;
  role?: string | null;
}

const provisionedCache = new Set<string>();

/**
 * Ensures initial profile, job_preferences, agent_settings, and free subscription
 * rows exist for a Neon Auth user (idempotent, runs once per cold instance).
 */
export async function ensureUserProvisioned(user: AuthUserLike): Promise<void> {
  if (!isDatabaseConfigured() || provisionedCache.has(user.id)) return;
  try {
    await dbQuery(
      `INSERT INTO public.profiles (user_id, email, full_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO NOTHING`,
      [user.id, user.email ?? "", user.name ?? ""]
    );
    await dbQuery(
      `INSERT INTO public.job_preferences (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO NOTHING`,
      [user.id]
    );
    await dbQuery(
      `INSERT INTO public.agent_settings (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO NOTHING`,
      [user.id]
    );
    await dbQuery(
      `INSERT INTO public.subscriptions (user_id, plan_code, status)
       VALUES ($1, 'free', 'active')
       ON CONFLICT (user_id) DO NOTHING`,
      [user.id]
    );
    provisionedCache.add(user.id);
  } catch {
    // Non-fatal if user row not yet committed
  }
}
