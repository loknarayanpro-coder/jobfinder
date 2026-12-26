import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { razorpayOrderSchema, razorpayVerifySchema } from "@/lib/validation/schemas";
import { isRazorpayConfigured, isServiceRoleConfigured } from "@/lib/env";
import { hmacSha256Hex, timingSafeEqualHex } from "@/lib/security/encryption";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAuditLog } from "@/lib/security/audit";

/**
 * POST — Create a Razorpay order for a subscription plan (server-side pricing lookup).
 */
export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  if (!isRazorpayConfigured()) {
    return NextResponse.json(
      { error: "Razorpay keys are not configured. Set NEXT_PUBLIC_RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET." },
      { status: 503 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = razorpayOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid plan selection." }, { status: 400 });
  }

  const { data: plan } = await supabase
    .from("plan_limits")
    .select("*")
    .eq("plan_code", parsed.data.planCode)
    .maybeSingle();

  if (!plan || plan.price_inr_monthly <= 0) {
    return NextResponse.json({ error: "Selected plan not found." }, { status: 404 });
  }

  const amountPaise = plan.price_inr_monthly * 100;
  const basicAuth = Buffer.from(
    `${process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
  ).toString("base64");

  const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${basicAuth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt: `sub_${user.id.slice(0, 8)}_${Date.now()}`,
      notes: { user_id: user.id, plan_code: parsed.data.planCode },
    }),
  });

  if (!rzpRes.ok) {
    const errText = await rzpRes.text();
    return NextResponse.json(
      { error: `Razorpay order creation failed: ${errText.slice(0, 200)}` },
      { status: 502 }
    );
  }

  const order = await rzpRes.json();
  return NextResponse.json({
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
    planName: plan.display_name,
  });
}

/**
 * PUT — Server-side HMAC-SHA256 payment verification and subscription activation.
 */
export async function PUT(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  if (!isRazorpayConfigured() || !isServiceRoleConfigured()) {
    return NextResponse.json(
      { error: "Server payment verification requires RAZORPAY_KEY_SECRET and SUPABASE_SERVICE_ROLE_KEY." },
      { status: 503 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = razorpayVerifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid verification payload." }, { status: 400 });
  }

  const expected = hmacSha256Hex(
    `${parsed.data.razorpay_order_id}|${parsed.data.razorpay_payment_id}`,
    process.env.RAZORPAY_KEY_SECRET!
  );

  if (!timingSafeEqualHex(expected, parsed.data.razorpay_signature)) {
    await recordAuditLog({
      userId: user.id,
      actorType: "user",
      action: "billing.signature_mismatch",
      resourceType: "subscription",
    });
    return NextResponse.json({ error: "Invalid payment signature." }, { status: 400 });
  }

  const periodEnd = new Date(Date.now() + 30 * 86400000).toISOString();
  const admin = createAdminClient();
  const { data: sub, error } = await admin
    .from("subscriptions")
    .upsert(
      {
        user_id: user.id,
        plan_code: parsed.data.planCode,
        status: "active",
        razorpay_order_id: parsed.data.razorpay_order_id,
        razorpay_payment_id: parsed.data.razorpay_payment_id,
        current_period_start: new Date().toISOString(),
        current_period_end: periodEnd,
        cancel_at_period_end: false,
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await recordAuditLog({
    userId: user.id,
    actorType: "system",
    action: "billing.plan_activated",
    resourceType: "subscription",
    resourceId: sub.id,
    metadata: { planCode: parsed.data.planCode },
  });

  return NextResponse.json({ subscription: sub });
}
