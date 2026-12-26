import { createAdminClient } from "@/lib/supabase/admin";
import { syncJobSource, checkJobUrlActive, type JobSourceConfig } from "./connectors";
import { computeJobMatch, cosineSimilarity } from "@/lib/matching/engine";
import { generateEmbedding } from "@/lib/ai/openai-service";
import type { JobPreferencesRecord, JobRecord, ProfileRecord } from "@/types/database";

/**
 * Syncs one or all enabled job sources, upserts canonicalized/deduplicated jobs,
 * and updates source health telemetry.
 */
export async function runJobSourcesSync(options?: {
  sourceId?: string;
  query?: string;
}): Promise<{
  totalFetched: number;
  totalUpserted: number;
  results: Array<{ name: string; status: string; count: number; error?: string }>;
}> {
  const admin = createAdminClient();
  let sourceQuery = admin.from("job_sources").select("*");
  if (options?.sourceId) {
    sourceQuery = sourceQuery.eq("id", options.sourceId);
  } else {
    sourceQuery = sourceQuery.eq("is_enabled", true);
  }
  const { data: sources, error: srcErr } = await sourceQuery;
  if (srcErr) throw new Error(srcErr.message);

  let totalFetched = 0;
  let totalUpserted = 0;
  const results: Array<{ name: string; status: string; count: number; error?: string }> = [];

  for (const source of (sources ?? []) as JobSourceConfig[]) {
    const syncRes = await syncJobSource(source, options?.query);
    totalFetched += syncRes.fetchedCount;

    if (syncRes.jobs.length > 0) {
      const nowIso = new Date().toISOString();
      const rows = syncRes.jobs.map((job) => ({
        ...job,
        last_seen_at: nowIso,
        is_active: true,
      }));
      const { error: upsertErr } = await admin
        .from("jobs")
        .upsert(rows, { onConflict: "normalized_key" });

      if (upsertErr) {
        results.push({
          name: source.name,
          status: "error",
          count: 0,
          error: upsertErr.message,
        });
        await admin
          .from("job_sources")
          .update({
            status: "error",
            last_error: upsertErr.message,
            last_synced_at: nowIso,
          })
          .eq("id", source.id);
        continue;
      }
      totalUpserted += rows.length;
    }

    await admin
      .from("job_sources")
      .update({
        status: syncRes.status,
        last_error: syncRes.error ?? null,
        last_synced_at: new Date().toISOString(),
        jobs_indexed_count: syncRes.fetchedCount,
      })
      .eq("id", source.id);

    results.push({
      name: source.name,
      status: syncRes.status,
      count: syncRes.fetchedCount,
      error: syncRes.error,
    });
  }

  return { totalFetched, totalUpserted, results };
}

/**
 * Computes and upserts job_matches for a specific user across active jobs.
 * Supports optional OpenAI semantic embeddings when configured.
 */
export async function recomputeMatchesForUser(userId: string): Promise<{
  matchedCount: number;
  highMatchCount: number;
}> {
  const admin = createAdminClient();

  const [{ data: profile }, { data: preferences }, { data: userSkills }] =
    await Promise.all([
      admin.from("profiles").select("*").eq("user_id", userId).maybeSingle(),
      admin.from("job_preferences").select("*").eq("user_id", userId).maybeSingle(),
      admin
        .from("user_skills")
        .select("proficiency, skills(name)")
        .eq("user_id", userId),
    ]);

  if (!profile) {
    return { matchedCount: 0, highMatchCount: 0 };
  }

  const skillNames = (userSkills ?? [])
    .map((row: any) => row.skills?.name)
    .filter((s: unknown): s is string => typeof s === "string");

  const { data: jobs } = await admin
    .from("jobs")
    .select("*")
    .eq("is_active", true)
    .order("posted_at", { ascending: false, nullsFirst: false })
    .limit(150);

  if (!jobs || jobs.length === 0) {
    return { matchedCount: 0, highMatchCount: 0 };
  }

  const prefs = (preferences as JobPreferencesRecord) ?? {
    target_roles: [],
    locations: [],
    work_modes: ["remote", "hybrid", "onsite"],
    employment_types: ["full_time", "internship"],
    min_salary: null,
    max_salary: null,
    matching_weights: {
      skills: 30,
      experience: 20,
      role: 15,
      education: 10,
      projects: 10,
      location: 5,
      salary: 5,
      employmentType: 5,
    },
    excluded_companies: [],
    minimum_match_score: 60,
  };

  // Optional user profile embedding for semantic similarity bonus
  let userEmbedding: number[] | null = null;
  try {
    const profileText = [
      (profile as ProfileRecord).headline ?? "",
      (profile as ProfileRecord).summary ?? "",
      `Skills: ${skillNames.join(", ")}`,
      `Target roles: ${(prefs.target_roles ?? []).join(", ")}`,
      `Education: ${(profile as ProfileRecord).education ?? ""}`,
    ].join("\n");
    userEmbedding = await generateEmbedding(profileText);
  } catch {
    userEmbedding = null;
  }

  const excludedSet = new Set(
    (prefs.excluded_companies ?? []).map((c) => c.toLowerCase().trim())
  );

  const matchRows = [];
  let highMatchCount = 0;

  for (const job of jobs as (JobRecord & { embedding?: number[] | string | null })[]) {
    if (excludedSet.has(job.company.toLowerCase().trim())) {
      continue;
    }

    let sim: number | null = null;
    if (userEmbedding && job.embedding) {
      const jobVec =
        typeof job.embedding === "string"
          ? JSON.parse(job.embedding)
          : job.embedding;
      if (Array.isArray(jobVec) && jobVec.length === userEmbedding.length) {
        sim = cosineSimilarity(userEmbedding, jobVec);
      }
    }

    const res = computeJobMatch(
      {
        profile: profile as ProfileRecord,
        skills: skillNames,
        preferences: prefs,
        semanticSimilarity: sim,
      },
      job
    );

    if (res.match_score >= (prefs.minimum_match_score ?? 60)) {
      highMatchCount++;
    }

    matchRows.push({
      user_id: userId,
      job_id: job.id,
      match_score: res.match_score,
      breakdown: res.breakdown,
      matched_skills: res.matched_skills,
      missing_skills: res.missing_skills,
      eligibility_concerns: res.eligibility_concerns,
      reasons: res.reasons,
      suggested_improvements: res.suggested_improvements,
      explanation: res.explanation,
      semantic_similarity: res.semantic_similarity,
      updated_at: new Date().toISOString(),
    });
  }

  if (matchRows.length > 0) {
    await admin
      .from("job_matches")
      .upsert(matchRows, { onConflict: "user_id,job_id" });
  }

  return { matchedCount: matchRows.length, highMatchCount };
}

/**
 * Marks expired jobs inactive based on deadline_at, staleness, and HTTP checks.
 */
export async function runExpiredJobsSweep(sampleLimit = 25): Promise<{
  checked: number;
  markedExpired: number;
}> {
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  // 1. Deadline passed
  const { data: pastDeadline } = await admin
    .from("jobs")
    .update({ is_active: false, verification_status: "expired" })
    .eq("is_active", true)
    .lt("deadline_at", nowIso)
    .select("id");

  // 2. Spot-check oldest seen listings via HTTP HEAD
  const { data: candidates } = await admin
    .from("jobs")
    .select("id, application_url")
    .eq("is_active", true)
    .order("last_seen_at", { ascending: true })
    .limit(sampleLimit);

  let markedExpired = pastDeadline?.length ?? 0;
  const rows = candidates ?? [];
  const batchSize = 5;
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    const checks = await Promise.all(
      batch.map(async (job) => ({
        id: job.id,
        status: await checkJobUrlActive(job.application_url),
      }))
    );
    const expiredIds = checks.filter((c) => c.status === "expired").map((c) => c.id);
    const aliveIds = checks.filter((c) => c.status !== "expired").map((c) => c.id);

    if (expiredIds.length > 0) {
      await admin
        .from("jobs")
        .update({ is_active: false, verification_status: "expired" })
        .in("id", expiredIds);
      markedExpired += expiredIds.length;
    }
    if (aliveIds.length > 0) {
      await admin
        .from("jobs")
        .update({ last_seen_at: nowIso })
        .in("id", aliveIds);
    }
  }

  return { checked: rows.length, markedExpired };
}
