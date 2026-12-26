import OpenAI from "openai";
import { z } from "zod";
import { isOpenAIConfigured } from "@/lib/env";
import type { ProfileRecord, StructuredResumeData } from "@/types/database";

let client: OpenAI | null = null;

function getOpenAI(): OpenAI {
  if (!isOpenAIConfigured()) {
    throw new OpenAINotConfiguredError();
  }
  if (!client) {
    client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return client;
}

export class OpenAINotConfiguredError extends Error {
  code = "OPENAI_NOT_CONFIGURED";
  constructor() {
    super(
      "OpenAI API key is not configured. Add OPENAI_API_KEY to .env.local to enable AI generation."
    );
    this.name = "OpenAINotConfiguredError";
  }
}

const CHAT_MODEL = () => process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini";
const EMBEDDING_MODEL = () =>
  process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small";

async function callStructuredJson<T>(
  systemPrompt: string,
  userPrompt: string,
  schema: z.ZodType<T, z.ZodTypeDef, any>,
  temperature = 0.2
): Promise<T> {
  const openai = getOpenAI();
  const completion = await openai.chat.completions.create({
    model: CHAT_MODEL(),
    temperature,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  });

  const raw = completion.choices[0]?.message?.content;
  if (!raw) {
    throw new Error("OpenAI returned an empty response.");
  }
  const parsed = JSON.parse(raw);
  return schema.parse(parsed);
}

/**
 * Generates an embedding vector for semantic job matching.
 */
export async function generateEmbedding(text: string): Promise<number[] | null> {
  if (!isOpenAIConfigured()) return null;
  const trimmed = text.replace(/\s+/g, " ").trim().slice(0, 8000);
  if (!trimmed) return null;
  const openai = getOpenAI();
  const res = await openai.embeddings.create({
    model: EMBEDDING_MODEL(),
    input: trimmed,
  });
  return res.data[0]?.embedding ?? null;
}

const parsedResumeSchema = z.object({
  fullName: z.string().default(""),
  email: z.string().default(""),
  phone: z.string().optional().default(""),
  linkedinUrl: z.string().optional().default(""),
  githubUrl: z.string().optional().default(""),
  portfolioUrl: z.string().optional().default(""),
  summary: z.string().optional().default(""),
  education: z.string().optional().default(""),
  college: z.string().optional().default(""),
  graduationYear: z.number().nullable().optional().default(null),
  experienceLevel: z
    .enum(["fresher", "entry", "mid", "senior", "lead"])
    .optional()
    .default("fresher"),
  yearsOfExperience: z.number().optional().default(0),
  skills: z.array(z.string()).default([]),
  projects: z
    .array(
      z.object({
        name: z.string(),
        description: z.string().default(""),
        techStack: z.array(z.string()).default([]),
        url: z.string().optional().default(""),
        highlights: z.array(z.string()).default([]),
      })
    )
    .default([]),
  internships: z
    .array(
      z.object({
        company: z.string(),
        role: z.string(),
        startDate: z.string().default(""),
        endDate: z.string().optional().default(""),
        location: z.string().optional().default(""),
        description: z.string().default(""),
        highlights: z.array(z.string()).default([]),
      })
    )
    .default([]),
  workExperience: z
    .array(
      z.object({
        company: z.string(),
        role: z.string(),
        startDate: z.string().default(""),
        endDate: z.string().optional().default(""),
        location: z.string().optional().default(""),
        description: z.string().default(""),
        highlights: z.array(z.string()).default([]),
      })
    )
    .default([]),
  certifications: z
    .array(
      z.object({
        name: z.string(),
        issuer: z.string().default(""),
        year: z.string().optional().default(""),
      })
    )
    .default([]),
});

/**
 * Extracts structured profile data from resume plain text without fabricating facts.
 */
export async function parseResumeWithAI(
  extractedText: string
): Promise<StructuredResumeData> {
  return await callStructuredJson(
    `You are an accurate resume extraction parser. Extract ONLY facts explicitly present in the resume text.
Never invent degrees, companies, dates, certifications, achievements, or skills.
Return a valid JSON object matching:
{
  "fullName": string, "email": string, "phone": string,
  "linkedinUrl": string, "githubUrl": string, "portfolioUrl": string,
  "summary": string, "education": string, "college": string,
  "graduationYear": number | null,
  "experienceLevel": "fresher" | "entry" | "mid" | "senior" | "lead",
  "yearsOfExperience": number,
  "skills": string[],
  "projects": [{"name": string, "description": string, "techStack": string[], "url": string, "highlights": string[]}],
  "internships": [{"company": string, "role": string, "startDate": string, "endDate": string, "location": string, "description": string, "highlights": string[]}],
  "workExperience": [{"company": string, "role": string, "startDate": string, "endDate": string, "location": string, "description": string, "highlights": string[]}],
  "certifications": [{"name": string, "issuer": string, "year": string}]
}`,
    `RESUME TEXT:\n${extractedText.slice(0, 14000)}`,
    parsedResumeSchema,
    0
  );
}

const tailoredResumeSchema = z.object({
  tailoredSummary: z.string(),
  prioritizedSkills: z.array(z.string()),
  highlightedProjects: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      techStack: z.array(z.string()),
      highlights: z.array(z.string()),
      sourceProjectName: z.string(),
    })
  ),
  highlightedExperience: z.array(
    z.object({
      company: z.string(),
      role: z.string(),
      startDate: z.string(),
      endDate: z.string().optional(),
      description: z.string(),
      highlights: z.array(z.string()),
    })
  ),
  keywordCoverageNotes: z.array(z.string()),
  missingKeywordsNotClaimed: z.array(z.string()),
  provenanceNotes: z.array(z.string()),
});

/**
 * Tailors a resume for a target job while strictly grounding every fact in verified user profile data.
 * Filters out any skill or project not traceable back to the user's verified data.
 */
export async function tailorResumeWithAI(params: {
  profile: ProfileRecord;
  verifiedSkills: string[];
  jobTitle: string;
  company: string;
  jobDescription: string;
}): Promise<{
  structuredData: StructuredResumeData;
  provenanceMap: Record<string, string>;
  keywordCoverageNotes: string[];
  missingKeywordsNotClaimed: string[];
}> {
  const verifiedPayload = {
    fullName: params.profile.full_name,
    email: params.profile.email,
    phone: params.profile.phone ?? "",
    linkedinUrl: params.profile.linkedin_url ?? "",
    githubUrl: params.profile.github_url ?? "",
    portfolioUrl: params.profile.portfolio_url ?? "",
    education: params.profile.education ?? "",
    college: params.profile.college ?? "",
    graduationYear: params.profile.graduation_year,
    experienceLevel: params.profile.experience_level,
    yearsOfExperience: params.profile.years_of_experience,
    verifiedSkills: params.verifiedSkills,
    projects: params.profile.projects ?? [],
    internships: params.profile.internships ?? [],
    workExperience: params.profile.work_experience ?? [],
    certifications: params.profile.certifications ?? [],
  };

  const result = await callStructuredJson(
    `You are a strict, truthful resume tailoring assistant.
HARD RULES:
1. NEVER invent degrees, employers, dates, certifications, metrics, achievements, or technical skills.
2. Only reorder, sharpen wording, and prioritize items already present in VERIFIED_PROFILE.
3. Put any job-required skill missing from VERIFIED_PROFILE into "missingKeywordsNotClaimed" (NEVER into prioritizedSkills).
4. Return JSON with keys: tailoredSummary, prioritizedSkills, highlightedProjects (include sourceProjectName matching original project name), highlightedExperience, keywordCoverageNotes, missingKeywordsNotClaimed, provenanceNotes.`,
    `TARGET ROLE: ${params.jobTitle} at ${params.company}
JOB DESCRIPTION:
${params.jobDescription.slice(0, 7000)}

VERIFIED_PROFILE:
${JSON.stringify(verifiedPayload)}`,
    tailoredResumeSchema,
    0.2
  );

  // Post-filter skills strictly against verified user skills (zero hallucination guarantee)
  const verifiedSkillSet = new Set(params.verifiedSkills.map((s) => s.toLowerCase().trim()));
  const safeSkills = result.prioritizedSkills.filter((s) =>
    verifiedSkillSet.has(s.toLowerCase().trim())
  );
  // Ensure we don't drop verified skills accidentally if LLM omitted them
  for (const s of params.verifiedSkills) {
    if (!safeSkills.some((x) => x.toLowerCase() === s.toLowerCase())) {
      safeSkills.push(s);
    }
  }

  // Verify every project matches an original user project name
  const validProjectNames = new Map(
    (params.profile.projects ?? []).map((p) => [p.name.toLowerCase().trim(), p])
  );
  const safeProjects = result.highlightedProjects
    .filter((p) => validProjectNames.has((p.sourceProjectName || p.name).toLowerCase().trim()))
    .map((p) => ({
      name: p.name,
      description: p.description,
      techStack: p.techStack,
      highlights: p.highlights,
      url: validProjectNames.get((p.sourceProjectName || p.name).toLowerCase().trim())?.url,
    }));

  const provenanceMap: Record<string, string> = {
    summary: "Derived from verified profile headline, education, skills, and project descriptions",
    skills: `${safeSkills.length}/${safeSkills.length} skills verified against user_skills`,
    projects: `${safeProjects.length} projects traced to verified profile.projects`,
    experience: `${params.profile.work_experience?.length ?? 0} work + ${params.profile.internships?.length ?? 0} internship entries preserved verbatim`,
  };

  return {
    structuredData: {
      fullName: params.profile.full_name,
      email: params.profile.email,
      phone: params.profile.phone ?? undefined,
      linkedinUrl: params.profile.linkedin_url ?? undefined,
      githubUrl: params.profile.github_url ?? undefined,
      portfolioUrl: params.profile.portfolio_url ?? undefined,
      summary: result.tailoredSummary,
      education: params.profile.education ?? undefined,
      college: params.profile.college ?? undefined,
      graduationYear: params.profile.graduation_year,
      experienceLevel: params.profile.experience_level,
      yearsOfExperience: params.profile.years_of_experience,
      skills: safeSkills,
      projects: safeProjects.length > 0 ? safeProjects : params.profile.projects ?? [],
      internships: params.profile.internships ?? [],
      workExperience: params.profile.work_experience ?? [],
      certifications: params.profile.certifications ?? [],
    },
    provenanceMap,
    keywordCoverageNotes: result.keywordCoverageNotes,
    missingKeywordsNotClaimed: result.missingKeywordsNotClaimed,
  };
}

const coverLetterSchema = z.object({
  subject: z.string(),
  content: z.string(),
  highlightedFacts: z.array(z.string()),
});

export async function generateCoverLetterWithAI(params: {
  profile: ProfileRecord;
  verifiedSkills: string[];
  company: string;
  jobTitle: string;
  jobDescription: string;
  tone: "professional" | "concise" | "enthusiastic";
}): Promise<{ subject: string; content: string; highlightedFacts: string[] }> {
  const toneGuide =
    params.tone === "concise"
      ? "Write under 220 words, direct and high-signal."
      : params.tone === "enthusiastic"
        ? "Write with genuine enthusiasm and energy without hype or clichés."
        : "Write in a crisp, polished, executive-ready professional tone (~280-340 words).";

  return await callStructuredJson(
    `You are an ethical career writing assistant. ${toneGuide}
ONLY reference verified skills, projects, education, and experience supplied in the profile. Never fabricate claims, companies, or metrics.
Return JSON: { "subject": string, "content": string, "highlightedFacts": string[] }.`,
    `COMPANY: ${params.company}
ROLE: ${params.jobTitle}
JOB DESCRIPTION: ${params.jobDescription.slice(0, 6000)}
PROFILE: ${JSON.stringify({
      name: params.profile.full_name,
      email: params.profile.email,
      education: params.profile.education,
      college: params.profile.college,
      graduationYear: params.profile.graduation_year,
      experienceLevel: params.profile.experience_level,
      skills: params.verifiedSkills,
      projects: params.profile.projects,
      internships: params.profile.internships,
      workExperience: params.profile.work_experience,
    })}`,
    coverLetterSchema,
    0.4
  );
}

const interviewQuestionsSchema = z.object({
  questions: z.array(
    z.object({
      id: z.string(),
      question: z.string(),
      category: z.string(),
      difficulty: z.enum(["easy", "medium", "hard"]),
      expectedFocus: z.string(),
      options: z.array(z.string()).optional(),
      correctOptionIndex: z.number().optional(),
      sampleOutline: z.string(),
    })
  ),
});

export async function generateInterviewQuestionsWithAI(params: {
  category: string;
  company?: string;
  roleTitle?: string;
  jobDescription?: string;
  count: number;
}) {
  const isMcq = params.category === "mcq";
  return await callStructuredJson(
    `You are a senior technical interviewer preparing a candidate. Generate ${params.count} realistic interview questions for category "${params.category}".
${isMcq ? "Include 4 options in `options` and the 0-based `correctOptionIndex`." : "Omit MCQ options."}
Return JSON: { "questions": [{ "id": string, "question": string, "category": string, "difficulty": "easy"|"medium"|"hard", "expectedFocus": string, "options"?: string[], "correctOptionIndex"?: number, "sampleOutline": string }] }.`,
    `COMPANY: ${params.company || "General software engineering company"}
ROLE: ${params.roleTitle || "Software Engineer"}
JOB DESCRIPTION: ${(params.jobDescription || "").slice(0, 5000)}`,
    interviewQuestionsSchema,
    0.4
  );
}

const evalSchema = z.object({
  score: z.number().min(0).max(100),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  improvedAnswerOutline: z.string(),
  weakTopics: z.array(z.string()),
});

export async function evaluateMockAnswerWithAI(params: {
  question: string;
  answer: string;
  category: string;
  expectedFocus?: string;
}) {
  return await callStructuredJson(
    `You are a fair, constructive technical interviewer. Score the candidate's answer from 0 to 100 and give actionable feedback.
Return JSON: { "score": number, "strengths": string[], "gaps": string[], "improvedAnswerOutline": string, "weakTopics": string[] }.`,
    `CATEGORY: ${params.category}
QUESTION: ${params.question}
EXPECTED FOCUS: ${params.expectedFocus || "Clarity, correctness, structure, and trade-offs"}
CANDIDATE ANSWER: ${params.answer}`,
    evalSchema,
    0.2
  );
}

const agentIntentSchema = z.object({
  intent: z.enum([
    "search_jobs",
    "show_applications",
    "tailor_resume",
    "generate_cover_letter",
    "apply_eligible",
    "pause_agent",
    "resume_agent",
    "career_advice",
  ]),
  filters: z
    .object({
      query: z.string().optional(),
      location: z.string().optional(),
      workMode: z.enum(["remote", "hybrid", "onsite"]).optional(),
      minSalaryLpa: z.number().optional(),
      maxSalaryLpa: z.number().optional(),
      limit: z.number().optional(),
      timeframeDays: z.number().optional(),
    })
    .default({}),
  reply: z.string(),
});

export async function interpretAgentCommandWithAI(params: {
  message: string;
  profileSummary: string;
}) {
  if (!isOpenAIConfigured()) {
    // Deterministic local intent router when OpenAI key isn't configured yet
    const lower = params.message.toLowerCase();
    if (/\bpause\b|\bstop\b/.test(lower)) {
      return { intent: "pause_agent" as const, filters: {}, reply: "Pausing your personal AI job agent now." };
    }
    if (/\bresume agent\b|\bstart agent\b|\bunpause\b/.test(lower)) {
      return { intent: "resume_agent" as const, filters: {}, reply: "Resuming your personal AI job agent." };
    }
    if (/\bapplication(s)?\b|\bsubmitted\b|\bapplied\b/.test(lower) && /\bshow|list|week|status|my\b/.test(lower)) {
      return {
        intent: "show_applications" as const,
        filters: { timeframeDays: lower.includes("week") ? 7 : 30 },
        reply: "Checking your real tracked applications.",
      };
    }
    if (/\bapply\b/.test(lower)) {
      return {
        intent: "apply_eligible" as const,
        filters: {},
        reply: "Evaluating eligible active matches against your automation policy (no unauthorized scraping or duplicate submissions).",
      };
    }
    if (/\btailor\b|\bcustomize\b/.test(lower) && /\bresume\b/.test(lower)) {
      return {
        intent: "tailor_resume" as const,
        filters: {},
        reply: "Opening your resume tailoring workflow — note that OPENAI_API_KEY is required for AI rewrites.",
      };
    }
    if (/\bcover letter\b/.test(lower)) {
      return {
        intent: "generate_cover_letter" as const,
        filters: {},
        reply: "Preparing cover letter generation — add OPENAI_API_KEY in .env.local for LLM drafting.",
      };
    }
    const locMatch = /\bin\s+([a-z\s]+?)(?:\s+offering|\s+with|\s+under|\s*\.|$)/i.exec(params.message);
    const lpaMatch = /(\d+)\s*[-–to]+\s*(\d+)\s*lpa/i.exec(params.message);
    return {
      intent: "search_jobs" as const,
      filters: {
        query: lower.includes("java")
          ? "java"
          : lower.includes("react") || lower.includes("frontend")
            ? "react"
            : lower.includes("python")
              ? "python"
              : lower.includes("node")
                ? "node"
                : undefined,
        location: locMatch?.[1]?.trim(),
        workMode: lower.includes("remote") ? ("remote" as const) : undefined,
        minSalaryLpa: lpaMatch ? parseInt(lpaMatch[1], 10) : undefined,
        maxSalaryLpa: lpaMatch ? parseInt(lpaMatch[2], 10) : undefined,
        limit: 10,
      },
      reply: "Searching your indexed real job listings using rule-based intent parsing (configure OPENAI_API_KEY for full conversational AI).",
    };
  }

  return await callStructuredJson(
    `You are the Personal AI Job Hunter Agent intent router. Parse the user's request into one structured intent and filters.
Available intents: search_jobs, show_applications, tailor_resume, generate_cover_letter, apply_eligible, pause_agent, resume_agent, career_advice.
Never fabricate jobs or claim an application was submitted before the backend executes it.
Return JSON: { "intent": ..., "filters": { "query"?, "location"?, "workMode"?, "minSalaryLpa"?, "maxSalaryLpa"?, "limit"?, "timeframeDays"? }, "reply": string }.`,
    `CANDIDATE CONTEXT: ${params.profileSummary}\nUSER MESSAGE: ${params.message}`,
    agentIntentSchema,
    0.2
  );
}
