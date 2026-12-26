import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { agentChatSchema } from "@/lib/validation/schemas";
import { interpretAgentCommandWithAI } from "@/lib/ai/openai-service";
import { checkQuota, incrementDailyUsage } from "@/lib/billing/plan-guard";

export async function POST(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 30 });
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = agentChatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Message is required (max 2000 chars)." },
      { status: 400 }
    );
  }

  const quota = await checkQuota(user.id, "ai_request");
  if (!quota.allowed) {
    return NextResponse.json(
      { error: `Daily AI quota (${quota.limit}) reached on your ${quota.planCode} plan.` },
      { status: 429 }
    );
  }

  await supabase.from("agent_messages").insert({
    user_id: user.id,
    role: "user",
    content: parsed.data.message,
  });

  const [{ data: profile }, { data: agentSettings }] = await Promise.all([
    supabase.from("profiles").select("full_name, experience_level, education").eq("user_id", user.id).maybeSingle(),
    supabase.from("agent_settings").select("*").eq("user_id", user.id).maybeSingle(),
  ]);

  const command = await interpretAgentCommandWithAI({
    message: parsed.data.message,
    profileSummary: JSON.stringify(profile ?? {}),
  });
  await incrementDailyUsage(user.id, "ai_request");

  let actionResult: Record<string, unknown> = { intent: command.intent };
  let assistantContent = command.reply;

  const filters = command.filters ?? {};

  if (command.intent === "pause_agent" || command.intent === "resume_agent") {
    const paused = command.intent === "pause_agent";
    await supabase
      .from("agent_settings")
      .upsert({ user_id: user.id, paused, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    await supabase.from("agent_activity_logs").insert({
      user_id: user.id,
      action: paused ? "agent.paused" : "agent.resumed",
      status: paused ? "paused" : "success",
      description: assistantContent,
    });
    actionResult = { intent: command.intent, paused };
  } else if (command.intent === "search_jobs") {
    const limit = Math.min(20, Math.max(1, filters.limit ?? 10));
    const { data: jobs } = await supabase
      .from("jobs")
      .select("id, title, company, location, work_mode, salary_min, salary_max, salary_currency, source, application_url")
      .eq("is_active", true)
      .order("posted_at", { ascending: false, nullsFirst: false })
      .limit(100);

    const { data: matches } = await supabase
      .from("job_matches")
      .select("job_id, match_score")
      .eq("user_id", user.id);
    const scoreMap = new Map((matches ?? []).map((m) => [m.job_id, m.match_score]));

    let filtered = (jobs ?? []).map((j) => ({
      ...j,
      match_score: scoreMap.get(j.id) ?? null,
    }));

    if (filters.query) {
      const q = filters.query.toLowerCase();
      filtered = filtered.filter(
        (j) => j.title.toLowerCase().includes(q) || j.company.toLowerCase().includes(q)
      );
    }
    if (filters.location) {
      const loc = filters.location.toLowerCase();
      filtered = filtered.filter((j) => j.location.toLowerCase().includes(loc));
    }
    if (filters.workMode) {
      filtered = filtered.filter((j) => j.work_mode === filters.workMode);
    }
    if (filters.minSalaryLpa) {
      const minInr = filters.minSalaryLpa * 100000;
      filtered = filtered.filter((j) => (j.salary_max ?? Infinity) >= minInr);
    }

    filtered.sort((a, b) => (b.match_score ?? -1) - (a.match_score ?? -1));
    const topJobs = filtered.slice(0, limit);
    assistantContent =
      topJobs.length > 0
        ? `Found ${topJobs.length} matching real job listing(s) in your discovery index.`
        : "No indexed jobs matched those exact filters right now. Try clicking 'Sync Jobs' on Discover Jobs to pull fresh listings from connected sources.";
    actionResult = { intent: "search_jobs", jobs: topJobs };
  } else if (command.intent === "show_applications") {
    const days = filters.timeframeDays ?? 30;
    const since = new Date(Date.now() - days * 86400000).toISOString();
    const { data: apps } = await supabase
      .from("applications")
      .select("id, status, application_mode, submitted_at, created_at, jobs(title, company, location)")
      .eq("user_id", user.id)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(20);

    assistantContent =
      (apps?.length ?? 0) > 0
        ? `You have ${apps!.length} tracked application(s) in the last ${days} days.`
        : `No applications recorded in the last ${days} days yet.`;
    actionResult = { intent: "show_applications", applications: apps ?? [] };
  } else if (command.intent === "apply_eligible") {
    if (agentSettings?.paused) {
      assistantContent = "Your AI Job Agent is currently paused. Resume it first before queuing eligible applications.";
    } else {
      const minScore = agentSettings?.minimum_match_score ?? 65;
      const { data: matches } = await supabase
        .from("job_matches")
        .select("job_id, match_score, jobs(title, company, application_method, is_active)")
        .eq("user_id", user.id)
        .gte("match_score", minScore)
        .order("match_score", { ascending: false })
        .limit(5);
      assistantContent =
        (matches?.length ?? 0) > 0
          ? `Identified ${matches!.length} role(s) meeting your minimum score (${minScore}%). Review and confirm sensitive eligibility attestations on Discover Jobs or My Applications before final submission.`
          : `No active roles currently meet your minimum score threshold (${minScore}%).`;
      actionResult = { intent: "apply_eligible", candidates: matches ?? [] };
    }
  }

  const { data: savedAssistant } = await supabase
    .from("agent_messages")
    .insert({
      user_id: user.id,
      role: "assistant",
      content: assistantContent,
      action_result: actionResult,
    })
    .select("*")
    .single();

  await supabase.from("agent_activity_logs").insert({
    user_id: user.id,
    action: `agent.${command.intent}`,
    status: "info",
    description: assistantContent,
  });

  return NextResponse.json({
    message: savedAssistant,
    actionResult,
  });
}
