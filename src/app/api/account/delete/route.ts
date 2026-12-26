import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { auth as neonAuth } from "@/lib/auth/server";
import { dbQuery } from "@/lib/db/pool";

export async function DELETE(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 3 });
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const body = await request.json().catch(() => ({}));
  if (body.confirm !== "DELETE_MY_ACCOUNT") {
    return NextResponse.json(
      { error: "Confirmation string DELETE_MY_ACCOUNT is required." },
      { status: 400 }
    );
  }

  // Sign out session first and cascade delete user-owned data + neon_auth user
  await neonAuth.signOut().catch(() => {});
  await dbQuery('DELETE FROM neon_auth."user" WHERE id = $1', [user.id]);

  return NextResponse.json({ deleted: true });
}
