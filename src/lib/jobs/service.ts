import { dbQuery, dbQueryOne } from "@/lib/db/pool";
import { syncJobSource, checkJobUrlActive, type JobSourceConfig } from "./connectors";
import { computeJobMatch, cosineSimilarity } from "@/lib/matching/engine";
import { generateEmbedding } from "@/lib/ai/openai-service";
import type { JobPreferencesRecord, JobRecord, ProfileRecord } from "@/types/database";

export async function runJobSourcesSync(options?: {
  sourceId?: string;
  query?: string;
}): Promise<{
  totalFetched: number;
  totalUpserted: number;
  results: Array<{ name: string; status: string; count: number; error?: string }>;
}> {
  const sources = options?.sourceId
    ? await dbQuery<JobSourceConfig>("SELECT * FROM public.job_sources WHERE id = $1", [options.sourceId])
    : await dbQuery<JobSourceConfig>("SELECT * FROM public.job_sources WHERE is_enabled = true");

  let totalFetched = 0;
  let totalUpserted = 0;
  const results: Array<{ name: string; status: string; count: number; error?: string }> = [];

  for (const source of sources) {
    const syncRes = await syncJobSource(source, options?.query);
    totalFetched += syncRes.fetchedCount;
    const nowIso = new Date().toISOString();

    if (syncRes.jobs.length > 0) {
      try {
        for (const job of syncRes.jobs) {
          await dbQuery(
            `INSERT INTO public.jobs (
              external_id, source, source_id, company, title, description,
              required_skills, preferred_skills, location, work_mode,
              salary_min, salary_max, salary_currency, experience_required,
              experience_min_years, employment_type, canonical_url, normalized_key,
              application_url, application_method, verification_status,
              posted_at, deadline_at, expires_at, last_seen_at, is_active, raw_metadata
            ) VALUES (
              $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,true,$26::jsonb
            )
            ON CONFLICT (normalized_key) DO UPDATE SET
              title = EXCLUDED.title,
              description = EXCLUDED.description,
              required_skills = EXCLUDED.required_skills,
              preferred_skills = EXCLUDED.preferred_skills,
              location = EXCLUDED.location,
              salary_min = COALESCE(EXCLUDED.salary_min, public.jobs.salary_min),
              salary_max = COALESCE(EXCLUDED.salary_max, public.jobs.salary_max),
              last_seen_at = EXCLUDED.last_seen_at,
              is_active = true,
              updated_at = now()`,
            [
              job.external_id,
              job.source,
              job.source_id ?? null,
              job.company,
              job.title,
              job.description,
              job.required_skills,
              job.preferred_skills,
              job.location,
              job.work_mode,
              job.salary_min,
              job.salary_max,
              job.salary_currency,
              job.experience_required,
              job.experience_min_years,
              job.employment_type,
              job.canonical_url,
              job.normalized_key,
              job.application_url,
              job.application_method,
              job.verification_status,
              job.posted_at,
              job.deadline_at,
              job.expires_at,
              nowIso,
              JSON.stringify(job.raw_metadata ?? {}),
            ]
          );
          totalUpserted++;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Database upsert failed";
        await dbQuery(
          "UPDATE public.job_sources SET status='error', last_error=$1, last_synced_at=$2 WHERE id=$3",
          [msg, nowIso, source.id]
        );
        results.push({ name: source.name, status: "error", count: 0, error: msg });
        continue;
      }
    }

    await dbQuery(
      `UPDATE public.job_sources
       SET status=$1, last_error=$2, last_synced_at=$3, jobs_indexed_count=$4
       WHERE id=$5`,
      [syncRes.status, syncRes.error ?? null, nowIso, syncRes.fetchedCount, source.id]
    );
    results.push({
      name: source.name,
      status: syncRes.status,
      count: syncRes.fetchedCount,
      error: syncRes.error,
    });
  }

  return { totalFetched, totalUpserted, results };
}

export async function recomputeMatchesForUser(userId: string): Promise<{
  matchedCount: number;
  highMatchCount: number;
}> {
  const [profile, preferences, skillRows, jobs] = await Promise.all([
    dbQueryOne<ProfileRecord>("SELECT * FROM public.profiles WHERE user_id = $1", [userId]),
    dbQueryOne<JobPreferencesRecord>("SELECT * FROM public.job_preferences WHERE user_id = $1", [userId]),
    dbQuery<{ name: string }>(
      `SELECT s.name FROM public.user_skills us
       JOIN public.skills s ON s.id = us.skill_id
       WHERE us.user_id = $1`,
      [userId]
    ),
    dbQuery<JobRecord & { embedding?: string | null }>(
      `SELECT id, title, company, description, required_skills, preferred_skills,
              location, work_mode, salary_min, salary_max, experience_min_years,
              experience_required, employment_type, embedding::text as embedding
       FROM public.jobs
       WHERE is_active = true
       ORDER BY posted_at DESC NULLS LAST
       LIMIT 150`
    ),
  ]);

  if (!profile || jobs.length === 0) {
    return { matchedCount: 0, highMatchCount: 0 };
  }

  const skillNames = skillRows.map((r) => r.name);
  const prefs = preferences ?? ({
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
  } as unknown as JobPreferencesRecord);

  let userEmbedding: number[] | null = null;
  try {
    const profileText = [
      profile.headline ?? "",
      profile.summary ?? "",
      `Skills: ${skillNames.join(", ")}`,
      `Target roles: ${(prefs.target_roles ?? []).join(", ")}`,
      `Education: ${profile.education ?? ""}`,
    ].join("\n");
    userEmbedding = await generateEmbedding(profileText);
  } catch {
    userEmbedding = null;
  }

  const excludedSet = new Set(
    (prefs.excluded_companies ?? []).map((c) => c.toLowerCase().trim())
  );

  let matchedCount = 0;
  let highMatchCount = 0;

  for (const job of jobs) {
    if (excludedSet.has(job.company.toLowerCase().trim())) continue;

    let sim: number | null = null;
    if (userEmbedding && job.embedding) {
      try {
        const jobVec = JSON.parse(job.embedding);
        if (Array.isArray(jobVec) && jobVec.length === userEmbedding.length) {
          sim = cosineSimilarity(userEmbedding, jobVec);
        }
      } catch {
        sim = null;
      }
    }

    const res = computeJobMatch(
      { profile, skills: skillNames, preferences: prefs, semanticSimilarity: sim },
      job
    );

    if (res.match_score >= (prefs.minimum_match_score ?? 60)) highMatchCount++;

    await dbQuery(
      `INSERT INTO public.job_matches (
        user_id, job_id, match_score, breakdown, matched_skills, missing_skills,
        eligibility_concerns, reasons, suggested_improvements, explanation,
        semantic_similarity, updated_at
      ) VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10,$11,now())
      ON CONFLICT (user_id, job_id) DO UPDATE SET
        match_score = EXCLUDED.match_score,
        breakdown = EXCLUDED.breakdown,
        matched_skills = EXCLUDED.matched_skills,
        missing_skills = EXCLUDED.missing_skills,
        eligibility_concerns = EXCLUDED.eligibility_concerns,
        reasons = EXCLUDED.reasons,
        suggested_improvements = EXCLUDED.suggested_improvements,
        explanation = EXCLUDED.explanation,
        semantic_similarity = EXCLUDED.semantic_similarity,
        updated_at = now()`,
      [
        userId,
        job.id,
        res.match_score,
        JSON.stringify(res.breakdown),
        res.matched_skills,
        res.missing_skills,
        res.eligibility_concerns,
        res.reasons,
        res.suggested_improvements,
        res.explanation,
        res.semantic_similarity,
      ]
    );
    matchedCount++;
  }

  return { matchedCount, highMatchCount };
}

export async function runExpiredJobsSweep(sampleLimit = 25): Promise<{
  checked: number;
  markedExpired: number;
}> {
  const nowIso = new Date().toISOString();
  const expiredPastDeadline = await dbQuery<{ id: string }>(
    `UPDATE public.jobs SET is_active = false, verification_status = 'expired'
     WHERE is_active = true AND deadline_at < $1
     RETURNING id`,
    [nowIso]
  );

  const candidates = await dbQuery<{ id: string; application_url: string }>(
    `SELECT id, application_url FROM public.jobs
     WHERE is_active = true
     ORDER BY last_seen_at ASC
     LIMIT $1`,
    [sampleLimit]
  );

  let markedExpired = expiredPastDeadline.length;
  const batchSize = 5;
  for (let i = 0; i < candidates.length; i += batchSize) {
    const batch = candidates.slice(i, i + batchSize);
    const checks = await Promise.all(
      batch.map(async (job) => ({
        id: job.id,
        status: await checkJobUrlActive(job.application_url),
      }))
    );
    const expiredIds = checks.filter((c) => c.status === "expired").map((c) => c.id);
    const aliveIds = checks.filter((c) => c.status !== "expired").map((c) => c.id);

    if (expiredIds.length > 0) {
      await dbQuery(
        `UPDATE public.jobs SET is_active = false, verification_status = 'expired'
         WHERE id = ANY($1::uuid[])`,
        [expiredIds]
      );
      markedExpired += expiredIds.length;
    }
    if (aliveIds.length > 0) {
      await dbQuery(
        `UPDATE public.jobs SET last_seen_at = $1 WHERE id = ANY($2::uuid[])`,
        [nowIso, aliveIds]
      );
    }
  }

  return { checked: candidates.length, markedExpired };
}
