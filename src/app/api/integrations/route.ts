import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { integrationUpdateSchema } from "@/lib/validation/schemas";
import { encryptSecret } from "@/lib/security/encryption";
import { isAdzunaConfigured, isIndeedConfigured, isLinkedInOAuthConfigured, isRazorpayConfigured } from "@/lib/env";
import { recordAuditLog } from "@/lib/security/audit";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const [integrations, sources, plans, subscription] = await Promise.all([
    dbQuery(
      `SELECT id, provider, account_label, profile_url, scopes, connection_status, metadata, last_synced_at, updated_at
       FROM public.integrations WHERE user_id = $1`,
      [user.id]
    ),
    dbQuery(
      "SELECT id, name, provider_type, board_identifier, is_enabled, status, last_synced_at, jobs_indexed_count FROM public.job_sources ORDER BY name"
    ),
    dbQuery("SELECT * FROM public.plan_limits ORDER BY price_inr_monthly ASC"),
    dbQueryOne("SELECT * FROM public.subscriptions WHERE user_id = $1", [user.id]),
  ]);

  return NextResponse.json({
    integrations,
    sources,
    plans,
    subscription,
    providerReadiness: {
      linkedinOAuth: isLinkedInOAuthConfigured(),
      indeedPartnerApi: isIndeedConfigured(),
      adzunaApi: isAdzunaConfigured(),
      razorpay: isRazorpayConfigured(),
    },
  });
}

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = integrationUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 });
  }

  const { provider, profile_url, account_label, api_key, webhook_url, disconnect } = parsed.data;
  if (disconnect) {
    await dbQuery(
      "UPDATE public.integrations SET connection_status='disconnected', encrypted_credentials=NULL, updated_at=now() WHERE user_id=$1 AND provider=$2",
      [user.id, provider]
    );
    await recordAuditLog({ userId: user.id, actorType: "user", action: "integration.disconnected", resourceType: "integration", metadata: { provider } });
    return NextResponse.json({ status: "disconnected", provider });
  }

  let encryptedCreds: string | null = null;
  if (api_key || webhook_url) {
    try {
      encryptedCreds = encryptSecret(JSON.stringify({ api_key: api_key ?? null, webhook_url: webhook_url ?? null }));
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : "Encryption key missing." }, { status: 503 });
    }
  }

  let connectionStatus = "connected";
  if (provider === "linkedin" && !isLinkedInOAuthConfigured()) {
    connectionStatus = profile_url ? "pending_verification" : "requires_partner_access";
  } else if (provider === "indeed" && !isIndeedConfigured() && !api_key) {
    connectionStatus = "requires_partner_access";
  }

  const integration = await dbQueryOne(
    `INSERT INTO public.integrations (user_id, provider, profile_url, account_label, encrypted_credentials, connection_status)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (user_id, provider) DO UPDATE SET
       profile_url = EXCLUDED.profile_url,
       account_label = COALESCE(EXCLUDED.account_label, public.integrations.account_label),
       encrypted_credentials = COALESCE(EXCLUDED.encrypted_credentials, public.integrations.encrypted_credentials),
       connection_status = EXCLUDED.connection_status,
       updated_at = now()
     RETURNING id, provider, account_label, profile_url, scopes, connection_status, last_synced_at, updated_at`,
    [user.id, provider, profile_url ?? null, account_label ?? null, encryptedCreds, connectionStatus]
  );

  if (provider === "linkedin" && profile_url) {
    await dbQuery("UPDATE public.profiles SET linkedin_url = $2 WHERE user_id = $1", [user.id, profile_url]);
  }

  await recordAuditLog({
    userId: user.id,
    actorType: "user",
    action: "integration.updated",
    resourceType: "integration",
    resourceId: integration?.id,
    metadata: { provider, status: connectionStatus },
  });

  return NextResponse.json({ integration });
}
