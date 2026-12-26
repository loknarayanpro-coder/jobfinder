import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { dbQuery } from "@/lib/db/pool";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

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

  const where: string[] = ["is_active = true"];
  const params: unknown[] = [];
  let idx = 1;
  if (source) { where.push(`source = $${idx++}`); params.push(source); }
  if (workMode) { where.push(`work_mode = $${idx++}`); params.push(workMode); }
  if (employmentType) { where.push(`employment_type = $${idx++}`); params.push(employmentType); }

  const [jobs, matches, applications] = await Promise.all([
    dbQuery(
      `SELECT id, external_id, source, company, title, description, required_skills,
              preferred_skills, location, work_mode, salary_min, salary_max, salary_currency,
              experience_required, experience_min_years, employment_type, canonical_url,
              application_url, application_method, verification_status, posted_at,
              deadline_at, is_active, created_at
       FROM public.jobs
       WHERE ${where.join(" AND ")}
       ORDER BY posted_at DESC NULLS LAST
       LIMIT 200`,
      params
    ),
    dbQuery("SELECT * FROM public.job_matches WHERE user_id = $1", [user.id]),
    dbQuery("SELECT id, job_id, status FROM public.applications WHERE user_id = $1", [user.id]),
  ]);

  const matchMap = new Map(matches.map((m: any) => [m.job_id, m]));
  const appMap = new Map(applications.map((a: any) => [a.job_id, a]));

  let enriched = jobs.map((job: any) => ({
    ...job,
    match: matchMap.get(job.id) ?? null,
    application: appMap.get(job.id) ?? null,
  }));

  if (query) {
    enriched = enriched.filter(
      (j: any) =>
        j.title.toLowerCase().includes(query) ||
        j.company.toLowerCase().includes(query) ||
        j.description.toLowerCase().includes(query) ||
        (j.required_skills ?? []).some((s: string) => s.toLowerCase().includes(query))
    );
  }
  if (location) enriched = enriched.filter((j: any) => j.location.toLowerCase().includes(location));
  if (savedOnly) enriched = enriched.filter((j: any) => j.match?.is_saved === true);
  if (Number.isFinite(minScore) && minScore > 0) {
    enriched = enriched.filter((j: any) => (j.match?.match_score ?? 0) >= minScore);
  }
  enriched = enriched.filter((j: any) => j.match?.is_dismissed !== true);

  enriched.sort((a: any, b: any) => {
    if (sortBy === "newest") {
      return new Date(b.posted_at ?? b.created_at).getTime() - new Date(a.posted_at ?? a.created_at).getTime();
    }
    if (sortBy === "salary") return (b.salary_max ?? 0) - (a.salary_max ?? 0);
    return (b.match?.match_score ?? -1) - (a.match?.match_score ?? -1);
  });

  return NextResponse.json({ jobs: enriched.slice(0, limit), total: enriched.length });
}
