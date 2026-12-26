import { createAdminClient } from "@/lib/supabase/admin";
import { isServiceRoleConfigured, isSupabaseConfigured } from "@/lib/env";

const REDACTED_KEYS = new Set([
  "password",
  "token",
  "access_token",
  "refresh_token",
  "api_key",
  "apikey",
  "secret",
  "encrypted_credentials",
  "authorization",
  "cookie",
  "session",
  "ssn",
  "pan",
  "credit_card",
]);

/**
 * Recursively strips sensitive keys before persisting or logging metadata.
 */
export function sanitizeMetadata(
  input: Record<string, unknown> | undefined | null
): Record<string, unknown> {
  if (!input) return {};
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    const lower = k.toLowerCase();
    if (
      REDACTED_KEYS.has(lower) ||
      lower.includes("password") ||
      lower.includes("secret") ||
      lower.includes("token") ||
      lower.includes("credential")
    ) {
      result[k] = "[REDACTED]";
      continue;
    }
    if (v && typeof v === "object" && !Array.isArray(v)) {
      result[k] = sanitizeMetadata(v as Record<string, unknown>);
    } else if (typeof v === "string" && v.length > 500) {
      result[k] = `${v.slice(0, 500)}…[truncated]`;
    } else {
      result[k] = v;
    }
  }
  return result;
}

export async function recordAuditLog(params: {
  userId?: string | null;
  actorType: "user" | "agent" | "admin" | "system" | "worker";
  action: string;
  resourceType: string;
  resourceId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  if (!isSupabaseConfigured() || !isServiceRoleConfigured()) return;
  try {
    const admin = createAdminClient();
    await admin.from("audit_logs").insert({
      user_id: params.userId ?? null,
      actor_type: params.actorType,
      action: params.action,
      resource_type: params.resourceType,
      resource_id: params.resourceId ?? null,
      metadata: sanitizeMetadata(params.metadata),
    });
  } catch {
    // Audit write failures must not break user transactions
  }
}
