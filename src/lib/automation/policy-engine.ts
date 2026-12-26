import type {
  ApplicationMode,
  ApplicationPolicyDecision,
  FormAnswerField,
  JobRecord,
  ProfileRecord,
} from "@/types/database";

const AUTHORIZED_AUTO_SUBMIT_METHODS = new Set([
  "authorized_api",
  "greenhouse_api",
  "webhook_partner",
]);

const DISALLOWED_AUTOMATION_DOMAINS = [
  "linkedin.com",
  "indeed.com",
  "myworkdayjobs.com",
  "workday.com",
  "icims.com",
  "taleo.net",
  "brassring.com",
];

function isDisallowedDomain(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return DISALLOWED_AUTOMATION_DOMAINS.some(
      (d) => host === d || host.endsWith(`.${d}`)
    );
  } catch {
    return true;
  }
}

/**
 * Evaluates whether an application can proceed in Automatic (Mode A),
 * Approval Required (Mode B), or Assisted (Mode C).
 *
 * Strictly enforces:
 * - No unauthorized LinkedIn/Indeed automation
 * - No CAPTCHA/anti-bot evasion
 * - No duplicate submissions
 * - No auto-submission without active job verification, quota, and non-sensitive attestations
 */
export function evaluateApplicationPolicy(params: {
  requestedMode: ApplicationMode;
  job: Pick<
    JobRecord,
    | "is_active"
    | "verification_status"
    | "application_method"
    | "application_url"
    | "source"
  >;
  alreadyApplied: boolean;
  dailyUsedCount: number;
  dailyLimit: number;
  planAllowsAutoApply: boolean;
  sensitiveAttestationsCompleted: boolean;
  profileVerified: boolean;
  hasResume: boolean;
}): ApplicationPolicyDecision {
  const checks: ApplicationPolicyDecision["checks"] = [];

  checks.push({
    name: "Job active",
    passed: params.job.is_active && params.job.verification_status !== "expired",
    detail: params.job.is_active
      ? "Listing is marked active in discovery index."
      : "Listing is expired or inactive.",
  });

  checks.push({
    name: "Duplicate check",
    passed: !params.alreadyApplied,
    detail: params.alreadyApplied
      ? "An application for this job already exists."
      : "No existing application found.",
  });

  checks.push({
    name: "Verified profile",
    passed: params.profileVerified,
    detail: params.profileVerified
      ? "User verified their extracted profile facts."
      : "User must confirm extracted profile facts before submission.",
  });

  checks.push({
    name: "Resume attached",
    passed: params.hasResume,
    detail: params.hasResume
      ? "Verified resume version selected."
      : "Select or upload a resume first.",
  });

  const withinQuota = params.dailyUsedCount < params.dailyLimit;
  checks.push({
    name: "Daily quota",
    passed: params.requestedMode !== "automatic" || withinQuota,
    detail: `${params.dailyUsedCount} / ${params.dailyLimit} automated applications used today.`,
  });

  const domainPermitted = !isDisallowedDomain(params.job.application_url);
  const methodPermitted = AUTHORIZED_AUTO_SUBMIT_METHODS.has(
    params.job.application_method
  );
  checks.push({
    name: "Authorized automation channel",
    passed: domainPermitted && methodPermitted,
    detail:
      domainPermitted && methodPermitted
        ? `Authorized connector (${params.job.application_method}) permits submission.`
        : "Target platform does not permit unauthorized automation — falling back to assisted mode.",
  });

  checks.push({
    name: "Sensitive attestations",
    passed: params.sensitiveAttestationsCompleted,
    detail: params.sensitiveAttestationsCompleted
      ? "Required declarations confirmed by user."
      : "Legal eligibility, sponsorship, background-check & accuracy declarations require explicit user input.",
  });

  if (!params.job.is_active || params.job.verification_status === "expired") {
    return {
      allowedMode: "assisted",
      canAutoSubmit: false,
      requiresApproval: false,
      fallbackReason: "This listing appears expired or unavailable. Please verify directly on the official page.",
      checks,
    };
  }

  if (params.alreadyApplied) {
    return {
      allowedMode: "assisted",
      canAutoSubmit: false,
      requiresApproval: false,
      fallbackReason: "Duplicate application blocked: you have already tracked or submitted this role.",
      checks,
    };
  }

  if (!domainPermitted || !methodPermitted) {
    return {
      allowedMode: "assisted",
      canAutoSubmit: false,
      requiresApproval: false,
      fallbackReason:
        "Automated submission is not authorized for this platform. Prepared documents and answers in Assisted mode so you can apply safely on the official page.",
      checks,
    };
  }

  if (params.requestedMode === "assisted") {
    return {
      allowedMode: "assisted",
      canAutoSubmit: false,
      requiresApproval: false,
      fallbackReason: null,
      checks,
    };
  }

  if (
    params.requestedMode === "automatic" &&
    params.planAllowsAutoApply &&
    withinQuota &&
    params.profileVerified &&
    params.hasResume &&
    params.sensitiveAttestationsCompleted
  ) {
    return {
      allowedMode: "automatic",
      canAutoSubmit: true,
      requiresApproval: false,
      fallbackReason: null,
      checks,
    };
  }

  const reasons: string[] = [];
  if (!params.planAllowsAutoApply) reasons.push("current plan does not include auto-apply");
  if (!withinQuota) reasons.push("daily application quota reached");
  if (!params.profileVerified) reasons.push("profile facts not yet verified");
  if (!params.hasResume) reasons.push("no resume attached");
  if (!params.sensitiveAttestationsCompleted)
    reasons.push("sensitive eligibility attestations require explicit confirmation");

  return {
    allowedMode: "approval_required",
    canAutoSubmit: false,
    requiresApproval: true,
    fallbackReason: reasons.length > 0 ? `Held for user approval: ${reasons.join(", ")}.` : null,
    checks,
  };
}

/**
 * Generates draft application form answers STRICTLY from verified user profile data.
 * Sensitive questions (work auth, sponsorship, background check, demographics) are
 * ALWAYS flagged `requiresUserInput: true` and left blank — NEVER invented.
 */
export function buildApplicationFormAnswers(profile: Partial<ProfileRecord>): FormAnswerField[] {
  return [
    {
      key: "full_name",
      label: "Full Name",
      value: profile.full_name ?? "",
      sensitive: false,
      requiresUserInput: !profile.full_name,
      source: profile.full_name ? "verified_profile" : "missing",
    },
    {
      key: "email",
      label: "Email Address",
      value: profile.email ?? "",
      sensitive: false,
      requiresUserInput: !profile.email,
      source: profile.email ? "verified_profile" : "missing",
    },
    {
      key: "phone",
      label: "Phone Number",
      value: profile.phone ?? "",
      sensitive: false,
      requiresUserInput: !profile.phone,
      source: profile.phone ? "verified_profile" : "missing",
    },
    {
      key: "linkedin_url",
      label: "LinkedIn Profile URL",
      value: profile.linkedin_url ?? "",
      sensitive: false,
      requiresUserInput: !profile.linkedin_url,
      source: profile.linkedin_url ? "verified_profile" : "missing",
    },
    {
      key: "github_url",
      label: "GitHub URL",
      value: profile.github_url ?? "",
      sensitive: false,
      requiresUserInput: false,
      source: profile.github_url ? "verified_profile" : "missing",
    },
    {
      key: "portfolio_url",
      label: "Portfolio URL",
      value: profile.portfolio_url ?? "",
      sensitive: false,
      requiresUserInput: false,
      source: profile.portfolio_url ? "verified_profile" : "missing",
    },
    {
      key: "education",
      label: "Highest Qualification & Institution",
      value: [profile.education, profile.college, profile.graduation_year].filter(Boolean).join(" — "),
      sensitive: false,
      requiresUserInput: !profile.education,
      source: profile.education ? "verified_profile" : "missing",
    },
    {
      key: "work_authorization",
      label: "Are you legally authorized to work in the job location?",
      value: "",
      sensitive: true,
      requiresUserInput: true,
      source: "missing",
    },
    {
      key: "sponsorship_required",
      label: "Will you now or in the future require visa sponsorship?",
      value: "",
      sensitive: true,
      requiresUserInput: true,
      source: "missing",
    },
    {
      key: "background_check_consent",
      label: "Do you consent to a standard background check if required?",
      value: "",
      sensitive: true,
      requiresUserInput: true,
      source: "missing",
    },
  ];
}
