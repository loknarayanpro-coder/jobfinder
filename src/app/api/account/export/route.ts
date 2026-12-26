import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { recordAuditLog } from "@/lib/security/audit";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";

export async function GET(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 5 });
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const [
    profile, skills, preferences, resumes, coverLetters,
    applications, jobMatches, interviews, agentSettings, agentLogs, integrations,
  ] = await Promise.all([
    dbQueryOne("SELECT * FROM public.profiles WHERE user_id = $1", [user.id]),
    dbQuery("SELECT us.proficiency, us.verified, s.name, s.category FROM public.user_skills us JOIN public.skills s ON s.id = us.skill_id WHERE us.user_id = $1", [user.id]),
    dbQueryOne("SELECT * FROM public.job_preferences WHERE user_id = $1", [user.id]),
    dbQuery("SELECT id, title, file_name, structured_data, version, is_primary, created_at FROM public.resumes WHERE user_id = $1", [user.id]),
    dbQuery("SELECT id, title, company, job_title, tone, content, created_at FROM public.cover_letters WHERE user_id = $1", [user.id]),
    dbQuery("SELECT id, job_id, status, application_mode, submitted_at, application_url, notes, created_at FROM public.applications WHERE user_id = $1", [user.id]),
    dbQuery("SELECT job_id, match_score, matched_skills, missing_skills, is_saved, created_at FROM public.job_matches WHERE user_id = $1", [user.id]),
    dbQuery("SELECT id, company, role_title, scheduled_at, interview_type, status, notes FROM public.interviews WHERE user_id = $1", [user.id]),
    dbQueryOne("SELECT * FROM public.agent_settings WHERE user_id = $1", [user.id]),
    dbQuery("SELECT action, status, description, created_at FROM public.agent_activity_logs WHERE user_id = $1", [user.id]),
    dbQuery("SELECT provider, profile_url, connection_status, updated_at FROM public.integrations WHERE user_id = $1", [user.id]),
  ]);

  await recordAuditLog({ userId: user.id, actorType: "user", action: "account.data_exported", resourceType: "account" });

  return new NextResponse(
    JSON.stringify({
      exportedAt: new Date().toISOString(),
      user: { id: user.id, email: user.email },
      profile, skills, preferences, resumes, coverLetters,
      applications, jobMatches, interviews, agentSettings, agentLogs, integrations,
    }, null, 2),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="ai-job-hunter-export-${new Date().toISOString().slice(0, 10)}.json"`,
      },
    }
  );
}
