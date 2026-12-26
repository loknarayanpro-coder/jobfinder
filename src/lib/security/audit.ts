import { dbQuery, isDatabaseConfigured } from "@/lib/db/pool";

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
  if (!isDatabaseConfigured()) return;
  try {
    await dbQuery(
      `INSERT INTO public.audit_logs (user_id, actor_type, action, resource_type, resource_id, metadata)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        params.userId ?? null,
        params.actorType,
        params.action,
        params.resourceType,
        params.resourceId ?? null,
        JSON.stringify(sanitizeMetadata(params.metadata)),
      ]
    );
  } catch {
    // Non-fatal
  }
}
