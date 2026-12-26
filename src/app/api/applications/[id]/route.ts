import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { applicationUpdateSchema } from "@/lib/validation/schemas";
import { recordAuditLog } from "@/lib/security/audit";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;
  const { id } = await params;

  const body = await request.json().catch(() => null);
  const parsed = applicationUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 });
  }

  const sets: string[] = ["updated_at = now()"];
  const vals: unknown[] = [id, user.id];
  let idx = 3;

  if (parsed.data.notes !== undefined) { vals.push(parsed.data.notes); sets.push(`notes = $${idx++}`); }
  if (parsed.data.resume_id !== undefined) { vals.push(parsed.data.resume_id); sets.push(`resume_id = $${idx++}`); }
  if (parsed.data.cover_letter_id !== undefined) { vals.push(parsed.data.cover_letter_id); sets.push(`cover_letter_id = $${idx++}`); }
  if (parsed.data.submission_reference !== undefined) { vals.push(parsed.data.submission_reference); sets.push(`submission_reference = $${idx++}`); }
  if (parsed.data.sensitive_attestations_completed !== undefined) {
    vals.push(parsed.data.sensitive_attestations_completed);
    sets.push(`sensitive_attestations_completed = $${idx++}`);
  }
  if (parsed.data.approveSubmission) {
    sets.push("status = 'applied'", "submitted_at = now()");
  } else if (parsed.data.status) {
    vals.push(parsed.data.status);
    sets.push(`status = $${idx++}`);
    if (parsed.data.status === "applied") sets.push("submitted_at = now()");
  }

  const application = await dbQueryOne(
    `UPDATE public.applications SET ${sets.join(", ")} WHERE id = $1 AND user_id = $2 RETURNING *`,
    vals
  );
  if (!application) return NextResponse.json({ error: "Application not found" }, { status: 404 });

  await recordAuditLog({
    userId: user.id,
    actorType: "user",
    action: "application.updated",
    resourceType: "application",
    resourceId: id,
    metadata: { status: application.status },
  });

  return NextResponse.json({ application });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { id } = await params;
  await dbQuery("DELETE FROM public.applications WHERE id = $1 AND user_id = $2", [id, auth.ctx.user.id]);
  return NextResponse.json({ deleted: true });
}
