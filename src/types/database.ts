export type ExperienceLevel = "fresher" | "entry" | "mid" | "senior" | "lead";
export type WorkMode = "remote" | "hybrid" | "onsite" | "unknown";
export type EmploymentType =
  | "full_time"
  | "part_time"
  | "internship"
  | "contract"
  | "freelance";

export type ApplicationStatus =
  | "discovered"
  | "shortlisted"
  | "preparing"
  | "awaiting_approval"
  | "applied"
  | "assessment_pending"
  | "interview_scheduled"
  | "rejected"
  | "offer_received"
  | "withdrawn";

export type ApplicationMode = "automatic" | "approval_required" | "assisted";
export type ApplicationMethod =
  | "authorized_api"
  | "greenhouse_api"
  | "webhook_partner"
  | "external_assisted"
  | "approval_required";

export type PlanCode = "free" | "pro" | "premium";

export interface ProjectItem {
  name: string;
  description: string;
  techStack: string[];
  url?: string;
  highlights: string[];
}

export interface ExperienceItem {
  company: string;
  role: string;
  startDate: string;
  endDate?: string;
  location?: string;
  description: string;
  highlights: string[];
  isCurrent?: boolean;
}

export interface CertificationItem {
  name: string;
  issuer: string;
  year?: string;
}

export interface MatchingWeights {
  skills: number;
  experience: number;
  role: number;
  education: number;
  projects: number;
  location: number;
  salary: number;
  employmentType: number;
}

export const DEFAULT_MATCHING_WEIGHTS: MatchingWeights = {
  skills: 30,
  experience: 20,
  role: 15,
  education: 10,
  projects: 10,
  location: 5,
  salary: 5,
  employmentType: 5,
};

export interface MatchBreakdown {
  skills: number;
  experience: number;
  role: number;
  education: number;
  projects: number;
  location: number;
  salary: number;
  employmentType: number;
  semanticSimilarity?: number | null;
}

export interface StructuredResumeData {
  fullName: string;
  email: string;
  phone?: string;
  linkedinUrl?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  summary?: string;
  education?: string;
  college?: string;
  graduationYear?: number | null;
  experienceLevel?: ExperienceLevel;
  yearsOfExperience?: number;
  skills: string[];
  projects: ProjectItem[];
  internships: ExperienceItem[];
  workExperience: ExperienceItem[];
  certifications: CertificationItem[];
}

export interface ProfileRecord {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  linkedin_url: string | null;
  github_url: string | null;
  portfolio_url: string | null;
  education: string | null;
  college: string | null;
  graduation_year: number | null;
  experience_level: ExperienceLevel;
  years_of_experience: number;
  headline: string | null;
  summary: string | null;
  projects: ProjectItem[];
  internships: ExperienceItem[];
  work_experience: ExperienceItem[];
  certifications: CertificationItem[];
  verified_facts_confirmed: boolean;
  onboarding_completed: boolean;
  onboarding_step: number;
  is_suspended: boolean;
  created_at: string;
  updated_at: string;
}

export interface JobPreferencesRecord {
  id: string;
  user_id: string;
  target_roles: string[];
  locations: string[];
  work_modes: string[];
  employment_types: string[];
  min_salary: number | null;
  max_salary: number | null;
  salary_currency: string;
  minimum_match_score: number;
  target_companies: string[];
  excluded_companies: string[];
  excluded_categories: string[];
  matching_weights: MatchingWeights;
  daily_application_limit: number;
  auto_apply_enabled: boolean;
  notification_preferences: {
    email_new_matches: boolean;
    email_application_updates: boolean;
    email_interview_reminders: boolean;
    email_agent_failures: boolean;
    email_weekly_report: boolean;
    in_app_enabled: boolean;
  };
}

export interface NormalizedJob {
  external_id: string;
  source: string;
  source_id?: string | null;
  company: string;
  title: string;
  description: string;
  required_skills: string[];
  preferred_skills: string[];
  location: string;
  work_mode: WorkMode;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string;
  experience_required: string | null;
  experience_min_years: number | null;
  employment_type: EmploymentType;
  canonical_url: string;
  normalized_key: string;
  application_url: string;
  application_method: ApplicationMethod;
  verification_status: "verified_feed" | "pending_check" | "expired" | "unavailable";
  posted_at: string | null;
  deadline_at: string | null;
  expires_at: string | null;
  raw_metadata?: Record<string, unknown>;
}

export interface JobRecord extends NormalizedJob {
  id: string;
  is_active: boolean;
  last_seen_at: string;
  created_at: string;
  updated_at: string;
}

export interface JobMatchResult {
  match_score: number;
  breakdown: MatchBreakdown;
  matched_skills: string[];
  missing_skills: string[];
  eligibility_concerns: string[];
  reasons: string[];
  suggested_improvements: string[];
  explanation: string;
  semantic_similarity: number | null;
}

export interface FormAnswerField {
  key: string;
  label: string;
  value: string;
  sensitive: boolean;
  requiresUserInput: boolean;
  source: "verified_profile" | "user_input" | "missing";
}

export interface SensitiveAttestation {
  key: "work_authorization" | "sponsorship" | "background_check" | "accuracy_declaration";
  label: string;
  confirmed: boolean;
  value: string;
}

export interface ApplicationPolicyDecision {
  allowedMode: ApplicationMode;
  canAutoSubmit: boolean;
  requiresApproval: boolean;
  fallbackReason: string | null;
  checks: Array<{
    name: string;
    passed: boolean;
    detail: string;
  }>;
}

export interface PlanLimits {
  plan_code: PlanCode;
  display_name: string;
  price_inr_monthly: number;
  max_job_searches_daily: number;
  max_ai_requests_daily: number;
  max_applications_daily: number;
  max_resumes: number;
  auto_apply_allowed: boolean;
  interview_prep_allowed: boolean;
  analytics_level: "basic" | "standard" | "advanced";
  features: string[];
}

export const APPLICATION_STATUS_ORDER: ApplicationStatus[] = [
  "discovered",
  "shortlisted",
  "preparing",
  "awaiting_approval",
  "applied",
  "assessment_pending",
  "interview_scheduled",
  "rejected",
  "offer_received",
  "withdrawn",
];

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  discovered: "Discovered",
  shortlisted: "Shortlisted",
  preparing: "Preparing",
  awaiting_approval: "Awaiting approval",
  applied: "Applied",
  assessment_pending: "Assessment pending",
  interview_scheduled: "Interview scheduled",
  rejected: "Rejected",
  offer_received: "Offer received",
  withdrawn: "Withdrawn",
};
