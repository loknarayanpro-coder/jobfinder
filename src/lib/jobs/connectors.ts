import type { NormalizedJob } from "@/types/database";
import { stripHtml } from "@/lib/utils";
import { isAdzunaConfigured, isIndeedConfigured, isLinkedInOAuthConfigured } from "@/lib/env";
import {
  buildNormalizedJobKey,
  canonicalizeUrl,
  deduplicateJobs,
  detectEmploymentType,
  detectWorkMode,
  extractSkillsFromText,
  parseExperienceRequirement,
  parseSalaryRange,
} from "./dedup";

export interface JobSourceConfig {
  id?: string;
  name: string;
  provider_type:
    | "greenhouse"
    | "lever"
    | "remotive"
    | "arbeitnow"
    | "adzuna"
    | "linkedin_official"
    | "indeed_official"
    | "custom_feed";
  board_identifier: string;
  api_base_url?: string | null;
}

export interface ConnectorSyncResult {
  source: string;
  jobs: NormalizedJob[];
  status: "healthy" | "requires_credentials" | "error";
  error?: string;
  fetchedCount: number;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 12000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "AIJobHunter/1.0 (Authorized Public Feed Sync)",
      },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 1. Greenhouse Public Job Board API Connector
 * Official public JSON endpoint: https://boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true
 */
export async function fetchGreenhouseJobs(
  boardIdentifier: string,
  companyLabel?: string,
  sourceId?: string
): Promise<NormalizedJob[]> {
  const safeBoard = encodeURIComponent(boardIdentifier.trim());
  const url = `https://boards-api.greenhouse.io/v1/boards/${safeBoard}/jobs?content=true`;
  const data = await fetchJsonWithTimeout(url);
  const rawJobs: any[] = Array.isArray(data?.jobs) ? data.jobs : [];

  const company = companyLabel || boardIdentifier.replace(/[-_]/g, " ");
  const normalized: NormalizedJob[] = rawJobs.slice(0, 80).map((item) => {
    const desc = stripHtml(String(item.content ?? ""));
    const location = String(item.location?.name ?? "Not specified");
    const appUrl = canonicalizeUrl(String(item.absolute_url ?? `https://boards.greenhouse.io/${safeBoard}/jobs/${item.id}`));
    const skills = extractSkillsFromText(`${item.title} ${desc}`);
    const exp = parseExperienceRequirement(desc);

    return {
      external_id: String(item.id),
      source: "greenhouse",
      source_id: sourceId ?? null,
      company: company.charAt(0).toUpperCase() + company.slice(1),
      title: String(item.title ?? "Software Engineer"),
      description: desc.slice(0, 12000),
      required_skills: skills.required,
      preferred_skills: skills.preferred,
      location,
      work_mode: detectWorkMode(location, desc),
      salary_min: null,
      salary_max: null,
      salary_currency: "USD",
      experience_required: exp.label,
      experience_min_years: exp.minYears,
      employment_type: detectEmploymentType(item.metadata?.find?.((m: any) => m?.name === "Employment Type")?.value, String(item.title ?? "")),
      canonical_url: appUrl,
      normalized_key: buildNormalizedJobKey(company, String(item.title ?? ""), location, appUrl),
      application_url: appUrl,
      // Greenhouse supports approval-required or official partner API submission; never bypass forms
      application_method: "approval_required",
      verification_status: "verified_feed",
      posted_at: item.updated_at ? new Date(item.updated_at).toISOString() : new Date().toISOString(),
      deadline_at: null,
      expires_at: null,
      raw_metadata: { board: boardIdentifier, departments: item.departments?.map((d: any) => d.name) ?? [] },
    };
  });

  return deduplicateJobs(normalized);
}

/**
 * 2. Lever Public Postings API Connector
 * Official public JSON endpoint: https://api.lever.co/v0/postings/{company}?mode=json
 */
export async function fetchLeverJobs(
  boardIdentifier: string,
  companyLabel?: string,
  sourceId?: string
): Promise<NormalizedJob[]> {
  const safeBoard = encodeURIComponent(boardIdentifier.trim());
  const url = `https://api.lever.co/v0/postings/${safeBoard}?mode=json`;
  const data = await fetchJsonWithTimeout(url);
  const rawJobs: any[] = Array.isArray(data) ? data : [];
  const company = companyLabel || boardIdentifier.replace(/[-_]/g, " ");

  const normalized: NormalizedJob[] = rawJobs.slice(0, 80).map((item) => {
    const desc = stripHtml(String(item.descriptionPlain ?? item.description ?? ""));
    const location = String(item.categories?.location ?? "Not specified");
    const appUrl = canonicalizeUrl(String(item.applyUrl ?? item.hostedUrl ?? ""));
    const skills = extractSkillsFromText(`${item.text} ${desc}`);
    const exp = parseExperienceRequirement(desc);

    return {
      external_id: String(item.id),
      source: "lever",
      source_id: sourceId ?? null,
      company: company.charAt(0).toUpperCase() + company.slice(1),
      title: String(item.text ?? "Role"),
      description: desc.slice(0, 12000),
      required_skills: skills.required,
      preferred_skills: skills.preferred,
      location,
      work_mode: detectWorkMode(location, desc, String(item.workplaceType ?? "").toLowerCase() === "remote"),
      salary_min: item.salaryRange?.min ?? null,
      salary_max: item.salaryRange?.max ?? null,
      salary_currency: item.salaryRange?.currency ?? "USD",
      experience_required: exp.label,
      experience_min_years: exp.minYears,
      employment_type: detectEmploymentType(item.categories?.commitment, String(item.text ?? "")),
      canonical_url: canonicalizeUrl(String(item.hostedUrl ?? appUrl)),
      normalized_key: buildNormalizedJobKey(company, String(item.text ?? ""), location, appUrl),
      application_url: appUrl,
      application_method: "external_assisted",
      verification_status: "verified_feed",
      posted_at: item.createdAt ? new Date(item.createdAt).toISOString() : new Date().toISOString(),
      deadline_at: null,
      expires_at: null,
      raw_metadata: { board: boardIdentifier, team: item.categories?.team ?? null },
    };
  });

  return deduplicateJobs(normalized);
}

/**
 * 3. Remotive Public Remote Jobs API Connector
 * Official public JSON API: https://remotive.com/api/remote-jobs
 */
export async function fetchRemotiveJobs(
  category = "software-dev",
  query?: string,
  sourceId?: string
): Promise<NormalizedJob[]> {
  const params = new URLSearchParams();
  if (category && category !== "default") params.set("category", category);
  if (query) params.set("search", query);
  params.set("limit", "60");
  const url = `https://remotive.com/api/remote-jobs?${params.toString()}`;
  const data = await fetchJsonWithTimeout(url);
  const rawJobs: any[] = Array.isArray(data?.jobs) ? data.jobs : [];

  const normalized: NormalizedJob[] = rawJobs.map((item) => {
    const desc = stripHtml(String(item.description ?? ""));
    const location = String(item.candidate_required_location || "Remote (Worldwide)");
    const appUrl = canonicalizeUrl(String(item.url ?? ""));
    const skillsFromTags = Array.isArray(item.tags) ? item.tags.map(String) : [];
    const extracted = extractSkillsFromText(`${item.title} ${desc} ${skillsFromTags.join(" ")}`);
    const salary = parseSalaryRange(item.salary);
    const exp = parseExperienceRequirement(desc);

    return {
      external_id: String(item.id),
      source: "remotive",
      source_id: sourceId ?? null,
      company: String(item.company_name ?? "Unknown"),
      title: String(item.title ?? "Software Engineer"),
      description: desc.slice(0, 12000),
      required_skills: extracted.required,
      preferred_skills: extracted.preferred,
      location,
      work_mode: "remote",
      salary_min: salary.min,
      salary_max: salary.max,
      salary_currency: salary.currency,
      experience_required: exp.label,
      experience_min_years: exp.minYears,
      employment_type: detectEmploymentType(item.job_type, String(item.title ?? "")),
      canonical_url: appUrl,
      normalized_key: buildNormalizedJobKey(
        String(item.company_name ?? ""),
        String(item.title ?? ""),
        location,
        appUrl
      ),
      application_url: appUrl,
      application_method: "external_assisted",
      verification_status: "verified_feed",
      posted_at: item.publication_date ? new Date(item.publication_date).toISOString() : null,
      deadline_at: null,
      expires_at: null,
      raw_metadata: { category: item.category, tags: skillsFromTags },
    };
  });

  return deduplicateJobs(normalized);
}

/**
 * 4. Arbeitnow Public Job Board API Connector
 * Official public JSON API: https://www.arbeitnow.com/api/job-board-api
 */
export async function fetchArbeitnowJobs(sourceId?: string): Promise<NormalizedJob[]> {
  const url = "https://www.arbeitnow.com/api/job-board-api";
  const data = await fetchJsonWithTimeout(url);
  const rawJobs: any[] = Array.isArray(data?.data) ? data.data : [];

  const normalized: NormalizedJob[] = rawJobs.slice(0, 60).map((item) => {
    const desc = stripHtml(String(item.description ?? ""));
    const location = String(item.location ?? "Remote");
    const appUrl = canonicalizeUrl(String(item.url ?? ""));
    const tags = Array.isArray(item.tags) ? item.tags.map(String) : [];
    const extracted = extractSkillsFromText(`${item.title} ${desc} ${tags.join(" ")}`);
    const exp = parseExperienceRequirement(desc);

    return {
      external_id: String(item.slug ?? appUrl),
      source: "arbeitnow",
      source_id: sourceId ?? null,
      company: String(item.company_name ?? "Unknown"),
      title: String(item.title ?? "Software Engineer"),
      description: desc.slice(0, 12000),
      required_skills: extracted.required,
      preferred_skills: extracted.preferred,
      location,
      work_mode: detectWorkMode(location, desc, Boolean(item.remote)),
      salary_min: null,
      salary_max: null,
      salary_currency: "EUR",
      experience_required: exp.label,
      experience_min_years: exp.minYears,
      employment_type: detectEmploymentType((item.job_types ?? []).join(" "), String(item.title ?? "")),
      canonical_url: appUrl,
      normalized_key: buildNormalizedJobKey(String(item.company_name ?? ""), String(item.title ?? ""), location, appUrl),
      application_url: appUrl,
      application_method: "external_assisted",
      verification_status: "verified_feed",
      posted_at: item.created_at ? new Date(Number(item.created_at) * 1000).toISOString() : null,
      deadline_at: null,
      expires_at: null,
      raw_metadata: { tags, job_types: item.job_types ?? [] },
    };
  });

  return deduplicateJobs(normalized);
}

/**
 * 5. Adzuna Official Authorized API Connector
 */
export async function fetchAdzunaJobs(
  country = process.env.ADZUNA_COUNTRY || "in",
  query = "software developer",
  sourceId?: string
): Promise<NormalizedJob[]> {
  if (!isAdzunaConfigured()) {
    throw new Error("Adzuna credentials (ADZUNA_APP_ID, ADZUNA_APP_KEY) are not configured.");
  }
  const params = new URLSearchParams({
    app_id: process.env.ADZUNA_APP_ID!,
    app_key: process.env.ADZUNA_APP_KEY!,
    results_per_page: "40",
    what: query,
    "content-type": "application/json",
  });
  const url = `https://api.adzuna.com/v1/api/jobs/${encodeURIComponent(country)}/search/1?${params.toString()}`;
  const data = await fetchJsonWithTimeout(url);
  const rawJobs: any[] = Array.isArray(data?.results) ? data.results : [];

  return deduplicateJobs(
    rawJobs.map((item) => {
      const desc = stripHtml(String(item.description ?? ""));
      const location = String(item.location?.display_name ?? "India");
      const appUrl = canonicalizeUrl(String(item.redirect_url ?? ""));
      const extracted = extractSkillsFromText(`${item.title} ${desc}`);
      const exp = parseExperienceRequirement(desc);

      return {
        external_id: String(item.id),
        source: "adzuna",
        source_id: sourceId ?? null,
        company: String(item.company?.display_name ?? "Unknown"),
        title: String(item.title ?? "Developer"),
        description: desc.slice(0, 12000),
        required_skills: extracted.required,
        preferred_skills: extracted.preferred,
        location,
        work_mode: detectWorkMode(location, desc),
        salary_min: typeof item.salary_min === "number" ? Math.round(item.salary_min) : null,
        salary_max: typeof item.salary_max === "number" ? Math.round(item.salary_max) : null,
        salary_currency: country.toLowerCase() === "in" ? "INR" : country.toLowerCase() === "gb" ? "GBP" : "USD",
        experience_required: exp.label,
        experience_min_years: exp.minYears,
        employment_type: detectEmploymentType(item.contract_time, String(item.title ?? "")),
        canonical_url: appUrl,
        normalized_key: buildNormalizedJobKey(
          String(item.company?.display_name ?? ""),
          String(item.title ?? ""),
          location,
          appUrl
        ),
        application_url: appUrl,
        application_method: "external_assisted",
        verification_status: "verified_feed",
        posted_at: item.created ? new Date(item.created).toISOString() : null,
        deadline_at: null,
        expires_at: null,
        raw_metadata: { category: item.category?.label ?? null },
      };
    })
  );
}

/**
 * Dispatcher for any configured JobSourceConfig.
 * Strictly honors platform terms: LinkedIn & Indeed NEVER scrape private pages.
 */
export async function syncJobSource(
  source: JobSourceConfig,
  searchQuery?: string
): Promise<ConnectorSyncResult> {
  try {
    switch (source.provider_type) {
      case "greenhouse": {
        const companyLabel = source.name.includes("—")
          ? source.name.split("—")[1].replace(/\(.*\)/, "").trim()
          : source.board_identifier;
        const jobs = await fetchGreenhouseJobs(source.board_identifier, companyLabel, source.id);
        return { source: source.name, jobs, status: "healthy", fetchedCount: jobs.length };
      }
      case "lever": {
        const companyLabel = source.name.includes("—")
          ? source.name.split("—")[1].replace(/\(.*\)/, "").trim()
          : source.board_identifier;
        const jobs = await fetchLeverJobs(source.board_identifier, companyLabel, source.id);
        return { source: source.name, jobs, status: "healthy", fetchedCount: jobs.length };
      }
      case "remotive": {
        const jobs = await fetchRemotiveJobs(source.board_identifier || "software-dev", searchQuery, source.id);
        return { source: source.name, jobs, status: "healthy", fetchedCount: jobs.length };
      }
      case "arbeitnow": {
        const jobs = await fetchArbeitnowJobs(source.id);
        return { source: source.name, jobs, status: "healthy", fetchedCount: jobs.length };
      }
      case "adzuna": {
        if (!isAdzunaConfigured()) {
          return {
            source: source.name,
            jobs: [],
            status: "requires_credentials",
            error: "Configure ADZUNA_APP_ID and ADZUNA_APP_KEY to enable Adzuna discovery.",
            fetchedCount: 0,
          };
        }
        const jobs = await fetchAdzunaJobs(source.board_identifier || "in", searchQuery || "software developer", source.id);
        return { source: source.name, jobs, status: "healthy", fetchedCount: jobs.length };
      }
      case "linkedin_official":
        return {
          source: source.name,
          jobs: [],
          status: "requires_credentials",
          error: isLinkedInOAuthConfigured()
            ? "LinkedIn OIDC OAuth handles identity only. Job search & apply APIs require approved LinkedIn Talent Solutions partner access."
            : "LinkedIn integration requires official OAuth credentials and approved partner API access. Scraping is disabled by policy.",
          fetchedCount: 0,
        };
      case "indeed_official":
        return {
          source: source.name,
          jobs: [],
          status: "requires_credentials",
          error: isIndeedConfigured()
            ? "Partner credentials detected; configure partner feed endpoint for automated ingestion."
            : "Indeed integration requires authorized publisher/partner API credentials. Scraping is disabled by policy.",
          fetchedCount: 0,
        };
      default:
        return {
          source: source.name,
          jobs: [],
          status: "error",
          error: `Unsupported provider type: ${source.provider_type}`,
          fetchedCount: 0,
        };
    }
  } catch (err) {
    return {
      source: source.name,
      jobs: [],
      status: "error",
      error: err instanceof Error ? err.message : "Connector sync failed",
      fetchedCount: 0,
    };
  }
}

/**
 * Checks whether a job application URL is still reachable/active.
 * Never bypasses CAPTCHA or anti-bot walls (treats 403/429 as inconclusive/active, 404/410 as expired).
 */
export async function checkJobUrlActive(url: string): Promise<"active" | "expired" | "unknown"> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: controller.signal,
      headers: { "User-Agent": "AIJobHunter/1.0 LinkCheck" },
    });
    clearTimeout(timer);
    if (res.status === 404 || res.status === 410) return "expired";
    if (res.ok) return "active";
    return "unknown";
  } catch {
    return "unknown";
  }
}
