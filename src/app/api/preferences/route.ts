import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { jobPreferencesSchema } from "@/lib/validation/schemas";
import { dbQueryOne } from "@/lib/db/pool";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const preferences = await dbQueryOne(
    "SELECT * FROM public.job_preferences WHERE user_id = $1",
    [auth.ctx.user.id]
  );
  return NextResponse.json({ preferences });
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = jobPreferencesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const jsonCols = new Set(["matching_weights", "notification_preferences"]);
  const sets: string[] = ["updated_at = now()"];
  const vals: unknown[] = [user.id];
  let idx = 2;
  for (const [k, v] of Object.entries(parsed.data)) {
    if (v !== undefined) {
      vals.push(jsonCols.has(k) ? JSON.stringify(v) : v);
      sets.push(`${k} = $${idx}${jsonCols.has(k) ? "::jsonb" : ""}`);
      idx++;
    }
  }

  const preferences = await dbQueryOne(
    `UPDATE public.job_preferences SET ${sets.join(", ")} WHERE user_id = $1 RETURNING *`,
    vals
  );
  return NextResponse.json({ preferences });
}
