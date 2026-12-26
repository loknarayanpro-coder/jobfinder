"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/controls";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { ExperienceItem, ProjectItem } from "@/types/database";

const STEPS = [
  "Resume Upload",
  "Personal & Education",
  "Skills & Projects",
  "Experience",
  "Preferences & Verify",
];

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 19 requested onboarding fields
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [education, setEducation] = useState("");
  const [college, setCollege] = useState("");
  const [graduationYear, setGraduationYear] = useState("");
  const [experienceLevel, setExperienceLevel] = useState("fresher");
  const [yearsOfExperience, setYearsOfExperience] = useState("0");
  const [skillsText, setSkillsText] = useState("");
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [internships, setInternships] = useState<ExperienceItem[]>([]);
  const [workExperience, setWorkExperience] = useState<ExperienceItem[]>([]);
  const [targetRolesText, setTargetRolesText] = useState("");
  const [locationsText, setLocationsText] = useState("");
  const [workModes, setWorkModes] = useState<string[]>(["remote", "hybrid", "onsite"]);
  const [employmentTypes, setEmploymentTypes] = useState<string[]>(["full_time", "internship"]);
  const [minSalary, setMinSalary] = useState("");
  const [verifiedConfirmed, setVerifiedConfirmed] = useState(false);

  useEffect(() => {
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.profile) {
          const p = d.profile;
          setFullName(p.full_name || "");
          setEmail(p.email || "");
          setPhone(p.phone || "");
          setLinkedinUrl(p.linkedin_url || "");
          setGithubUrl(p.github_url || "");
          setPortfolioUrl(p.portfolio_url || "");
          setEducation(p.education || "");
          setCollege(p.college || "");
          setGraduationYear(p.graduation_year ? String(p.graduation_year) : "");
          setExperienceLevel(p.experience_level || "fresher");
          setYearsOfExperience(String(p.years_of_experience ?? 0));
          setProjects(Array.isArray(p.projects) ? p.projects : []);
          setInternships(Array.isArray(p.internships) ? p.internships : []);
          setWorkExperience(Array.isArray(p.work_experience) ? p.work_experience : []);
          setVerifiedConfirmed(Boolean(p.verified_facts_confirmed));
        }
        if (Array.isArray(d?.skills)) setSkillsText(d.skills.join(", "));
        if (d?.preferences) {
          setTargetRolesText((d.preferences.target_roles ?? []).join(", "));
          setLocationsText((d.preferences.locations ?? []).join(", "));
          setWorkModes(d.preferences.work_modes ?? ["remote", "hybrid", "onsite"]);
          setEmploymentTypes(d.preferences.employment_types ?? ["full_time", "internship"]);
          setMinSalary(d.preferences.min_salary ? String(d.preferences.min_salary) : "");
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", file.name.replace(/\.[^.]+$/, ""));
      const res = await fetch("/api/resumes", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to upload resume.");
        return;
      }
      const s = data.resume?.structured_data ?? {};
      if (s.fullName) setFullName(s.fullName);
      if (s.phone) setPhone(s.phone);
      if (s.linkedinUrl) setLinkedinUrl(s.linkedinUrl);
      if (s.githubUrl) setGithubUrl(s.githubUrl);
      if (s.portfolioUrl) setPortfolioUrl(s.portfolioUrl);
      if (s.education) setEducation(s.education);
      if (s.college) setCollege(s.college);
      if (s.graduationYear) setGraduationYear(String(s.graduationYear));
      if (s.experienceLevel) setExperienceLevel(s.experienceLevel);
      if (typeof s.yearsOfExperience === "number") setYearsOfExperience(String(s.yearsOfExperience));
      if (Array.isArray(s.skills) && s.skills.length) setSkillsText(s.skills.join(", "));
      if (Array.isArray(s.projects) && s.projects.length) setProjects(s.projects);
      if (Array.isArray(s.internships) && s.internships.length) setInternships(s.internships);
      if (Array.isArray(s.workExperience) && s.workExperience.length) setWorkExperience(s.workExperience);

      setNotice(
        data.aiWarning
          ? `Resume uploaded. ${data.aiWarning}`
          : "Resume uploaded and extracted with AI! Please carefully review and verify every field in the next steps."
      );
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload error.");
    } finally {
      setUploading(false);
    }
  };

  const toggleChip = (list: string[], value: string, setter: (next: string[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const handleComplete = async () => {
    if (!verifiedConfirmed) {
      setError("Please confirm that your profile facts are accurate before activating your agent.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const skills = skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const targetRoles = targetRolesText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const locations = locationsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const [profRes, prefRes] = await Promise.all([
        fetch("/api/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            full_name: fullName.trim() || "Candidate",
            phone: phone.trim() || null,
            linkedin_url: linkedinUrl.trim() || null,
            github_url: githubUrl.trim() || null,
            portfolio_url: portfolioUrl.trim() || null,
            education: education.trim() || null,
            college: college.trim() || null,
            graduation_year: graduationYear ? parseInt(graduationYear, 10) : null,
            experience_level: experienceLevel,
            years_of_experience: Number(yearsOfExperience) || 0,
            projects,
            internships,
            work_experience: workExperience,
            skills,
            verified_facts_confirmed: true,
            onboarding_completed: true,
            onboarding_step: 5,
          }),
        }),
        fetch("/api/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            target_roles: targetRoles,
            locations,
            work_modes: workModes.length ? workModes : ["remote"],
            employment_types: employmentTypes.length ? employmentTypes : ["full_time"],
            min_salary: minSalary ? parseInt(minSalary, 10) : null,
          }),
        }),
      ]);

      if (!profRes.ok) {
        const d = await profRes.json().catch(() => ({}));
        setError(d.error || "Failed to save profile.");
        return;
      }
      if (!prefRes.ok) {
        const d = await prefRes.json().catch(() => ({}));
        setError(d.error || "Failed to save job preferences.");
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to complete onboarding.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#f5f6f8] text-[#5b616b]">
        <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading profile...
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#f5f6f8] px-4 py-10">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="space-y-2">
          <Badge variant="default">Guided onboarding</Badge>
          <h1 className="text-2xl font-semibold tracking-tight text-[#111214]">
            Configure your career profile
          </h1>
          <p className="text-sm text-[#5b616b]">
            Upload your resume to auto-extract fields, verify every detail, and activate your AI job agent.
          </p>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-5 gap-2">
          {STEPS.map((label, idx) => {
            const num = idx + 1;
            const active = num === step;
            const done = num < step;
            return (
              <button
                key={label}
                type="button"
                onClick={() => setStep(num)}
                className={`rounded-lg border px-2 py-2 text-left text-xs transition-colors ${
                  active
                    ? "border-emerald-500/50 bg-[#eefaf4] text-[#065f46]"
                    : done
                      ? "border-white/15 bg-[#f5f6f8] text-[#1f2937]"
                      : "border-[#eef0f3] bg-[#f8f9fb] text-[#111214]0"
                }`}
              >
                <div className="font-mono text-[10px]">Step {num}</div>
                <div className="truncate font-medium">{label}</div>
              </button>
            );
          })}
        </div>

        {notice && (
          <div className="rounded-lg border border-emerald-200 bg-[#eefaf4] p-3 text-xs text-[#065f46] flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle>{STEPS[step - 1]}</CardTitle>
            <CardDescription>
              {step === 1 && "Upload a PDF or DOCX resume (max 5 MB). You will review extracted fields before saving."}
              {step === 2 && "Verify your identity, profile links, and educational background."}
              {step === 3 && "Add your verified technical skills and portfolio projects."}
              {step === 4 && "Add internships and full-time work history."}
              {step === 5 && "Set your target roles, location preferences, compensation, and verify accuracy."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {step === 1 && (
              <div className="space-y-4">
                <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#cbd5e1] bg-[#f8f9fb] p-10 text-center cursor-pointer hover:border-emerald-500/50 transition-colors">
                  {uploading ? (
                    <Loader2 className="h-8 w-8 animate-spin text-emerald-700 mb-3" />
                  ) : (
                    <Upload className="h-8 w-8 text-emerald-700 mb-3" />
                  )}
                  <span className="text-sm font-medium text-[#111214]">
                    {uploading ? "Extracting resume text..." : "Click to upload PDF or DOCX"}
                  </span>
                  <span className="mt-1 text-xs text-[#111214]0">
                    Stored privately in your encrypted user Storage bucket (max 5 MB)
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.doc"
                    className="hidden"
                    disabled={uploading}
                    onChange={handleResumeUpload}
                  />
                </label>
                <div className="text-right">
                  <Button variant="outline" size="sm" onClick={() => setStep(2)}>
                    Skip & fill manually
                  </Button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="fullName">Full name *</Label>
                  <Input id="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" value={email} disabled />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone (optional)</Label>
                  <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 ..." />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="linkedin">LinkedIn profile URL</Label>
                  <Input id="linkedin" value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} placeholder="https://linkedin.com/in/..." />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="github">GitHub profile URL</Label>
                  <Input id="github" value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} placeholder="https://github.com/..." />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="portfolio">Portfolio URL</Label>
                  <Input id="portfolio" value={portfolioUrl} onChange={(e) => setPortfolioUrl(e.target.value)} placeholder="https://..." />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="education">Educational qualification</Label>
                  <Input id="education" value={education} onChange={(e) => setEducation(e.target.value)} placeholder="B.E. Computer Science" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="college">College / university</Label>
                  <Input id="college" value={college} onChange={(e) => setCollege(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="gradYear">Graduation year</Label>
                  <Input id="gradYear" type="number" value={graduationYear} onChange={(e) => setGraduationYear(e.target.value)} placeholder="2026" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="expLevel">Fresher / experienced status</Label>
                  <Select id="expLevel" value={experienceLevel} onChange={(e) => setExperienceLevel(e.target.value)}>
                    <option value="fresher">Fresher (0 yrs)</option>
                    <option value="entry">Entry level (0–2 yrs)</option>
                    <option value="mid">Mid level (2–5 yrs)</option>
                    <option value="senior">Senior (5–8 yrs)</option>
                    <option value="lead">Lead / Principal (8+ yrs)</option>
                  </Select>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="skills">Technical skills (comma-separated)</Label>
                  <Textarea
                    id="skills"
                    value={skillsText}
                    onChange={(e) => setSkillsText(e.target.value)}
                    placeholder="Java, Spring Boot, SQL, React, TypeScript, Git, Docker"
                  />
                </div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>Projects</Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setProjects((p) => [
                          ...p,
                          { name: "", description: "", techStack: [], highlights: [] },
                        ])
                      }
                    >
                      <Plus className="h-3.5 w-3.5" /> Add project
                    </Button>
                  </div>
                  {projects.map((proj, idx) => (
                    <div key={idx} className="rounded-lg border border-[#e5e7eb] bg-[#f8f9fb] p-3 space-y-2">
                      <div className="flex gap-2">
                        <Input
                          placeholder="Project name"
                          value={proj.name}
                          onChange={(e) => {
                            const next = [...projects];
                            next[idx] = { ...next[idx], name: e.target.value };
                            setProjects(next);
                          }}
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setProjects((p) => p.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-4 w-4 text-[#5b616b]" />
                        </Button>
                      </div>
                      <Textarea
                        className="min-h-[64px]"
                        placeholder="Short factual description"
                        value={proj.description}
                        onChange={(e) => {
                          const next = [...projects];
                          next[idx] = { ...next[idx], description: e.target.value };
                          setProjects(next);
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-6">
                <div className="space-y-2">
                  <Label htmlFor="years">Total years of experience</Label>
                  <Input
                    id="years"
                    type="number"
                    step="0.5"
                    min="0"
                    value={yearsOfExperience}
                    onChange={(e) => setYearsOfExperience(e.target.value)}
                    className="max-w-[180px]"
                  />
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>Internship experience</Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setInternships((prev) => [
                          ...prev,
                          { company: "", role: "", startDate: "", description: "", highlights: [] },
                        ])
                      }
                    >
                      <Plus className="h-3.5 w-3.5" /> Add internship
                    </Button>
                  </div>
                  {internships.map((item, idx) => (
                    <div key={idx} className="rounded-lg border border-[#e5e7eb] bg-[#f8f9fb] p-3 space-y-2">
                      <div className="grid gap-2 sm:grid-cols-3">
                        <Input
                          placeholder="Company"
                          value={item.company}
                          onChange={(e) => {
                            const next = [...internships];
                            next[idx] = { ...next[idx], company: e.target.value };
                            setInternships(next);
                          }}
                        />
                        <Input
                          placeholder="Role"
                          value={item.role}
                          onChange={(e) => {
                            const next = [...internships];
                            next[idx] = { ...next[idx], role: e.target.value };
                            setInternships(next);
                          }}
                        />
                        <div className="flex gap-1">
                          <Input
                            placeholder="Dates"
                            value={item.startDate}
                            onChange={(e) => {
                              const next = [...internships];
                              next[idx] = { ...next[idx], startDate: e.target.value };
                              setInternships(next);
                            }}
                          />
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setInternships((p) => p.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      <Textarea
                        className="min-h-[60px]"
                        placeholder="What you worked on"
                        value={item.description}
                        onChange={(e) => {
                          const next = [...internships];
                          next[idx] = { ...next[idx], description: e.target.value };
                          setInternships(next);
                        }}
                      />
                    </div>
                  ))}
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>Work experience</Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setWorkExperience((prev) => [
                          ...prev,
                          { company: "", role: "", startDate: "", description: "", highlights: [] },
                        ])
                      }
                    >
                      <Plus className="h-3.5 w-3.5" /> Add role
                    </Button>
                  </div>
                  {workExperience.map((item, idx) => (
                    <div key={idx} className="rounded-lg border border-[#e5e7eb] bg-[#f8f9fb] p-3 space-y-2">
                      <div className="grid gap-2 sm:grid-cols-3">
                        <Input
                          placeholder="Company"
                          value={item.company}
                          onChange={(e) => {
                            const next = [...workExperience];
                            next[idx] = { ...next[idx], company: e.target.value };
                            setWorkExperience(next);
                          }}
                        />
                        <Input
                          placeholder="Role"
                          value={item.role}
                          onChange={(e) => {
                            const next = [...workExperience];
                            next[idx] = { ...next[idx], role: e.target.value };
                            setWorkExperience(next);
                          }}
                        />
                        <div className="flex gap-1">
                          <Input
                            placeholder="Dates"
                            value={item.startDate}
                            onChange={(e) => {
                              const next = [...workExperience];
                              next[idx] = { ...next[idx], startDate: e.target.value };
                              setWorkExperience(next);
                            }}
                          />
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setWorkExperience((p) => p.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      <Textarea
                        className="min-h-[60px]"
                        placeholder="Key responsibilities & outcomes"
                        value={item.description}
                        onChange={(e) => {
                          const next = [...workExperience];
                          next[idx] = { ...next[idx], description: e.target.value };
                          setWorkExperience(next);
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="targetRoles">Preferred job roles (comma-separated)</Label>
                    <Input
                      id="targetRoles"
                      value={targetRolesText}
                      onChange={(e) => setTargetRolesText(e.target.value)}
                      placeholder="Java Developer, Software Engineer, Full Stack"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="locations">Preferred locations (comma-separated)</Label>
                    <Input
                      id="locations"
                      value={locationsText}
                      onChange={(e) => setLocationsText(e.target.value)}
                      placeholder="Chennai, Bengaluru, Remote"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="minSalary">Expected minimum annual salary (INR)</Label>
                    <Input
                      id="minSalary"
                      type="number"
                      value={minSalary}
                      onChange={(e) => setMinSalary(e.target.value)}
                      placeholder="400000"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Work mode preference</Label>
                  <div className="flex flex-wrap gap-2">
                    {["remote", "hybrid", "onsite"].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => toggleChip(workModes, m, setWorkModes)}
                        className={`rounded-lg border px-3 py-1.5 text-xs capitalize transition-colors ${
                          workModes.includes(m)
                            ? "border-emerald-300 bg-[#dcf7eb] text-[#065f46]"
                            : "border-[#e5e7eb] bg-[#f5f6f8] text-[#5b616b]"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Employment type</Label>
                  <div className="flex flex-wrap gap-2">
                    {[
                      ["full_time", "Full-time"],
                      ["internship", "Internship"],
                      ["part_time", "Part-time"],
                      ["contract", "Contract"],
                    ].map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => toggleChip(employmentTypes, val, setEmploymentTypes)}
                        className={`rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                          employmentTypes.includes(val)
                            ? "border-emerald-300 bg-[#dcf7eb] text-[#065f46]"
                            : "border-[#e5e7eb] bg-[#f5f6f8] text-[#5b616b]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-[#f2fbf7] p-4 text-xs text-[#1f2937] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={verifiedConfirmed}
                    onChange={(e) => setVerifiedConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-emerald-500"
                  />
                  <span>
                    I confirm that the profile, education, skills, projects, and experience
                    listed above are accurate and verified. My AI resume tailor and job agent
                    may rely only on these facts.
                  </span>
                </label>
              </div>
            )}

            <div className="flex items-center justify-between pt-4 border-t border-[#e5e7eb]">
              <Button
                type="button"
                variant="outline"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
              {step < 5 ? (
                <Button type="button" onClick={() => setStep((s) => Math.min(5, s + 1))}>
                  Continue <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button type="button" disabled={saving} onClick={handleComplete}>
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save & activate AI agent
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
