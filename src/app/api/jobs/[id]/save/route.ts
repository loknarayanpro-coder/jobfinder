import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const updates: Record<string, unknown> = {
    user_id: user.id,
    job_id: id,
    updated_at: new Date().toISOString(),
  };
  if (typeof body.is_saved === "boolean") updates.is_saved = body.is_saved;
  if (typeof body.is_dismissed === "boolean") updates.is_dismissed = body.is_dismissed;

  const { data: existing } = await supabase
    .from("job_matches")
    .select("id, match_score")
    .eq("user_id", user.id)
    .eq("job_id", id)
    .maybeSingle();

  if (existing) {
    const { data, error } = await supabase
      .from("job_matches")
      .update(updates)
      .eq("id", existing.id)
      .eq("user_id", user.id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ match: data });
  }

  const { data, error } = await supabase
    .from("job_matches")
    .insert({ ...updates, match_score: 0 })
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ match: data });
}
