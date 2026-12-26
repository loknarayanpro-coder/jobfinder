import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim().toLowerCase() ?? "";
  const source = searchParams.get("source")?.trim() ?? "";
  const workMode = searchParams.get("workMode")?.trim() ?? "";
  const employmentType = searchParams.get("employmentType")?.trim() ?? "";
  const location = searchParams.get("location")?.trim().toLowerCase() ?? "";
  const minScore = Number(searchParams.get("minScore") ?? "0");
  const savedOnly = searchParams.get("saved") === "true";
  const sortBy = searchParams.get("sort") ?? "match";
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? "40")));

  let jobQuery = supabase
    .from("jobs")
    .select("id, external_id, source, company, title, description, required_skills, preferred_skills, location, work_mode, salary_min, salary_max, salary_currency, experience_required, experience_min_years, employment_type, canonical_url, application_url, application_method, verification_status, posted_at, deadline_at, is_active, created_at")
    .eq("is_active", true)
    .order("posted_at", { ascending: false, nullsFirst: false })
    .limit(200);

  if (source) jobQuery = jobQuery.eq("source", source);
  if (workMode) jobQuery = jobQuery.eq("work_mode", workMode);
  if (employmentType) jobQuery = jobQuery.eq("employment_type", employmentType);

  const [{ data: jobs, error: jobErr }, { data: matches }, { data: applications }] =
    await Promise.all([
      jobQuery,
      supabase.from("job_matches").select("*").eq("user_id", user.id),
      supabase.from("applications").select("id, job_id, status").eq("user_id", user.id),
    ]);

  if (jobErr) {
    return NextResponse.json({ error: jobErr.message }, { status: 500 });
  }

  const matchMap = new Map((matches ?? []).map((m) => [m.job_id, m]));
  const appMap = new Map((applications ?? []).map((a) => [a.job_id, a]));

  let enriched = (jobs ?? []).map((job) => {
    const match = matchMap.get(job.id) ?? null;
    const app = appMap.get(job.id) ?? null;
    return {
      ...job,
      match,
      application: app,
    };
  });

  if (query) {
    enriched = enriched.filter(
      (j) =>
        j.title.toLowerCase().includes(query) ||
        j.company.toLowerCase().includes(query) ||
        j.description.toLowerCase().includes(query) ||
        (j.required_skills ?? []).some((s: string) => s.toLowerCase().includes(query))
    );
  }
  if (location) {
    enriched = enriched.filter((j) => j.location.toLowerCase().includes(location));
  }
  if (savedOnly) {
    enriched = enriched.filter((j) => j.match?.is_saved === true);
  }
  if (Number.isFinite(minScore) && minScore > 0) {
    enriched = enriched.filter((j) => (j.match?.match_score ?? 0) >= minScore);
  }
  enriched = enriched.filter((j) => j.match?.is_dismissed !== true);

  enriched.sort((a, b) => {
    if (sortBy === "newest") {
      return new Date(b.posted_at ?? b.created_at).getTime() - new Date(a.posted_at ?? a.created_at).getTime();
    }
    if (sortBy === "salary") {
      return (b.salary_max ?? 0) - (a.salary_max ?? 0);
    }
    return (b.match?.match_score ?? -1) - (a.match?.match_score ?? -1);
  });

  return NextResponse.json({
    jobs: enriched.slice(0, limit),
    total: enriched.length,
  });
}
