import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const [
    { count: totalJobsDiscovered },
    { data: matches },
    { data: applications },
    { data: interviews },
    { data: recentLogs },
    { data: prefs },
  ] = await Promise.all([
    supabase.from("jobs").select("id", { count: "exact", head: true }).eq("is_active", true),
    supabase.from("job_matches").select("match_score, is_saved, jobs(source, work_mode, employment_type)").eq("user_id", user.id),
    supabase.from("applications").select("id, status, submitted_at, created_at, application_mode").eq("user_id", user.id),
    supabase.from("interviews").select("id, status, scheduled_at").eq("user_id", user.id),
    supabase.from("agent_activity_logs").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(8),
    supabase.from("job_preferences").select("minimum_match_score").eq("user_id", user.id).maybeSingle(),
  ]);

  const minScore = prefs?.minimum_match_score ?? 60;
  const matchList = matches ?? [];
  const appList = applications ?? [];

  const recommendedJobs = matchList.filter((m) => m.match_score >= minScore).length;
  const avgMatchScore =
    matchList.length > 0
      ? Math.round(matchList.reduce((acc, m) => acc + m.match_score, 0) / matchList.length)
      : 0;

  const submittedApps = appList.filter((a) =>
    ["applied", "assessment_pending", "interview_scheduled", "rejected", "offer_received"].includes(a.status)
  );
  const interviewCount =
    appList.filter((a) => a.status === "interview_scheduled").length +
    (interviews ?? []).filter((i) => i.status === "scheduled").length;
  const offersReceived = appList.filter((a) => a.status === "offer_received").length;
  const successRate =
    submittedApps.length > 0
      ? Math.round(
          (appList.filter((a) =>
            ["assessment_pending", "interview_scheduled", "offer_received"].includes(a.status)
          ).length /
            submittedApps.length) *
            100
        )
      : 0;

  // Applications by status chart data
  const statusCounts = new Map<string, number>();
  for (const a of appList) {
    statusCounts.set(a.status, (statusCounts.get(a.status) ?? 0) + 1);
  }
  const applicationsByStatus = Array.from(statusCounts.entries()).map(([status, count]) => ({
    status: status.replace(/_/g, " "),
    count,
  }));

  // Applications over time (last 14 days)
  const dailyMap = new Map<string, number>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    dailyMap.set(d, 0);
  }
  for (const a of appList) {
    const day = (a.submitted_at ?? a.created_at)?.slice(0, 10);
    if (day && dailyMap.has(day)) {
      dailyMap.set(day, (dailyMap.get(day) ?? 0) + 1);
    }
  }
  const applicationsOverTime = Array.from(dailyMap.entries()).map(([date, count]) => ({
    date: date.slice(5),
    count,
  }));

  // Job matches by source category
  const catMap = new Map<string, { count: number; totalScore: number }>();
  for (const m of matchList as any[]) {
    const src = m.jobs?.source ?? "other";
    const cur = catMap.get(src) ?? { count: 0, totalScore: 0 };
    catMap.set(src, { count: cur.count + 1, totalScore: cur.totalScore + m.match_score });
  }
  const matchesByCategory = Array.from(catMap.entries()).map(([category, v]) => ({
    category,
    count: v.count,
    avgScore: Math.round(v.totalScore / v.count),
  }));

  // Conversion funnel
  const conversionFunnel = [
    { stage: "Matched", count: recommendedJobs },
    { stage: "Applied", count: submittedApps.length },
    { stage: "Interview", count: interviewCount },
    { stage: "Offers", count: offersReceived },
  ];

  return NextResponse.json({
    kpis: {
      totalJobsDiscovered: totalJobsDiscovered ?? 0,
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
      conversionFunnel,
    },
    recentActivity: recentLogs ?? [],
  });
}
