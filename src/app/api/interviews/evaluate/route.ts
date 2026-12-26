import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { interviewEvalSchema } from "@/lib/validation/schemas";
import { evaluateMockAnswerWithAI, OpenAINotConfiguredError } from "@/lib/ai/openai-service";
import { checkQuota, incrementDailyUsage } from "@/lib/billing/plan-guard";

export async function POST(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 30 });
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = interviewEvalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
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

  try {
    const evaluation = await evaluateMockAnswerWithAI(parsed.data);
    await incrementDailyUsage(user.id, "ai_request");

    // Persist progress & weak areas
    const { data: existing } = await supabase
      .from("interview_prep_progress")
      .select("*")
      .eq("user_id", user.id)
      .eq("category", parsed.data.category)
      .eq("topic", parsed.data.category)
      .maybeSingle();

    const attempts = (existing?.questions_attempted ?? 0) + 1;
    const prevAvg = Number(existing?.average_score ?? 0);
    const nextAvg = Math.round(((prevAvg * (attempts - 1) + evaluation.score) / attempts) * 100) / 100;
    const weakAreas = Array.from(
      new Set([...(existing?.weak_areas ?? []), ...evaluation.weakTopics])
    ).slice(0, 12);

    await supabase.from("interview_prep_progress").upsert(
      {
        user_id: user.id,
        category: parsed.data.category,
        topic: parsed.data.category,
        questions_attempted: attempts,
        correct_count: (existing?.correct_count ?? 0) + (evaluation.score >= 70 ? 1 : 0),
        average_score: nextAvg,
        weak_areas: weakAreas,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,category,topic" }
    );

    return NextResponse.json({ evaluation });
  } catch (err) {
    if (err instanceof OpenAINotConfiguredError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 503 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to evaluate answer." },
      { status: 500 }
    );
  }
}
