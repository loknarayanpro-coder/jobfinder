import { NextResponse } from "next/server";
import { hmacSha256Hex, timingSafeEqualHex } from "@/lib/security/encryption";
import { dbQuery, isDatabaseConfigured } from "@/lib/db/pool";

export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const signature = request.headers.get("x-razorpay-signature");
  if (!secret || !signature) {
    return NextResponse.json({ error: "Webhook secret or signature missing." }, { status: 400 });
  }
  const rawBody = await request.text();
  if (!timingSafeEqualHex(hmacSha256Hex(rawBody, secret), signature)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  if (isDatabaseConfigured()) {
    const event = JSON.parse(rawBody);
    const entity = event?.payload?.payment?.entity;
    const userId = entity?.notes?.user_id;
    const planCode = entity?.notes?.plan_code;
    if (event.event === "payment.captured" && userId && (planCode === "pro" || planCode === "premium")) {
      await dbQuery(
        `INSERT INTO public.subscriptions (user_id, plan_code, status, razorpay_order_id, razorpay_payment_id, current_period_start, current_period_end)
         VALUES ($1,$2,'active',$3,$4,now(),now() + interval '30 days')
         ON CONFLICT (user_id) DO UPDATE SET
           plan_code = EXCLUDED.plan_code, status = 'active',
           razorpay_order_id = EXCLUDED.razorpay_order_id, razorpay_payment_id = EXCLUDED.razorpay_payment_id,
           current_period_start = now(), current_period_end = now() + interval '30 days', updated_at = now()`,
        [userId, planCode, entity.order_id, entity.id]
      );
    }
  }
  return NextResponse.json({ received: true });
}
