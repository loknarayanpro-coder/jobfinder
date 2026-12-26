import { NextResponse } from "next/server";
import { hmacSha256Hex, timingSafeEqualHex } from "@/lib/security/encryption";
import { isServiceRoleConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const signature = request.headers.get("x-razorpay-signature");
  if (!secret || !signature) {
    return NextResponse.json({ error: "Webhook secret or signature missing." }, { status: 400 });
  }

  const rawBody = await request.text();
  const expected = hmacSha256Hex(rawBody, secret);
  if (!timingSafeEqualHex(expected, signature)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  if (!isServiceRoleConfigured()) {
    return NextResponse.json({ received: true, note: "Admin client unavailable" });
  }

  const event = JSON.parse(rawBody);
  const admin = createAdminClient();
  const entity = event?.payload?.payment?.entity;
  const userId = entity?.notes?.user_id;
  const planCode = entity?.notes?.plan_code;

  if (event.event === "payment.captured" && userId && (planCode === "pro" || planCode === "premium")) {
    await admin.from("subscriptions").upsert(
      {
        user_id: userId,
        plan_code: planCode,
        status: "active",
        razorpay_order_id: entity.order_id,
        razorpay_payment_id: entity.id,
        current_period_start: new Date().toISOString(),
        current_period_end: new Date(Date.now() + 30 * 86400000).toISOString(),
      },
      { onConflict: "user_id" }
    );
  }

  return NextResponse.json({ received: true });
}
