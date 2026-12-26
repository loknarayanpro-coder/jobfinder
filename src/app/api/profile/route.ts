import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { profileUpdateSchema } from "@/lib/validation/schemas";
import { recordAuditLog } from "@/lib/security/audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { isServiceRoleConfigured } from "@/lib/env";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const [{ data: profile }, { data: userSkills }, { data: preferences }, { data: subscription }] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle(),
      supabase.from("user_skills").select("id, proficiency, verified, skills(id, name, category)").eq("user_id", user.id),
      supabase.from("job_preferences").select("*").eq("user_id", user.id).maybeSingle(),
      supabase.from("subscriptions").select("plan_code, status, current_period_end, cancel_at_period_end").eq("user_id", user.id).maybeSingle(),
    ]);

  const skills = (userSkills ?? [])
    .map((row: any) => row.skills?.name)
    .filter((n: unknown): n is string => typeof n === "string");

  return NextResponse.json({
    profile,
    skills,
    userSkills: userSkills ?? [],
    preferences,
    subscription,
    isAdmin: auth.ctx.isAdmin,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { skills, ...profileFields } = parsed.data;

  const { data: updated, error } = await supabase
    .from("profiles")
    .upsert(
      {
        user_id: user.id,
        email: user.email ?? "",
        ...profileFields,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Synchronize normalized user_skills taxonomy if skills array provided
  if (Array.isArray(skills)) {
    const cleanSkills = Array.from(
      new Set(skills.map((s) => s.trim()).filter((s) => s.length > 0))
    );

    const skillClient = isServiceRoleConfigured() ? createAdminClient() : supabase;
    const skillIds: string[] = [];

    for (const skillName of cleanSkills) {
      const { data: existing } = await skillClient
        .from("skills")
        .select("id")
        .ilike("name", skillName)
        .maybeSingle();

      if (existing?.id) {
        skillIds.push(existing.id);
      } else if (isServiceRoleConfigured()) {
        const { data: created } = await skillClient
          .from("skills")
          .insert({ name: skillName, category: "user_added" })
          .select("id")
          .maybeSingle();
        if (created?.id) skillIds.push(created.id);
      }
    }

    await supabase.from("user_skills").delete().eq("user_id", user.id);
    if (skillIds.length > 0) {
      await supabase.from("user_skills").upsert(
        skillIds.map((skillId) => ({
          user_id: user.id,
          skill_id: skillId,
          proficiency: "intermediate",
          verified: Boolean(profileFields.verified_facts_confirmed ?? updated.verified_facts_confirmed),
        })),
        { onConflict: "user_id,skill_id" }
      );
    }
  }

  await recordAuditLog({
    userId: user.id,
    actorType: "user",
    action: "profile.updated",
    resourceType: "profile",
    resourceId: updated.id,
    metadata: { onboarding_completed: updated.onboarding_completed, skillsCount: skills?.length },
  });

  return NextResponse.json({ profile: updated });
}
