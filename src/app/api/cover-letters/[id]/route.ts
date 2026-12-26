import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const coverLetter = await dbQueryOne(
    `UPDATE public.cover_letters
     SET content = COALESCE($3, content), title = COALESCE($4, title), updated_at = now()
     WHERE id = $1 AND user_id = $2 RETURNING *`,
    [
      id,
      auth.ctx.user.id,
      typeof body.content === "string" ? body.content : null,
      typeof body.title === "string" ? body.title.slice(0, 150) : null,
    ]
  );
  if (!coverLetter) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ coverLetter });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { id } = await params;
  await dbQuery("DELETE FROM public.cover_letters WHERE id = $1 AND user_id = $2", [id, auth.ctx.user.id]);
  return NextResponse.json({ deleted: true });
}
