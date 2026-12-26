import crypto from "crypto";
import type { EmploymentType, WorkMode } from "@/types/database";

const KNOWN_SKILLS = [
  "Java",
  "Spring Boot",
  "Spring",
  "Microservices",
  "REST API",
  "GraphQL",
  "Node.js",
  "Express.js",
  "Python",
  "Django",
  "FastAPI",
  "Flask",
  "Go",
  "Golang",
  "Rust",
  "C++",
  "C#",
  ".NET",
  "SQL",
  "PostgreSQL",
  "MySQL",
  "MongoDB",
  "Redis",
  "Elasticsearch",
  "Hibernate",
  "JPA",
  "Maven",
  "Gradle",
  "JavaScript",
  "TypeScript",
  "React",
  "Next.js",
  "Vue.js",
  "Angular",
  "HTML",
  "CSS",
  "Tailwind CSS",
  "Redux",
  "Data Structures",
  "Algorithms",
  "DSA",
  "System Design",
  "OOP",
  "Docker",
  "Kubernetes",
  "AWS",
  "Azure",
  "GCP",
  "CI/CD",
  "Git",
  "GitHub Actions",
  "Linux",
  "Terraform",
  "JUnit",
  "Mockito",
  "Jest",
  "Playwright",
  "Cypress",
  "Selenium",
  "Kafka",
  "RabbitMQ",
  "Spark",
  "Airflow",
  "Machine Learning",
  "Deep Learning",
  "OpenAI",
  "LangChain",
  "PyTorch",
  "TensorFlow",
  "NLP",
  "Supabase",
  "Prisma",
  "Firebase",
  "WebSockets",
  "gRPC",
];

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "ref",
  "source",
  "gh_src",
  "lever-source",
  "trk",
  "trackingid",
]);

export function canonicalizeUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = "";
    parsed.hostname = parsed.hostname.toLowerCase();
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.searchParams.sort();
    // Remove trailing slash on non-root paths
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

export function normalizeTextPart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(inc|llc|ltd|pvt|private|limited|corp|corporation|technologies|tech)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildNormalizedJobKey(
  company: string,
  title: string,
  location: string,
  canonicalUrl: string
): string {
  const signature = `${normalizeTextPart(company)}|${normalizeTextPart(title)}|${normalizeTextPart(location || "remote")}`;
  // Fallback hash incorporates canonical URL when company/title/location are sparse
  const raw = signature.replace(/\|/g, "").length >= 6 ? signature : canonicalUrl;
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 40);
}

export function extractSkillsFromText(text: string): {
  required: string[];
  preferred: string[];
} {
  const lower = text.toLowerCase();
  const preferredSplit = lower.split(/\b(preferred|nice to have|bonus|plus|good to have)\b/i);
  const requiredPart = preferredSplit[0] || lower;
  const preferredPart = preferredSplit.slice(1).join(" ");

  const matchesSkill = (haystack: string, skill: string): boolean => {
    const escaped = skill
      .toLowerCase()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i");
    return regex.test(haystack);
  };

  const required: string[] = [];
  const preferred: string[] = [];

  for (const skill of KNOWN_SKILLS) {
    if (matchesSkill(requiredPart, skill)) {
      required.push(skill === "Golang" ? "Go" : skill);
    } else if (preferredPart && matchesSkill(preferredPart, skill)) {
      preferred.push(skill === "Golang" ? "Go" : skill);
    }
  }

  return {
    required: Array.from(new Set(required)),
    preferred: Array.from(new Set(preferred.filter((s) => !required.includes(s)))),
  };
}

export function detectWorkMode(location: string, description: string, isRemoteFlag?: boolean): WorkMode {
  if (isRemoteFlag) return "remote";
  const combined = `${location} ${description.slice(0, 800)}`.toLowerCase();
  if (/\bhybrid\b/.test(combined)) return "hybrid";
  if (/\b(remote|work from home|wfh|distributed|anywhere)\b/.test(combined)) return "remote";
  if (/\b(on-?site|in-?office|onsite)\b/.test(combined)) return "onsite";
  return "unknown";
}

export function detectEmploymentType(raw: string | null | undefined, title = ""): EmploymentType {
  const combined = `${raw ?? ""} ${title}`.toLowerCase();
  if (/\bintern(ship)?\b/.test(combined)) return "internship";
  if (/\b(contract|contractor|temp|temporary)\b/.test(combined)) return "contract";
  if (/\bfreelance\b/.test(combined)) return "freelance";
  if (/\bpart[- ]?time\b/.test(combined)) return "part_time";
  return "full_time";
}

export function parseExperienceRequirement(description: string): {
  label: string | null;
  minYears: number | null;
} {
  const fresherMatch = /\b(fresher|entry[- ]?level|0\s*[-–to]+\s*[12]\s*years?|new grad|graduate engineer)\b/i.exec(
    description
  );
  if (fresherMatch) {
    return { label: "0–1 years (Entry / Fresher)", minYears: 0 };
  }

  const rangeMatch = /\b(\d{1,2})\s*(?:\+|[-–to]+\s*\d{1,2})?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp)\b/i.exec(
    description
  );
  if (rangeMatch) {
    const minY = parseInt(rangeMatch[1], 10);
    if (Number.isFinite(minY) && minY >= 0 && minY <= 20) {
      return { label: `${minY}+ years`, minYears: minY };
    }
  }

  return { label: null, minYears: null };
}

export function parseSalaryRange(raw: string | null | undefined): {
  min: number | null;
  max: number | null;
  currency: string;
} {
  if (!raw || typeof raw !== "string") {
    return { min: null, max: null, currency: "USD" };
  }
  const currency = /₹|inr|lpa|lakhs?/i.test(raw)
    ? "INR"
    : /€|eur/i.test(raw)
      ? "EUR"
      : /£|gbp/i.test(raw)
        ? "GBP"
        : "USD";

  // Check INR LPA pattern e.g. "4 - 6 LPA"
  const lpaMatches = raw.match(/(\d+(?:\.\d+)?)\s*[-–to]+\s*(\d+(?:\.\d+)?)\s*lpa/i);
  if (lpaMatches) {
    return {
      min: Math.round(parseFloat(lpaMatches[1]) * 100000),
      max: Math.round(parseFloat(lpaMatches[2]) * 100000),
      currency: "INR",
    };
  }

  // Generic numeric range e.g. "$90,000 - $120,000" or "$90k-$120k"
  const nums = Array.from(raw.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k)?/gi))
    .map((m) => {
      const base = parseFloat(m[1].replace(/,/g, ""));
      if (!Number.isFinite(base)) return null;
      return m[2] ? Math.round(base * 1000) : Math.round(base);
    })
    .filter((v): v is number => v !== null && v >= 10000 && v <= 50000000);

  if (nums.length >= 2) {
    return { min: Math.min(nums[0], nums[1]), max: Math.max(nums[0], nums[1]), currency };
  }
  if (nums.length === 1) {
    return { min: nums[0], max: nums[0], currency };
  }
  return { min: null, max: null, currency };
}

export function deduplicateJobs<T extends { normalized_key: string; canonical_url: string }>(
  jobs: T[]
): T[] {
  const seenKeys = new Set<string>();
  const seenUrls = new Set<string>();
  const unique: T[] = [];
  for (const job of jobs) {
    if (seenKeys.has(job.normalized_key) || seenUrls.has(job.canonical_url)) {
      continue;
    }
    seenKeys.add(job.normalized_key);
    seenUrls.add(job.canonical_url);
    unique.push(job);
  }
  return unique;
}
