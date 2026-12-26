import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { dbQuery } from "@/lib/db/pool";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const notifications = await dbQuery(
    "SELECT * FROM public.notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 40",
    [auth.ctx.user.id]
  );
  return NextResponse.json({
    notifications,
    unreadCount: notifications.filter((n: any) => !n.is_read).length,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const body = await request.json().catch(() => ({}));
  if (body.markAllRead) {
    await dbQuery("UPDATE public.notifications SET is_read = true WHERE user_id = $1 AND is_read = false", [auth.ctx.user.id]);
    return NextResponse.json({ ok: true });
  }
  if (typeof body.id === "string") {
    await dbQuery("UPDATE public.notifications SET is_read = true WHERE id = $1 AND user_id = $2", [body.id, auth.ctx.user.id]);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Provide id or markAllRead" }, { status: 400 });
}
