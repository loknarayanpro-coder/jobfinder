import { describe, expect, it } from "vitest";
import { computeJobMatch, cosineSimilarity } from "@/lib/matching/engine";
import {
  buildNormalizedJobKey,
  canonicalizeUrl,
  deduplicateJobs,
  extractSkillsFromText,
  parseExperienceRequirement,
  parseSalaryRange,
} from "@/lib/jobs/dedup";
import {
  buildApplicationFormAnswers,
  evaluateApplicationPolicy,
} from "@/lib/automation/policy-engine";
import { sanitizeMetadata } from "@/lib/security/audit";
import {
  encryptSecret,
  decryptSecret,
  hmacSha256Hex,
  timingSafeEqualHex,
} from "@/lib/security/encryption";
import { validateResumeFile } from "@/lib/resume/parser";
import { matchingWeightsSchema, profileUpdateSchema } from "@/lib/validation/schemas";
import { DEFAULT_MATCHING_WEIGHTS } from "@/types/database";

describe("Job deduplication & normalization", () => {
  it("strips tracking query parameters and normalizes canonical URLs", () => {
    const clean = canonicalizeUrl(
      "https://Boards.Greenhouse.io/stripe/jobs/12345/?utm_source=linkedin&gh_src=abc&b=2&a=1#apply"
    );
    expect(clean).toBe("https://boards.greenhouse.io/stripe/jobs/12345?a=1&b=2");
  });

  it("produces identical normalized keys for duplicate company suffixes & casing", () => {
    const k1 = buildNormalizedJobKey("Acme Pvt Ltd", "Java Developer", "Chennai", "https://a.com/1");
    const k2 = buildNormalizedJobKey("ACME Technologies", "Java Developer", "Chennai", "https://b.com/2");
    expect(k1).toBe(k2);
  });

  it("deduplicates by canonical URL and normalized key", () => {
    const out = deduplicateJobs([
      { normalized_key: "k1", canonical_url: "https://example.com/job/1" },
      { normalized_key: "k1", canonical_url: "https://example.com/job/1-copy" },
      { normalized_key: "k2", canonical_url: "https://example.com/job/1" },
      { normalized_key: "k3", canonical_url: "https://example.com/job/2" },
    ]);
    expect(out).toHaveLength(2);
  });

  it("extracts required and preferred skills cleanly", () => {
    const res = extractSkillsFromText(
      "We require Java, Spring Boot, SQL, and REST API. Nice to have: Docker and AWS."
    );
    expect(res.required).toContain("Java");
    expect(res.required).toContain("Spring Boot");
    expect(res.required).toContain("SQL");
    expect(res.preferred).toContain("Docker");
    expect(res.preferred).toContain("AWS");
  });

  it("parses INR LPA and USD salary ranges", () => {
    expect(parseSalaryRange("4 - 6 LPA")).toEqual({
      min: 400000,
      max: 600000,
      currency: "INR",
    });
    expect(parseSalaryRange("$90k - $120k")).toEqual({
      min: 90000,
      max: 120000,
      currency: "USD",
    });
  });

  it("parses fresher and senior experience requirements", () => {
    expect(parseExperienceRequirement("Open to freshers and 0-1 years").minYears).toBe(0);
    expect(parseExperienceRequirement("Requires 5+ years of experience in backend").minYears).toBe(5);
  });
});

describe("AI Job Matching Engine", () => {
  const baseCandidate = {
    profile: {
      education: "B.E. Computer Science",
      experience_level: "fresher" as const,
      years_of_experience: 0,
      headline: "Java Backend Developer",
      summary: "Built Spring Boot APIs",
      projects: [
        {
          name: "Task API",
          description: "Built with Java Spring Boot and PostgreSQL",
          techStack: ["Java", "Spring Boot", "PostgreSQL"],
          highlights: [],
        },
      ],
      internships: [],
      work_experience: [],
    },
    skills: ["Java", "Spring Boot", "SQL", "PostgreSQL", "Git"],
    preferences: {
      target_roles: ["Java Developer", "Backend Engineer"],
      locations: ["Chennai", "Remote"],
      work_modes: ["remote", "hybrid", "onsite"],
      employment_types: ["full_time"],
      min_salary: 400000,
      max_salary: 800000,
      matching_weights: DEFAULT_MATCHING_WEIGHTS,
    },
  };

  it("scores strong fresher Java role highly with matched skills", () => {
    const res = computeJobMatch(baseCandidate, {
      title: "Junior Java Developer",
      company: "Zoho",
      description: "Looking for Java, Spring Boot, SQL developers",
      required_skills: ["Java", "Spring Boot", "SQL"],
      preferred_skills: ["Docker"],
      location: "Chennai",
      work_mode: "onsite",
      salary_min: 450000,
      salary_max: 650000,
      experience_min_years: 0,
      experience_required: "0-1 years",
      employment_type: "full_time",
    });

    expect(res.match_score).toBeGreaterThanOrEqual(80);
    expect(res.matched_skills).toEqual(expect.arrayContaining(["Java", "Spring Boot", "SQL"]));
    expect(res.missing_skills).toContain("Docker");
    expect(res.eligibility_concerns).toHaveLength(0);
  });

  it("flags eligibility concern on seniority mismatch even when skills match", () => {
    const res = computeJobMatch(baseCandidate, {
      title: "Senior Java Architect",
      company: "BigCorp",
      description: "Requires 6+ years of experience with Java and Spring Boot",
      required_skills: ["Java", "Spring Boot"],
      preferred_skills: [],
      location: "Chennai",
      work_mode: "onsite",
      salary_min: null,
      salary_max: null,
      experience_min_years: 6,
      experience_required: "6+ years",
      employment_type: "full_time",
    });
    expect(res.eligibility_concerns.length).toBeGreaterThan(0);
  });

  it("computes cosine similarity bounded in [0,1]", () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
  });
});

describe("Application Automation Policy Engine", () => {
  it("forces LinkedIn URLs into assisted mode", () => {
    const decision = evaluateApplicationPolicy({
      requestedMode: "automatic",
      job: {
        is_active: true,
        verification_status: "verified_feed",
        application_method: "authorized_api",
        application_url: "https://www.linkedin.com/jobs/view/123456",
        source: "linkedin",
      },
      alreadyApplied: false,
      dailyUsedCount: 0,
      dailyLimit: 10,
      planAllowsAutoApply: true,
      sensitiveAttestationsCompleted: true,
      profileVerified: true,
      hasResume: true,
    });
    expect(decision.allowedMode).toBe("assisted");
    expect(decision.canAutoSubmit).toBe(false);
  });

  it("blocks duplicate applications", () => {
    const decision = evaluateApplicationPolicy({
      requestedMode: "automatic",
      job: {
        is_active: true,
        verification_status: "verified_feed",
        application_method: "authorized_api",
        application_url: "https://api.partner.example/apply/1",
        source: "partner",
      },
      alreadyApplied: true,
      dailyUsedCount: 0,
      dailyLimit: 10,
      planAllowsAutoApply: true,
      sensitiveAttestationsCompleted: true,
      profileVerified: true,
      hasResume: true,
    });
    expect(decision.canAutoSubmit).toBe(false);
    expect(decision.fallbackReason).toMatch(/duplicate/i);
  });

  it("holds authorized API jobs for approval if sensitive attestations are missing", () => {
    const decision = evaluateApplicationPolicy({
      requestedMode: "automatic",
      job: {
        is_active: true,
        verification_status: "verified_feed",
        application_method: "authorized_api",
        application_url: "https://api.partner.example/apply/2",
        source: "partner",
      },
      alreadyApplied: false,
      dailyUsedCount: 0,
      dailyLimit: 10,
      planAllowsAutoApply: true,
      sensitiveAttestationsCompleted: false,
      profileVerified: true,
      hasResume: true,
    });
    expect(decision.allowedMode).toBe("approval_required");
    expect(decision.canAutoSubmit).toBe(false);
  });

  it("never auto-fills sensitive legal or sponsorship questions", () => {
    const answers = buildApplicationFormAnswers({
      full_name: "Priya",
      email: "priya@example.com",
    });
    const workAuth = answers.find((a) => a.key === "work_authorization");
    const sponsor = answers.find((a) => a.key === "sponsorship_required");
    expect(workAuth?.sensitive).toBe(true);
    expect(workAuth?.value).toBe("");
    expect(workAuth?.requiresUserInput).toBe(true);
    expect(sponsor?.value).toBe("");
  });
});

describe("Security, Encryption, Validation & File Checks", () => {
  it("encrypts and decrypts secrets with AES-256-GCM", () => {
    process.env.ENCRYPTION_KEY =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const sealed = encryptSecret("partner-oauth-token-123");
    expect(sealed).not.toContain("partner-oauth-token-123");
    expect(decryptSecret(sealed)).toBe("partner-oauth-token-123");
  });

  it("verifies HMAC-SHA256 Razorpay signatures in constant time", () => {
    const sig = hmacSha256Hex("order_1|pay_1", "test_secret");
    expect(timingSafeEqualHex(sig, sig)).toBe(true);
    expect(timingSafeEqualHex(sig, "0".repeat(sig.length))).toBe(false);
  });

  it("redacts sensitive fields from audit log metadata", () => {
    const clean = sanitizeMetadata({
      action: "connect",
      api_key: "sk-secret",
      nested: { password: "pw", ok: true },
    });
    expect(clean.api_key).toBe("[REDACTED]");
    expect((clean.nested as any).password).toBe("[REDACTED]");
    expect((clean.nested as any).ok).toBe(true);
  });

  it("validates resume file type and 5MB size limit", () => {
    expect(validateResumeFile({ name: "cv.pdf", size: 120000, type: "application/pdf" }).valid).toBe(true);
    expect(validateResumeFile({ name: "cv.exe", size: 120000, type: "application/octet-stream" }).valid).toBe(false);
    expect(validateResumeFile({ name: "cv.pdf", size: 9 * 1024 * 1024, type: "application/pdf" }).valid).toBe(false);
  });

  it("validates matching weights sum to 100%", () => {
    expect(matchingWeightsSchema.safeParse(DEFAULT_MATCHING_WEIGHTS).success).toBe(true);
    expect(
      matchingWeightsSchema.safeParse({ ...DEFAULT_MATCHING_WEIGHTS, skills: 80 }).success
    ).toBe(false);
  });

  it("rejects unsafe URL schemes on profile updates", () => {
    expect(
      profileUpdateSchema.safeParse({ linkedin_url: "javascript:alert(1)" }).success
    ).toBe(false);
    expect(
      profileUpdateSchema.safeParse({ linkedin_url: "https://linkedin.com/in/test" }).success
    ).toBe(true);
  });
});
