import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { dbQueryOne } from "@/lib/db/pool";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const isSaved = typeof body.is_saved === "boolean" ? body.is_saved : null;
  const isDismissed = typeof body.is_dismissed === "boolean" ? body.is_dismissed : null;

  const match = await dbQueryOne(
    `INSERT INTO public.job_matches (user_id, job_id, match_score, is_saved, is_dismissed)
     VALUES ($1, $2, 0, COALESCE($3, false), COALESCE($4, false))
     ON CONFLICT (user_id, job_id) DO UPDATE SET
       is_saved = COALESCE($3, public.job_matches.is_saved),
       is_dismissed = COALESCE($4, public.job_matches.is_dismissed),
       updated_at = now()
     RETURNING *`,
    [user.id, id, isSaved, isDismissed]
  );

  return NextResponse.json({ match });
}
