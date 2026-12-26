import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { agentSettingsSchema } from "@/lib/validation/schemas";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const [settings, logs, messages] = await Promise.all([
    dbQueryOne("SELECT * FROM public.agent_settings WHERE user_id = $1", [user.id]),
    dbQuery("SELECT * FROM public.agent_activity_logs WHERE user_id = $1 ORDER BY created_at DESC LIMIT 40", [user.id]),
    dbQuery("SELECT * FROM public.agent_messages WHERE user_id = $1 ORDER BY created_at ASC LIMIT 60", [user.id]),
  ]);

  return NextResponse.json({ settings, logs, messages });
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = agentSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 });
  }

  const sets: string[] = ["updated_at = now()"];
  const vals: unknown[] = [user.id];
  let idx = 2;
  for (const [k, v] of Object.entries(parsed.data)) {
    if (v !== undefined) { vals.push(v); sets.push(`${k} = $${idx++}`); }
  }

  const settings = await dbQueryOne(
    `UPDATE public.agent_settings SET ${sets.join(", ")} WHERE user_id = $1 RETURNING *`,
    vals
  );

  if (typeof parsed.data.paused === "boolean") {
    await dbQuery(
      `INSERT INTO public.agent_activity_logs (user_id, action, status, description)
       VALUES ($1, $2, $3, $4)`,
      [
        user.id,
        parsed.data.paused ? "agent.paused" : "agent.resumed",
        parsed.data.paused ? "paused" : "success",
        parsed.data.paused
          ? "Personal AI Job Agent paused by user master switch."
          : "Personal AI Job Agent resumed by user.",
      ]
    );
  }

  return NextResponse.json({ settings });
}
