import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const { data, error } = await supabase
    .from("notifications")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(40);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({
    notifications: data ?? [],
    unreadCount: (data ?? []).filter((n) => !n.is_read).length,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const body = await request.json().catch(() => ({}));
  if (body.markAllRead) {
    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", user.id)
      .eq("is_read", false);
    return NextResponse.json({ ok: true });
  }
  if (typeof body.id === "string") {
    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("id", body.id)
      .eq("user_id", user.id);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Provide id or markAllRead" }, { status: 400 });
}
