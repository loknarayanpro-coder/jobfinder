import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { interviewEvalSchema } from "@/lib/validation/schemas";
import { evaluateMockAnswerWithAI, OpenAINotConfiguredError } from "@/lib/ai/openai-service";
import { checkQuota, incrementDailyUsage } from "@/lib/billing/plan-guard";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";

export async function POST(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 30 });
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = interviewEvalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 });
  }

  const quota = await checkQuota(user.id, "ai_request");
  if (!quota.allowed) {
    return NextResponse.json({ error: `Daily AI quota (${quota.limit}) reached.` }, { status: 429 });
  }

  try {
    const evaluation = await evaluateMockAnswerWithAI(parsed.data);
    await incrementDailyUsage(user.id, "ai_request");

    const existing = await dbQueryOne<any>(
      "SELECT * FROM public.interview_prep_progress WHERE user_id = $1 AND category = $2 AND topic = $2",
      [user.id, parsed.data.category]
    );
    const attempts = (existing?.questions_attempted ?? 0) + 1;
    const prevAvg = Number(existing?.average_score ?? 0);
    const nextAvg = Math.round(((prevAvg * (attempts - 1) + evaluation.score) / attempts) * 100) / 100;
    const weakAreas = Array.from(new Set([...(existing?.weak_areas ?? []), ...evaluation.weakTopics])).slice(0, 12);

    await dbQuery(
      `INSERT INTO public.interview_prep_progress (user_id, category, topic, questions_attempted, correct_count, average_score, weak_areas, updated_at)
       VALUES ($1,$2,$2,$3,$4,$5,$6,now())
       ON CONFLICT (user_id, category, topic) DO UPDATE SET
         questions_attempted = EXCLUDED.questions_attempted,
         correct_count = EXCLUDED.correct_count,
         average_score = EXCLUDED.average_score,
         weak_areas = EXCLUDED.weak_areas,
         updated_at = now()`,
      [user.id, parsed.data.category, attempts, (existing?.correct_count ?? 0) + (evaluation.score >= 70 ? 1 : 0), nextAvg, weakAreas]
    );

    return NextResponse.json({ evaluation });
  } catch (err) {
    if (err instanceof OpenAINotConfiguredError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 503 });
    }
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to evaluate answer." }, { status: 500 });
  }
}
