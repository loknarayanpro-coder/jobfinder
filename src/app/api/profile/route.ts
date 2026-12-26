import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { profileUpdateSchema } from "@/lib/validation/schemas";
import { recordAuditLog } from "@/lib/security/audit";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, isAdmin } = auth.ctx;

  const [profile, userSkills, preferences, subscription] = await Promise.all([
    dbQueryOne("SELECT * FROM public.profiles WHERE user_id = $1", [user.id]),
    dbQuery(
      `SELECT us.id, us.proficiency, us.verified,
              json_build_object('id', s.id, 'name', s.name, 'category', s.category) as skills
       FROM public.user_skills us
       JOIN public.skills s ON s.id = us.skill_id
       WHERE us.user_id = $1`,
      [user.id]
    ),
    dbQueryOne("SELECT * FROM public.job_preferences WHERE user_id = $1", [user.id]),
    dbQueryOne(
      "SELECT plan_code, status, current_period_end, cancel_at_period_end FROM public.subscriptions WHERE user_id = $1",
      [user.id]
    ),
  ]);

  const skills = userSkills.map((r: any) => r.skills?.name).filter(Boolean);

  return NextResponse.json({
    profile,
    skills,
    userSkills,
    preferences,
    subscription,
    isAdmin,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { skills, ...fields } = parsed.data;
  const jsonCols = new Set(["projects", "internships", "work_experience", "certifications"]);
  const allowedCols = [
    "full_name", "phone", "linkedin_url", "github_url", "portfolio_url",
    "education", "college", "graduation_year", "experience_level",
    "years_of_experience", "headline", "summary", "projects", "internships",
    "work_experience", "certifications", "verified_facts_confirmed",
    "onboarding_completed", "onboarding_step",
  ];

  const cols: string[] = [];
  const vals: unknown[] = [user.id];
  const sets: string[] = ["updated_at = now()"];

  let idx = 2;
  for (const col of allowedCols) {
    if (Object.prototype.hasOwnProperty.call(fields, col) && (fields as any)[col] !== undefined) {
      const v = (fields as any)[col];
      cols.push(col);
      vals.push(jsonCols.has(col) ? JSON.stringify(v) : v);
      sets.push(`${col} = $${idx}${jsonCols.has(col) ? "::jsonb" : ""}`);
      idx++;
    }
  }

  const updated =
    cols.length > 0
      ? await dbQueryOne(
          `UPDATE public.profiles SET ${sets.join(", ")} WHERE user_id = $1 RETURNING *`,
          vals
        )
      : await dbQueryOne("SELECT * FROM public.profiles WHERE user_id = $1", [user.id]);

  if (Array.isArray(skills)) {
    const cleanSkills = Array.from(new Set(skills.map((s) => s.trim()).filter(Boolean)));
    await dbQuery("DELETE FROM public.user_skills WHERE user_id = $1", [user.id]);
    const verified = Boolean(fields.verified_facts_confirmed ?? updated?.verified_facts_confirmed);
    for (const skillName of cleanSkills) {
      const existing = await dbQueryOne<{ id: string }>(
        "SELECT id FROM public.skills WHERE lower(name) = lower($1)",
        [skillName]
      );
      const skillId =
        existing?.id ??
        (
          await dbQueryOne<{ id: string }>(
            "INSERT INTO public.skills (name, category) VALUES ($1, 'user_added') ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id",
            [skillName]
          )
        )?.id;
      if (skillId) {
        await dbQuery(
          `INSERT INTO public.user_skills (user_id, skill_id, proficiency, verified)
           VALUES ($1, $2, 'intermediate', $3)
           ON CONFLICT (user_id, skill_id) DO NOTHING`,
          [user.id, skillId, verified]
        );
      }
    }
  }

  await recordAuditLog({
    userId: user.id,
    actorType: "user",
    action: "profile.updated",
    resourceType: "profile",
    resourceId: updated?.id,
    metadata: { onboarding_completed: updated?.onboarding_completed, skillsCount: skills?.length },
  });

  return NextResponse.json({ profile: updated });
}
