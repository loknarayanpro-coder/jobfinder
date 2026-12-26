import { z } from "zod";

const optionalUrl = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine(
    (v) => v === null || /^https?:\/\/.+/i.test(v),
    "Must be a valid http(s) URL"
  );

export const projectItemSchema = z.object({
  name: z.string().min(1).max(150),
  description: z.string().max(1500).default(""),
  techStack: z.array(z.string().max(60)).max(25).default([]),
  url: z.string().url().optional().or(z.literal("")),
  highlights: z.array(z.string().max(400)).max(10).default([]),
});

export const experienceItemSchema = z.object({
  company: z.string().min(1).max(150),
  role: z.string().min(1).max(150),
  startDate: z.string().max(40).default(""),
  endDate: z.string().max(40).optional(),
  location: z.string().max(120).optional(),
  description: z.string().max(2000).default(""),
  highlights: z.array(z.string().max(400)).max(12).default([]),
  isCurrent: z.boolean().optional(),
});

export const certificationItemSchema = z.object({
  name: z.string().min(1).max(200),
  issuer: z.string().max(150).default(""),
  year: z.string().max(10).optional(),
});

export const profileUpdateSchema = z.object({
  full_name: z.string().min(1).max(120).optional(),
  phone: z.string().max(30).optional().nullable(),
  linkedin_url: optionalUrl,
  github_url: optionalUrl,
  portfolio_url: optionalUrl,
  education: z.string().max(200).optional().nullable(),
  college: z.string().max(200).optional().nullable(),
  graduation_year: z.number().int().min(1960).max(2035).optional().nullable(),
  experience_level: z.enum(["fresher", "entry", "mid", "senior", "lead"]).optional(),
  years_of_experience: z.number().min(0).max(60).optional(),
  headline: z.string().max(200).optional().nullable(),
  summary: z.string().max(2000).optional().nullable(),
  projects: z.array(projectItemSchema).max(30).optional(),
  internships: z.array(experienceItemSchema).max(20).optional(),
  work_experience: z.array(experienceItemSchema).max(30).optional(),
  certifications: z.array(certificationItemSchema).max(30).optional(),
  verified_facts_confirmed: z.boolean().optional(),
  onboarding_completed: z.boolean().optional(),
  onboarding_step: z.number().int().min(1).max(5).optional(),
  skills: z.array(z.string().min(1).max(80)).max(80).optional(),
});

export const matchingWeightsSchema = z
  .object({
    skills: z.number().min(0).max(100),
    experience: z.number().min(0).max(100),
    role: z.number().min(0).max(100),
    education: z.number().min(0).max(100),
    projects: z.number().min(0).max(100),
    location: z.number().min(0).max(100),
    salary: z.number().min(0).max(100),
    employmentType: z.number().min(0).max(100),
  })
  .refine(
    (w) => {
      const sum =
        w.skills +
        w.experience +
        w.role +
        w.education +
        w.projects +
        w.location +
        w.salary +
        w.employmentType;
      return sum > 0 && Math.abs(sum - 100) <= 1;
    },
    { message: "Matching weights must total 100%" }
  );

export const jobPreferencesSchema = z.object({
  target_roles: z.array(z.string().max(100)).max(20).optional(),
  locations: z.array(z.string().max(100)).max(20).optional(),
  work_modes: z.array(z.enum(["remote", "hybrid", "onsite"])).max(3).optional(),
  employment_types: z
    .array(z.enum(["full_time", "part_time", "internship", "contract", "freelance"]))
    .max(5)
    .optional(),
  min_salary: z.number().int().min(0).max(100_000_000).nullable().optional(),
  max_salary: z.number().int().min(0).max(100_000_000).nullable().optional(),
  salary_currency: z.enum(["INR", "USD", "EUR", "GBP"]).optional(),
  minimum_match_score: z.number().int().min(0).max(100).optional(),
  target_companies: z.array(z.string().max(120)).max(50).optional(),
  excluded_companies: z.array(z.string().max(120)).max(50).optional(),
  excluded_categories: z.array(z.string().max(120)).max(50).optional(),
  matching_weights: matchingWeightsSchema.optional(),
  daily_application_limit: z.number().int().min(0).max(50).optional(),
  auto_apply_enabled: z.boolean().optional(),
  notification_preferences: z
    .object({
      email_new_matches: z.boolean(),
      email_application_updates: z.boolean(),
      email_interview_reminders: z.boolean(),
      email_agent_failures: z.boolean(),
      email_weekly_report: z.boolean(),
      in_app_enabled: z.boolean(),
    })
    .optional(),
});

export const agentSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  search_frequency: z.enum(["hourly", "every_6h", "daily", "weekly"]).optional(),
  max_applications_daily: z.number().int().min(0).max(50).optional(),
  auto_apply_mode: z.enum(["automatic", "approval_required", "assisted"]).optional(),
  minimum_match_score: z.number().int().min(0).max(100).optional(),
  paused: z.boolean().optional(),
  career_goals: z.string().max(1500).optional(),
});

export const agentChatSchema = z.object({
  message: z.string().min(1).max(2000),
});

export const coverLetterGenerateSchema = z.object({
  jobId: z.string().uuid().optional().nullable(),
  resumeId: z.string().uuid().optional().nullable(),
  company: z.string().min(1).max(150),
  jobTitle: z.string().min(1).max(150),
  jobDescription: z.string().min(10).max(12000),
  tone: z.enum(["professional", "concise", "enthusiastic"]).default("professional"),
});

export const resumeTailorSchema = z.object({
  resumeId: z.string().uuid().optional().nullable(),
  jobId: z.string().uuid(),
  title: z.string().max(150).optional(),
});

export const applicationCreateSchema = z.object({
  jobId: z.string().uuid(),
  resumeId: z.string().uuid().optional().nullable(),
  coverLetterId: z.string().uuid().optional().nullable(),
  requestedMode: z.enum(["automatic", "approval_required", "assisted"]).optional(),
  notes: z.string().max(2000).optional(),
  formAnswers: z
    .array(
      z.object({
        key: z.string().max(100),
        label: z.string().max(200),
        value: z.string().max(4000),
        sensitive: z.boolean().optional(),
      })
    )
    .optional(),
  attestations: z
    .object({
      work_authorization: z.boolean().optional(),
      sponsorship: z.boolean().optional(),
      background_check: z.boolean().optional(),
      accuracy_declaration: z.boolean().optional(),
    })
    .optional(),
});

export const applicationUpdateSchema = z.object({
  status: z
    .enum([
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
    ])
    .optional(),
  notes: z.string().max(4000).optional(),
  resume_id: z.string().uuid().nullable().optional(),
  cover_letter_id: z.string().uuid().nullable().optional(),
  submission_reference: z.string().max(200).nullable().optional(),
  approveSubmission: z.boolean().optional(),
  sensitive_attestations_completed: z.boolean().optional(),
});

export const interviewPrepRequestSchema = z.object({
  jobId: z.string().uuid().optional().nullable(),
  category: z.enum(["job_specific", "java", "dsa", "frontend", "mcq", "hr", "company"]),
  company: z.string().max(150).optional(),
  roleTitle: z.string().max(150).optional(),
  jobDescription: z.string().max(10000).optional(),
  count: z.number().int().min(3).max(15).default(6),
});

export const interviewEvalSchema = z.object({
  question: z.string().min(5).max(2000),
  answer: z.string().min(1).max(6000),
  category: z.string().max(60),
  expectedFocus: z.string().max(500).optional(),
});

export const integrationUpdateSchema = z.object({
  provider: z.enum(["linkedin", "indeed", "greenhouse", "lever", "google", "custom_webhook"]),
  profile_url: optionalUrl,
  account_label: z.string().max(120).optional().nullable(),
  api_key: z.string().max(500).optional(),
  webhook_url: optionalUrl,
  disconnect: z.boolean().optional(),
});

export const jobSourceCreateSchema = z.object({
  name: z.string().min(2).max(150),
  provider_type: z.enum([
    "greenhouse",
    "lever",
    "remotive",
    "arbeitnow",
    "adzuna",
    "linkedin_official",
    "indeed_official",
    "custom_feed",
  ]),
  board_identifier: z.string().max(150),
  api_base_url: optionalUrl,
  is_enabled: z.boolean().default(true),
  sync_interval_minutes: z.number().int().min(15).max(10080).default(360),
  rate_limit_per_min: z.number().int().min(1).max(120).default(30),
});

export const razorpayOrderSchema = z.object({
  planCode: z.enum(["pro", "premium"]),
});

export const razorpayVerifySchema = z.object({
  planCode: z.enum(["pro", "premium"]),
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});
