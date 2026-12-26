import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { applicationUpdateSchema } from "@/lib/validation/schemas";
import { recordAuditLog } from "@/lib/security/audit";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;
  const { id } = await params;

  const body = await request.json().catch(() => null);
  const parsed = applicationUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (parsed.data.notes !== undefined) updates.notes = parsed.data.notes;
  if (parsed.data.resume_id !== undefined) updates.resume_id = parsed.data.resume_id;
  if (parsed.data.cover_letter_id !== undefined)
    updates.cover_letter_id = parsed.data.cover_letter_id;
  if (parsed.data.submission_reference !== undefined)
    updates.submission_reference = parsed.data.submission_reference;
  if (parsed.data.sensitive_attestations_completed !== undefined)
    updates.sensitive_attestations_completed =
      parsed.data.sensitive_attestations_completed;

  if (parsed.data.approveSubmission) {
    updates.status = "applied";
    updates.submitted_at = new Date().toISOString();
  } else if (parsed.data.status) {
    updates.status = parsed.data.status;
    if (parsed.data.status === "applied") {
      updates.submitted_at = new Date().toISOString();
    }
  }

  const { data, error } = await supabase
    .from("applications")
    .update(updates)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await recordAuditLog({
    userId: user.id,
    actorType: "user",
    action: "application.updated",
    resourceType: "application",
    resourceId: id,
    metadata: { status: data.status },
  });

  return NextResponse.json({ application: data });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;
  const { id } = await params;

  const { error } = await supabase
    .from("applications")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
