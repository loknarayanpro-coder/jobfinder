import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { agentChatSchema } from "@/lib/validation/schemas";
import { interpretAgentCommandWithAI } from "@/lib/ai/openai-service";
import { checkQuota, incrementDailyUsage } from "@/lib/billing/plan-guard";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";

export async function POST(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 30 });
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = agentChatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Message is required (max 2000 chars)." }, { status: 400 });
  }

  const quota = await checkQuota(user.id, "ai_request");
  if (!quota.allowed) {
    return NextResponse.json({ error: `Daily AI quota (${quota.limit}) reached.` }, { status: 429 });
  }

  await dbQuery(
    "INSERT INTO public.agent_messages (user_id, role, content) VALUES ($1, 'user', $2)",
    [user.id, parsed.data.message]
  );

  const [profile, agentSettings] = await Promise.all([
    dbQueryOne("SELECT full_name, experience_level, education FROM public.profiles WHERE user_id = $1", [user.id]),
    dbQueryOne<any>("SELECT * FROM public.agent_settings WHERE user_id = $1", [user.id]),
  ]);

  const command = await interpretAgentCommandWithAI({
    message: parsed.data.message,
    profileSummary: JSON.stringify(profile ?? {}),
  });
  await incrementDailyUsage(user.id, "ai_request");

  const filters = command.filters ?? {};
  let actionResult: Record<string, unknown> = { intent: command.intent };
  let assistantContent = command.reply;

  if (command.intent === "pause_agent" || command.intent === "resume_agent") {
    const paused = command.intent === "pause_agent";
    await dbQuery("UPDATE public.agent_settings SET paused = $2, updated_at = now() WHERE user_id = $1", [user.id, paused]);
    actionResult = { intent: command.intent, paused };
  } else if (command.intent === "search_jobs") {
    const limit = Math.min(20, Math.max(1, filters.limit ?? 10));
    const [jobs, matches] = await Promise.all([
      dbQuery(
        `SELECT id, title, company, location, work_mode, salary_min, salary_max, salary_currency, source, application_url
         FROM public.jobs WHERE is_active = true ORDER BY posted_at DESC NULLS LAST LIMIT 100`
      ),
      dbQuery<{ job_id: string; match_score: number }>(
        "SELECT job_id, match_score FROM public.job_matches WHERE user_id = $1",
        [user.id]
      ),
    ]);
    const scoreMap = new Map(matches.map((m) => [m.job_id, m.match_score]));
    let filtered = jobs.map((j: any) => ({ ...j, match_score: scoreMap.get(j.id) ?? null }));
    if (filters.query) {
      const q = filters.query.toLowerCase();
      filtered = filtered.filter((j: any) => j.title.toLowerCase().includes(q) || j.company.toLowerCase().includes(q));
    }
    if (filters.location) {
      const loc = filters.location.toLowerCase();
      filtered = filtered.filter((j: any) => j.location.toLowerCase().includes(loc));
    }
    if (filters.workMode) filtered = filtered.filter((j: any) => j.work_mode === filters.workMode);
    if (filters.minSalaryLpa) {
      filtered = filtered.filter((j: any) => (j.salary_max ?? Infinity) >= filters.minSalaryLpa! * 100000);
    }
    filtered.sort((a: any, b: any) => (b.match_score ?? -1) - (a.match_score ?? -1));
    const topJobs = filtered.slice(0, limit);
    assistantContent =
      topJobs.length > 0
        ? `Found ${topJobs.length} matching real job listing(s) in your discovery index.`
        : "No indexed jobs matched those exact filters right now. Click 'Sync live jobs' on Discover Jobs to pull fresh listings.";
    actionResult = { intent: "search_jobs", jobs: topJobs };
  } else if (command.intent === "show_applications") {
    const days = filters.timeframeDays ?? 30;
    const apps = await dbQuery(
      `SELECT a.id, a.status, a.application_mode, a.submitted_at, a.created_at,
              json_build_object('title', j.title, 'company', j.company, 'location', j.location) as jobs
       FROM public.applications a
       LEFT JOIN public.jobs j ON j.id = a.job_id
       WHERE a.user_id = $1 AND a.created_at >= now() - ($2 || ' days')::interval
       ORDER BY a.created_at DESC LIMIT 20`,
      [user.id, days]
    );
    assistantContent = apps.length > 0 ? `You have ${apps.length} tracked application(s) in the last ${days} days.` : `No applications recorded in the last ${days} days yet.`;
    actionResult = { intent: "show_applications", applications: apps };
  } else if (command.intent === "apply_eligible") {
    if (agentSettings?.paused) {
      assistantContent = "Your AI Job Agent is currently paused. Resume it first.";
    } else {
      const minScore = agentSettings?.minimum_match_score ?? 65;
      const candidates = await dbQuery(
        `SELECT jm.job_id, jm.match_score, json_build_object('title', j.title, 'company', j.company) as jobs
         FROM public.job_matches jm
         JOIN public.jobs j ON j.id = jm.job_id
         WHERE jm.user_id = $1 AND jm.match_score >= $2
         ORDER BY jm.match_score DESC LIMIT 5`,
        [user.id, minScore]
      );
      assistantContent =
        candidates.length > 0
          ? `Identified ${candidates.length} role(s) meeting your minimum score (${minScore}%). Confirm attestations on Discover Jobs before submitting.`
          : `No active roles currently meet your minimum score threshold (${minScore}%).`;
      actionResult = { intent: "apply_eligible", candidates };
    }
  }

  const savedAssistant = await dbQueryOne(
    `INSERT INTO public.agent_messages (user_id, role, content, action_result)
     VALUES ($1, 'assistant', $2, $3::jsonb) RETURNING *`,
    [user.id, assistantContent, JSON.stringify(actionResult)]
  );

  await dbQuery(
    `INSERT INTO public.agent_activity_logs (user_id, action, status, description)
     VALUES ($1, $2, 'info', $3)`,
    [user.id, `agent.${command.intent}`, assistantContent]
  );

  return NextResponse.json({ message: savedAssistant, actionResult });
}
