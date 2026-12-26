import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { integrationUpdateSchema } from "@/lib/validation/schemas";
import { encryptSecret } from "@/lib/security/encryption";
import {
  isAdzunaConfigured,
  isIndeedConfigured,
  isLinkedInOAuthConfigured,
  isRazorpayConfigured,
} from "@/lib/env";
import { recordAuditLog } from "@/lib/security/audit";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  // NEVER select encrypted_credentials back to the client!
  const [{ data: integrations }, { data: sources }, { data: plans }, { data: subscription }] =
    await Promise.all([
      supabase
        .from("integrations")
        .select("id, provider, account_label, profile_url, scopes, connection_status, metadata, last_synced_at, updated_at")
        .eq("user_id", user.id),
      supabase
        .from("job_sources")
        .select("id, name, provider_type, board_identifier, is_enabled, status, last_synced_at, jobs_indexed_count"),
      supabase.from("plan_limits").select("*").order("price_inr_monthly", { ascending: true }),
      supabase.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle(),
    ]);

  return NextResponse.json({
    integrations: integrations ?? [],
    sources: sources ?? [],
    plans: plans ?? [],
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
  const { user, supabase } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = integrationUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { provider, profile_url, account_label, api_key, webhook_url, disconnect } = parsed.data;

  if (disconnect) {
    await supabase
      .from("integrations")
      .update({
        connection_status: "disconnected",
        encrypted_credentials: null,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id)
      .eq("provider", provider);

    await recordAuditLog({
      userId: user.id,
      actorType: "user",
      action: "integration.disconnected",
      resourceType: "integration",
      metadata: { provider },
    });

    return NextResponse.json({ status: "disconnected", provider });
  }

  let encryptedCreds: string | undefined;
  if (api_key || webhook_url) {
    try {
      encryptedCreds = encryptSecret(
        JSON.stringify({ api_key: api_key ?? null, webhook_url: webhook_url ?? null })
      );
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Server encryption key is not configured." },
        { status: 503 }
      );
    }
  }

  let connectionStatus = "connected";
  if (provider === "linkedin" && !isLinkedInOAuthConfigured()) {
    connectionStatus = profile_url ? "pending_verification" : "requires_partner_access";
  } else if (provider === "indeed" && !isIndeedConfigured() && !api_key) {
    connectionStatus = "requires_partner_access";
  }

  const payload: Record<string, unknown> = {
    user_id: user.id,
    provider,
    profile_url: profile_url ?? null,
    account_label: account_label ?? null,
    connection_status: connectionStatus,
    updated_at: new Date().toISOString(),
  };
  if (encryptedCreds) {
    payload.encrypted_credentials = encryptedCreds;
  }

  const { data, error } = await supabase
    .from("integrations")
    .upsert(payload, { onConflict: "user_id,provider" })
    .select("id, provider, account_label, profile_url, scopes, connection_status, last_synced_at, updated_at")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Also sync LinkedIn URL back to user profile when provided
  if (provider === "linkedin" && profile_url) {
    await supabase
      .from("profiles")
      .update({ linkedin_url: profile_url })
      .eq("user_id", user.id);
  }

  await recordAuditLog({
    userId: user.id,
    actorType: "user",
    action: "integration.updated",
    resourceType: "integration",
    resourceId: data.id,
    metadata: { provider, status: connectionStatus },
  });

  return NextResponse.json({ integration: data });
}
