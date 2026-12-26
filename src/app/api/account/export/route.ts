import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { recordAuditLog } from "@/lib/security/audit";

/**
 * Full user data export (GDPR-style portability). Excludes encrypted integration secrets.
 */
export async function GET(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 5 });
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const [
    profile,
    skills,
    preferences,
    resumes,
    coverLetters,
    applications,
    matches,
    interviews,
    agentSettings,
    agentLogs,
    integrations,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("user_skills").select("proficiency, verified, skills(name, category)").eq("user_id", user.id),
    supabase.from("job_preferences").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("resumes").select("id, title, file_name, structured_data, version, is_primary, created_at").eq("user_id", user.id),
    supabase.from("cover_letters").select("id, title, company, job_title, tone, content, created_at").eq("user_id", user.id),
    supabase.from("applications").select("id, job_id, status, application_mode, submitted_at, application_url, notes, created_at").eq("user_id", user.id),
    supabase.from("job_matches").select("job_id, match_score, matched_skills, missing_skills, is_saved, created_at").eq("user_id", user.id),
    supabase.from("interviews").select("id, company, role_title, scheduled_at, interview_type, status, notes").eq("user_id", user.id),
    supabase.from("agent_settings").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("agent_activity_logs").select("action, status, description, created_at").eq("user_id", user.id),
    supabase.from("integrations").select("provider, profile_url, connection_status, updated_at").eq("user_id", user.id),
  ]);

  await recordAuditLog({
    userId: user.id,
    actorType: "user",
    action: "account.data_exported",
    resourceType: "account",
  });

  const payload = {
    exportedAt: new Date().toISOString(),
    user: { id: user.id, email: user.email },
    profile: profile.data,
    skills: skills.data,
    preferences: preferences.data,
    resumes: resumes.data,
    coverLetters: coverLetters.data,
    applications: applications.data,
    jobMatches: matches.data,
    interviews: interviews.data,
    agentSettings: agentSettings.data,
    agentLogs: agentLogs.data,
    integrations: integrations.data,
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="ai-job-hunter-export-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
