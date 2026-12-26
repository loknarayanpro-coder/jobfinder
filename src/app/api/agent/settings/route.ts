import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { agentSettingsSchema } from "@/lib/validation/schemas";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const [{ data: settings }, { data: logs }, { data: messages }] =
    await Promise.all([
      supabase.from("agent_settings").select("*").eq("user_id", user.id).maybeSingle(),
      supabase
        .from("agent_activity_logs")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(40),
      supabase
        .from("agent_messages")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true })
        .limit(60),
    ]);

  return NextResponse.json({
    settings,
    logs: logs ?? [],
    messages: messages ?? [],
  });
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = agentSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from("agent_settings")
    .upsert(
      {
        user_id: user.id,
        ...parsed.data,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (typeof parsed.data.paused === "boolean") {
    await supabase.from("agent_activity_logs").insert({
      user_id: user.id,
      action: parsed.data.paused ? "agent.paused" : "agent.resumed",
      status: parsed.data.paused ? "paused" : "success",
      description: parsed.data.paused
        ? "Personal AI Job Agent paused by user master switch."
        : "Personal AI Job Agent resumed by user.",
    });
  }

  return NextResponse.json({ settings: data });
}
