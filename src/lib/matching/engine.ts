import {
  DEFAULT_MATCHING_WEIGHTS,
  type JobMatchResult,
  type JobPreferencesRecord,
  type JobRecord,
  type MatchingWeights,
  type ProfileRecord,
} from "@/types/database";

export interface MatchCandidateProfile {
  profile: Pick<
    ProfileRecord,
    | "education"
    | "experience_level"
    | "years_of_experience"
    | "headline"
    | "summary"
    | "projects"
    | "internships"
    | "work_experience"
  >;
  skills: string[];
  preferences: Pick<
    JobPreferencesRecord,
    | "target_roles"
    | "locations"
    | "work_modes"
    | "employment_types"
    | "min_salary"
    | "max_salary"
    | "matching_weights"
  >;
  semanticSimilarity?: number | null;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return Math.max(0, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
}

function normalizeWeights(raw?: Partial<MatchingWeights> | null): MatchingWeights {
  const merged: MatchingWeights = {
    ...DEFAULT_MATCHING_WEIGHTS,
    ...(raw ?? {}),
  };
  const sum = Object.values(merged).reduce((acc, v) => acc + Math.max(0, v), 0);
  if (sum <= 0) return DEFAULT_MATCHING_WEIGHTS;
  return {
    skills: (Math.max(0, merged.skills) / sum) * 100,
    experience: (Math.max(0, merged.experience) / sum) * 100,
    role: (Math.max(0, merged.role) / sum) * 100,
    education: (Math.max(0, merged.education) / sum) * 100,
    projects: (Math.max(0, merged.projects) / sum) * 100,
    location: (Math.max(0, merged.location) / sum) * 100,
    salary: (Math.max(0, merged.salary) / sum) * 100,
    employmentType: (Math.max(0, merged.employmentType) / sum) * 100,
  };
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9+#.\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 2)
  );
}

/**
 * Computes a transparent, configurable 0-100 match score comparing a user profile
 * against a real job posting. Explicitly distinguishes match similarity from
 * confirmed legal/experience eligibility.
 */
export function computeJobMatch(
  candidate: MatchCandidateProfile,
  job: Pick<
    JobRecord,
    | "title"
    | "company"
    | "description"
    | "required_skills"
    | "preferred_skills"
    | "location"
    | "work_mode"
    | "salary_min"
    | "salary_max"
    | "experience_min_years"
    | "experience_required"
    | "employment_type"
  >
): JobMatchResult {
  const weights = normalizeWeights(candidate.preferences.matching_weights);
  const userSkillsLower = new Map(
    candidate.skills.map((s) => [s.toLowerCase().trim(), s])
  );
  const projectSkillText = (candidate.profile.projects ?? [])
    .map((p) => `${p.name} ${p.description} ${(p.techStack ?? []).join(" ")}`)
    .join(" ")
    .toLowerCase();

  const eligibilityConcerns: string[] = [];
  const reasons: string[] = [];
  const suggestedImprovements: string[] = [];

  // 1. Technical Skills Score (default 30%)
  const allJobSkills = Array.from(
    new Set([...(job.required_skills ?? []), ...(job.preferred_skills ?? [])])
  );
  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const skill of allJobSkills) {
    const key = skill.toLowerCase().trim();
    const hasDirectly = userSkillsLower.has(key);
    const hasInProjects =
      projectSkillText.length > 0 && projectSkillText.includes(key);
    if (hasDirectly || hasInProjects) {
      matchedSkills.push(skill);
    } else {
      missingSkills.push(skill);
    }
  }

  let skillsRatio = 0.55; // neutral when job lists no structured skills
  if (allJobSkills.length > 0) {
    const reqSet = new Set((job.required_skills ?? []).map((s) => s.toLowerCase()));
    const matchedReq = matchedSkills.filter((s) => reqSet.has(s.toLowerCase())).length;
    const totalReq = job.required_skills?.length ?? 0;
    const matchedPref = matchedSkills.length - matchedReq;
    const totalPref = job.preferred_skills?.length ?? 0;
    if (totalReq > 0 && totalPref > 0) {
      skillsRatio = 0.8 * (matchedReq / totalReq) + 0.2 * (matchedPref / totalPref);
    } else if (totalReq > 0) {
      skillsRatio = matchedReq / totalReq;
    } else {
      skillsRatio = matchedSkills.length / allJobSkills.length;
    }
  }
  const skillsScore = Math.round(skillsRatio * 100);
  if (matchedSkills.length > 0) {
    reasons.push(`Matches ${matchedSkills.length} of ${allJobSkills.length} extracted skills (${matchedSkills.slice(0, 5).join(", ")}).`);
  }
  if (missingSkills.length > 0) {
    suggestedImprovements.push(`Consider highlighting verified experience or building a small project with: ${missingSkills.slice(0, 4).join(", ")}.`);
  }

  // 2. Experience Score (default 20%)
  const userYears = Number(candidate.profile.years_of_experience ?? 0);
  const hasInternships = (candidate.profile.internships?.length ?? 0) > 0;
  const effectiveYears =
    candidate.profile.experience_level === "fresher" && hasInternships
      ? Math.max(userYears, 0.5)
      : userYears;
  const minReqYears = job.experience_min_years;

  let experienceScore = 75;
  if (minReqYears !== null && minReqYears !== undefined) {
    if (effectiveYears >= minReqYears) {
      experienceScore = 100;
      reasons.push(`Experience (${effectiveYears} yrs) meets the stated requirement (${minReqYears}+ yrs).`);
    } else if (minReqYears - effectiveYears <= 1) {
      experienceScore = 65;
      eligibilityConcerns.push(
        `Role states ${job.experience_required ?? `${minReqYears}+ years`}, slightly above your listed ${userYears} years.`
      );
    } else {
      experienceScore = Math.max(15, Math.round((effectiveYears / minReqYears) * 60));
      eligibilityConcerns.push(
        `Experience gap: role requests ${job.experience_required ?? `${minReqYears}+ years`}, profile lists ${userYears} years. High skill similarity does not guarantee eligibility.`
      );
    }
  } else if (/\b(senior|staff|principal|lead|architect)\b/i.test(job.title) && effectiveYears < 3) {
    experienceScore = 25;
    eligibilityConcerns.push("Seniority mismatch: job title suggests Senior/Lead level.");
  }

  // 3. Job Role Relevance (default 15%)
  const titleTokens = tokenize(job.title);
  const targetTokens = tokenize(
    [
      ...(candidate.preferences.target_roles ?? []),
      candidate.profile.headline ?? "",
    ].join(" ")
  );
  let roleOverlap = 0;
  for (const t of titleTokens) {
    if (targetTokens.has(t)) roleOverlap++;
  }
  const roleScore =
    targetTokens.size === 0
      ? 60
      : titleTokens.size === 0
        ? 50
        : Math.min(100, Math.round((roleOverlap / Math.max(1, Math.min(titleTokens.size, 3))) * 100));
  if (roleScore >= 70) {
    reasons.push(`Role title "${job.title}" aligns well with your target roles.`);
  }

  // 4. Education Score (default 10%)
  const eduText = (candidate.profile.education ?? "").toLowerCase();
  const descLower = job.description.toLowerCase();
  let educationScore = 80;
  const requiresPhd = /\bph\.?d\b/i.test(descLower) && !/preferred|plus|bonus/i.test(descLower);
  const requiresMasters = /\b(master'?s|m\.?tech|m\.?sc|mba)\b/i.test(descLower) && /\brequired\b/i.test(descLower);
  if (requiresPhd && !eduText.includes("phd") && !eduText.includes("doctorate")) {
    educationScore = 25;
    eligibilityConcerns.push("Job description mentions a PhD requirement.");
  } else if (requiresMasters && !/(master|m\.?tech|m\.?sc|mba|phd)/i.test(eduText)) {
    educationScore = 50;
    eligibilityConcerns.push("Job description may prefer or require a Master's degree.");
  } else if (eduText.length > 0) {
    educationScore = 95;
  }

  // 5. Project Relevance (default 10%)
  const jobDescTokens = tokenize(`${job.title} ${allJobSkills.join(" ")} ${job.description.slice(0, 1200)}`);
  const projTokens = tokenize(projectSkillText);
  let projScore = 50;
  if (projTokens.size > 0 && jobDescTokens.size > 0) {
    let overlap = 0;
    for (const s of allJobSkills) {
      if (projectSkillText.includes(s.toLowerCase())) overlap++;
    }
    if (allJobSkills.length > 0) {
      projScore = Math.min(100, Math.max(30, Math.round((overlap / Math.max(1, Math.min(allJobSkills.length, 5))) * 100)));
    } else {
      let tokOverlap = 0;
      for (const tok of projTokens) {
        if (jobDescTokens.has(tok)) tokOverlap++;
      }
      projScore = Math.min(100, Math.round((tokOverlap / Math.max(1, Math.min(projTokens.size, 8))) * 100));
    }
    if (projScore >= 70) {
      reasons.push("Your portfolio projects demonstrate relevant technologies for this role.");
    }
  } else if ((candidate.profile.projects?.length ?? 0) === 0) {
    suggestedImprovements.push("Add verified projects to strengthen your project relevance score.");
  }

  // 6. Location & Work Mode Score (default 5%)
  const prefLocs = (candidate.preferences.locations ?? []).map((l) => l.toLowerCase());
  const prefModes = (candidate.preferences.work_modes ?? []).map((m) => m.toLowerCase());
  const jobLocLower = job.location.toLowerCase();
  let locationScore = 60;
  if (job.work_mode === "remote" && (prefModes.includes("remote") || prefModes.length === 0)) {
    locationScore = 100;
    reasons.push("Remote role matches your work-mode preference.");
  } else if (prefLocs.some((loc) => jobLocLower.includes(loc) || loc.includes(jobLocLower))) {
    locationScore = 100;
    reasons.push(`Location (${job.location}) matches your preferred locations.`);
  } else if (prefLocs.length === 0) {
    locationScore = 75;
  } else {
    locationScore = job.work_mode === "remote" ? 80 : 30;
    if (job.work_mode !== "remote") {
      eligibilityConcerns.push(`Location (${job.location}) is outside your listed preferred locations.`);
    }
  }

  // 7. Salary Preference Score (default 5%)
  let salaryScore = 70; // neutral if salary not disclosed
  const prefMin = candidate.preferences.min_salary;
  if (prefMin != null && job.salary_max != null) {
    if (job.salary_max >= prefMin) {
      salaryScore = 100;
    } else {
      salaryScore = Math.max(20, Math.round((job.salary_max / prefMin) * 80));
      eligibilityConcerns.push("Disclosed upper salary range appears below your minimum expectation.");
    }
  }

  // 8. Employment Type Score (default 5%)
  const prefTypes = candidate.preferences.employment_types ?? [];
  const empTypeScore =
    prefTypes.length === 0 || prefTypes.includes(job.employment_type) ? 100 : 30;

  // Weighted composite score
  const weightedTotal =
    (skillsScore * weights.skills +
      experienceScore * weights.experience +
      roleScore * weights.role +
      educationScore * weights.education +
      projScore * weights.projects +
      locationScore * weights.location +
      salaryScore * weights.salary +
      empTypeScore * weights.employmentType) /
    100;

  // Optional semantic similarity blend (15% influence when OpenAI embedding exists)
  const sim = candidate.semanticSimilarity;
  const finalScore =
    sim !== null && sim !== undefined
      ? Math.round(weightedTotal * 0.85 + Math.max(0, Math.min(1, sim)) * 100 * 0.15)
      : Math.round(weightedTotal);

  const boundedScore = Math.max(0, Math.min(100, finalScore));

  const explanation =
    reasons.length > 0
      ? `${reasons.slice(0, 2).join(" ")}${eligibilityConcerns.length > 0 ? ` Note: ${eligibilityConcerns[0]}` : ""}`
      : `Scored ${boundedScore}/100 based on structured profile overlap with this ${job.company} listing.`;

  return {
    match_score: boundedScore,
    breakdown: {
      skills: skillsScore,
      experience: experienceScore,
      role: roleScore,
      education: educationScore,
      projects: projScore,
      location: locationScore,
      salary: salaryScore,
      employmentType: empTypeScore,
      semanticSimilarity: sim ?? null,
    },
    matched_skills: matchedSkills,
    missing_skills: missingSkills,
    eligibility_concerns: eligibilityConcerns,
    reasons,
    suggested_improvements: suggestedImprovements,
    explanation,
    semantic_similarity: sim ?? null,
  };
}
