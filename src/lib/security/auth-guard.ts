import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { ensureUserProvisioned, type AuthUserLike } from "@/lib/auth/provision";
import { getAppUrl, isDatabaseConfigured, isNeonAuthConfigured } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

export interface AuthContext {
  user: AuthUserLike;
  isAdmin: boolean;
}

export function isUserAdmin(user: AuthUserLike | null | undefined): boolean {
  if (!user) return false;
  return user.role === "admin";
}

export function verifySameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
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
  if (!isDatabaseConfigured() || !isNeonAuthConfigured()) {
    return {
      ctx: null,
      error: NextResponse.json(
        {
          error: "Neon database or Neon Auth environment variables are missing.",
          code: "NEON_NOT_CONFIGURED",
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

  const { data: session, error } = await auth.getSession();
  const user = session?.user as AuthUserLike | undefined;

  if (error || !user?.id) {
    return {
      ctx: null,
      error: NextResponse.json({ error: "Authentication required" }, { status: 401 }),
    };
  }

  await ensureUserProvisioned(user);

  const admin = isUserAdmin(user);
  if (options?.requireAdmin && !admin) {
    return {
      ctx: null,
      error: NextResponse.json({ error: "Administrator access required" }, { status: 403 }),
    };
  }

  return {
    ctx: { user, isAdmin: admin },
    error: null,
  };
}
