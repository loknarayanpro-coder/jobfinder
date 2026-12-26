import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { jobSourceCreateSchema } from "@/lib/validation/schemas";
import { runJobSourcesSync } from "@/lib/jobs/service";
import { dbQueryOne } from "@/lib/db/pool";

export async function POST(request: Request) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (auth.error) return auth.error;
  const body = await request.json().catch(() => null);

  if (body?.action === "toggle" && typeof body.id === "string") {
    const source = await dbQueryOne(
      "UPDATE public.job_sources SET is_enabled=$2 WHERE id=$1 RETURNING *",
      [body.id, Boolean(body.is_enabled)]
    );
    return NextResponse.json({ source });
  }
  if (body?.action === "sync" && typeof body.id === "string") {
    const res = await runJobSourcesSync({ sourceId: body.id });
    return NextResponse.json(res);
  }

  const parsed = jobSourceCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 });
  }
  const source = await dbQueryOne(
    `INSERT INTO public.job_sources (name, provider_type, board_identifier, api_base_url, is_enabled, sync_interval_minutes, rate_limit_per_min, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'healthy') RETURNING *`,
    [
      parsed.data.name,
      parsed.data.provider_type,
      parsed.data.board_identifier,
      parsed.data.api_base_url ?? null,
      parsed.data.is_enabled,
      parsed.data.sync_interval_minutes,
      parsed.data.rate_limit_per_min,
    ]
  );
  return NextResponse.json({ source }, { status: 201 });
}
