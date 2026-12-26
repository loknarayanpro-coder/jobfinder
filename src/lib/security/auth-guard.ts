import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured, getAppUrl } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

export interface AuthContext {
  user: User;
  isAdmin: boolean;
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>;
}

export function isUserAdmin(user: User | null | undefined): boolean {
  if (!user) return false;
  // Strictly read app_metadata — NEVER user_metadata (user-editable!)
  return user.app_metadata?.role === "admin";
}

export function verifySameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // Non-browser / same-origin fetch without Origin header
  const allowedOrigin = new URL(getAppUrl()).origin;
  try {
    const reqOrigin = new URL(origin).origin;
    const hostHeader = request.headers.get("host");
    if (reqOrigin === allowedOrigin) return true;
    if (hostHeader && new URL(origin).host === hostHeader) return true;
    return false;
  } catch {
    return false;
  }
}

export async function requireAuth(
  request?: Request,
  options?: { rateLimit?: number; windowSeconds?: number; requireAdmin?: boolean }
): Promise<{ ctx: AuthContext; error: null } | { ctx: null; error: NextResponse }> {
  if (!isSupabaseConfigured()) {
    return {
      ctx: null,
      error: NextResponse.json(
        {
          error: "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.",
          code: "SUPABASE_NOT_CONFIGURED",
        },
        { status: 503 }
      ),
    };
  }

  if (request) {
    const method = request.method.toUpperCase();
    if (["POST", "PUT", "PATCH", "DELETE"].includes(method) && !verifySameOrigin(request)) {
      return {
        ctx: null,
        error: NextResponse.json({ error: "Invalid request origin (CSRF check failed)" }, { status: 403 }),
      };
    }

    const ip = getClientIp(request);
    const rl = await checkRateLimit(
      `api:${new URL(request.url).pathname}:${ip}`,
      options?.rateLimit ?? 60,
      options?.windowSeconds ?? 60
    );
    if (!rl.allowed) {
      return {
        ctx: null,
        error: NextResponse.json(
          { error: "Rate limit exceeded. Please try again shortly." },
          {
            status: 429,
            headers: {
              "X-RateLimit-Limit": String(rl.limit),
              "X-RateLimit-Remaining": "0",
              "Retry-After": String(Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000))),
            },
          }
        ),
      };
    }
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      ctx: null,
      error: NextResponse.json({ error: "Authentication required" }, { status: 401 }),
    };
  }

  const admin = isUserAdmin(user);
  if (options?.requireAdmin && !admin) {
    return {
      ctx: null,
      error: NextResponse.json({ error: "Administrator access required" }, { status: 403 }),
    };
  }

  return {
    ctx: { user, isAdmin: admin, supabase },
    error: null,
  };
}
