import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { razorpayOrderSchema, razorpayVerifySchema } from "@/lib/validation/schemas";
import { isRazorpayConfigured } from "@/lib/env";
import { hmacSha256Hex, timingSafeEqualHex } from "@/lib/security/encryption";
import { recordAuditLog } from "@/lib/security/audit";
import { dbQueryOne } from "@/lib/db/pool";

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  if (!isRazorpayConfigured()) {
    return NextResponse.json({ error: "Razorpay keys are not configured." }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const parsed = razorpayOrderSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid plan selection." }, { status: 400 });

  const plan = await dbQueryOne<any>(
    "SELECT * FROM public.plan_limits WHERE plan_code = $1",
    [parsed.data.planCode]
  );
  if (!plan || plan.price_inr_monthly <= 0) {
    return NextResponse.json({ error: "Selected plan not found." }, { status: 404 });
  }

  const basicAuth = Buffer.from(`${process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
  const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: { Authorization: `Basic ${basicAuth}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: plan.price_inr_monthly * 100,
      currency: "INR",
      receipt: `sub_${user.id.slice(0, 8)}_${Date.now()}`,
      notes: { user_id: user.id, plan_code: parsed.data.planCode },
    }),
  });
  if (!rzpRes.ok) {
    return NextResponse.json({ error: `Razorpay order creation failed.` }, { status: 502 });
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

export async function PUT(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  if (!isRazorpayConfigured()) {
    return NextResponse.json({ error: "Razorpay keys are not configured." }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const parsed = razorpayVerifySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid verification payload." }, { status: 400 });

  const expected = hmacSha256Hex(`${parsed.data.razorpay_order_id}|${parsed.data.razorpay_payment_id}`, process.env.RAZORPAY_KEY_SECRET!);
  if (!timingSafeEqualHex(expected, parsed.data.razorpay_signature)) {
    await recordAuditLog({ userId: user.id, actorType: "user", action: "billing.signature_mismatch", resourceType: "subscription" });
    return NextResponse.json({ error: "Invalid payment signature." }, { status: 400 });
  }

  const subscription = await dbQueryOne(
    `INSERT INTO public.subscriptions (user_id, plan_code, status, razorpay_order_id, razorpay_payment_id, current_period_start, current_period_end, cancel_at_period_end)
     VALUES ($1,$2,'active',$3,$4,now(),now() + interval '30 days',false)
     ON CONFLICT (user_id) DO UPDATE SET
       plan_code = EXCLUDED.plan_code, status = 'active',
       razorpay_order_id = EXCLUDED.razorpay_order_id, razorpay_payment_id = EXCLUDED.razorpay_payment_id,
       current_period_start = now(), current_period_end = now() + interval '30 days', updated_at = now()
     RETURNING *`,
    [user.id, parsed.data.planCode, parsed.data.razorpay_order_id, parsed.data.razorpay_payment_id]
  );

  await recordAuditLog({
    userId: user.id,
    actorType: "system",
    action: "billing.plan_activated",
    resourceType: "subscription",
    resourceId: subscription?.id,
    metadata: { planCode: parsed.data.planCode },
  });

  return NextResponse.json({ subscription });
}
