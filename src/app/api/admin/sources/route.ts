import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { jobSourceCreateSchema } from "@/lib/validation/schemas";
import { createAdminClient } from "@/lib/supabase/admin";
import { runJobSourcesSync } from "@/lib/jobs/service";

export async function POST(request: Request) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (auth.error) return auth.error;

  const body = await request.json().catch(() => null);
  const admin = createAdminClient();

  if (body?.action === "toggle" && typeof body.id === "string") {
    const { data, error } = await admin
      .from("job_sources")
      .update({ is_enabled: Boolean(body.is_enabled) })
      .eq("id", body.id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ source: data });
  }

  if (body?.action === "sync" && typeof body.id === "string") {
    const res = await runJobSourcesSync({ sourceId: body.id });
    return NextResponse.json(res);
  }

  const parsed = jobSourceCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { data, error } = await admin
    .from("job_sources")
    .insert({ ...parsed.data, status: "healthy" })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ source: data }, { status: 201 });
}
