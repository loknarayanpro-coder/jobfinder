import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const [jobCountRow, matches, applications, interviews, recentLogs, prefs] = await Promise.all([
    dbQueryOne<{ count: number }>("SELECT count(*)::int as count FROM public.jobs WHERE is_active = true"),
    dbQuery<any>(
      `SELECT jm.match_score, jm.is_saved, j.source
       FROM public.job_matches jm
       LEFT JOIN public.jobs j ON j.id = jm.job_id
       WHERE jm.user_id = $1`,
      [user.id]
    ),
    dbQuery<any>(
      "SELECT id, status, submitted_at, created_at, application_mode FROM public.applications WHERE user_id = $1",
      [user.id]
    ),
    dbQuery<any>("SELECT id, status FROM public.interviews WHERE user_id = $1", [user.id]),
    dbQuery<any>(
      "SELECT * FROM public.agent_activity_logs WHERE user_id = $1 ORDER BY created_at DESC LIMIT 8",
      [user.id]
    ),
    dbQueryOne<{ minimum_match_score: number }>(
      "SELECT minimum_match_score FROM public.job_preferences WHERE user_id = $1",
      [user.id]
    ),
  ]);

  const minScore = prefs?.minimum_match_score ?? 60;
  const recommendedJobs = matches.filter((m) => m.match_score >= minScore).length;
  const avgMatchScore =
    matches.length > 0
      ? Math.round(matches.reduce((acc, m) => acc + m.match_score, 0) / matches.length)
      : 0;
  const submittedApps = applications.filter((a) =>
    ["applied", "assessment_pending", "interview_scheduled", "rejected", "offer_received"].includes(a.status)
  );
  const interviewCount =
    applications.filter((a) => a.status === "interview_scheduled").length +
    interviews.filter((i) => i.status === "scheduled").length;
  const offersReceived = applications.filter((a) => a.status === "offer_received").length;
  const successRate =
    submittedApps.length > 0
      ? Math.round(
          (applications.filter((a) =>
            ["assessment_pending", "interview_scheduled", "offer_received"].includes(a.status)
          ).length /
            submittedApps.length) *
            100
        )
      : 0;

  const statusCounts = new Map<string, number>();
  for (const a of applications) statusCounts.set(a.status, (statusCounts.get(a.status) ?? 0) + 1);
  const applicationsByStatus = Array.from(statusCounts.entries()).map(([status, count]) => ({
    status: status.replace(/_/g, " "),
    count,
  }));

  const dailyMap = new Map<string, number>();
  for (let i = 13; i >= 0; i--) {
    dailyMap.set(new Date(Date.now() - i * 86400000).toISOString().slice(0, 10), 0);
  }
  for (const a of applications) {
    const rawDate = a.submitted_at ?? a.created_at;
    const day = rawDate ? new Date(rawDate).toISOString().slice(0, 10) : null;
    if (day && dailyMap.has(day)) dailyMap.set(day, (dailyMap.get(day) ?? 0) + 1);
  }
  const applicationsOverTime = Array.from(dailyMap.entries()).map(([date, count]) => ({
    date: date.slice(5),
    count,
  }));

  const catMap = new Map<string, { count: number; totalScore: number }>();
  for (const m of matches) {
    const src = m.source ?? "other";
    const cur = catMap.get(src) ?? { count: 0, totalScore: 0 };
    catMap.set(src, { count: cur.count + 1, totalScore: cur.totalScore + m.match_score });
  }
  const matchesByCategory = Array.from(catMap.entries()).map(([category, v]) => ({
    category,
    count: v.count,
    avgScore: Math.round(v.totalScore / v.count),
  }));

  return NextResponse.json({
    kpis: {
      totalJobsDiscovered: jobCountRow?.count ?? 0,
      recommendedJobs,
      applicationsSubmitted: submittedApps.length,
      interviewsScheduled: interviewCount,
      offersReceived,
      averageMatchScore: avgMatchScore,
      successRate,
    },
    charts: {
      applicationsOverTime,
      applicationsByStatus,
      matchesByCategory,
      conversionFunnel: [
        { stage: "Matched", count: recommendedJobs },
        { stage: "Applied", count: submittedApps.length },
        { stage: "Interview", count: interviewCount },
        { stage: "Offers", count: offersReceived },
      ],
    },
    recentActivity: recentLogs,
  });
}
