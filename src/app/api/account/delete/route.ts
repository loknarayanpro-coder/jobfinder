import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { isServiceRoleConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

export async function DELETE(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 3 });
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const body = await request.json().catch(() => ({}));
  if (body.confirm !== "DELETE_MY_ACCOUNT") {
    return NextResponse.json(
      { error: "Confirmation string DELETE_MY_ACCOUNT is required." },
      { status: 400 }
    );
  }

  if (!isServiceRoleConfigured()) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required to delete auth users." },
      { status: 503 }
    );
  }

  // Delete private stored resume files first
  const { data: files } = await supabase.storage.from("resumes").list(user.id);
  if (files && files.length > 0) {
    await supabase.storage
      .from("resumes")
      .remove(files.map((f) => `${user.id}/${f.name}`));
  }

  // Sign out session before deleting user (Supabase security best practice)
  await supabase.auth.signOut();

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
