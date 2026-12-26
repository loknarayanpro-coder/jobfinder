"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select } from "@/components/ui/controls";
import { ProgressBar, Skeleton } from "@/components/ui/feedback";
import { formatRelativeDate, formatSalary } from "@/lib/utils";

interface EnrichedJob {
  id: string;
  title: string;
  company: string;
  location: string;
  work_mode: string;
  source: string;
  description: string;
  required_skills: string[];
  preferred_skills: string[];
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string;
  employment_type: string;
  experience_required: string | null;
  application_url: string;
  application_method: string;
  posted_at: string | null;
  match: {
    match_score: number;
    breakdown: Record<string, number>;
    matched_skills: string[];
    missing_skills: string[];
    eligibility_concerns: string[];
    reasons: string[];
    suggested_improvements: string[];
    explanation: string;
    is_saved: boolean;
  } | null;
  application: { id: string; status: string } | null;
}

export default function JobsPage() {
  const [jobs, setJobs] = useState<EnrichedJob[]>([]);
  const [resumes, setResumes] = useState<Array<{ id: string; title: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const [workMode, setWorkMode] = useState("");
  const [minScore, setMinScore] = useState("0");
  const [sort, setSort] = useState("match");
  const [savedOnly, setSavedOnly] = useState(false);

  const [selectedJob, setSelectedJob] = useState<EnrichedJob | null>(null);
  const [selectedResumeId, setSelectedResumeId] = useState("");
  const [applying, setApplying] = useState(false);
  const [attestWorkAuth, setAttestWorkAuth] = useState(false);
  const [attestSponsorship, setAttestSponsorship] = useState(false);
  const [attestAccuracy, setAttestAccuracy] = useState(false);

  const fetchJobs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      if (source) params.set("source", source);
      if (workMode) params.set("workMode", workMode);
      if (Number(minScore) > 0) params.set("minScore", minScore);
      if (sort) params.set("sort", sort);
      if (savedOnly) params.set("saved", "true");
      const res = await fetch(`/api/jobs?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to load jobs.");
        return;
      }
      setJobs(json.jobs ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setLoading(false);
    }
  }, [query, source, workMode, minScore, sort, savedOnly]);

  useEffect(() => {
    fetchJobs();
    fetch("/api/resumes")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.resumes) {
          setResumes(d.resumes);
          if (d.resumes[0]?.id) setSelectedResumeId(d.resumes[0].id);
        }
      })
      .catch(() => {});
  }, [fetchJobs]);

  const handleSync = async () => {
    setSyncing(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/jobs/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: query || undefined }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Sync failed.");
        return;
      }
      setMessage(
        `Synced ${json.totalUpserted ?? 0} real listings across ${json.results?.length ?? 0} permitted sources and scored ${json.matchedCount ?? 0} matches.`
      );
      await fetchJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed.");
    } finally {
      setSyncing(false);
    }
  };

  const toggleSave = async (job: EnrichedJob) => {
    const nextSaved = !job.match?.is_saved;
    const res = await fetch(`/api/jobs/${job.id}/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_saved: nextSaved }),
    });
    if (res.ok) {
      setJobs((prev) =>
        prev.map((j) =>
          j.id === job.id
            ? {
                ...j,
                match: j.match
                  ? { ...j.match, is_saved: nextSaved }
                  : {
                      match_score: 0,
                      breakdown: {},
                      matched_skills: [],
                      missing_skills: [],
                      eligibility_concerns: [],
                      reasons: [],
                      suggested_improvements: [],
                      explanation: "",
                      is_saved: nextSaved,
                    },
              }
            : j
        )
      );
    }
  };

  const handleApply = async (mode: "automatic" | "approval_required" | "assisted") => {
    if (!selectedJob) return;
    setApplying(true);
    setError(null);
    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: selectedJob.id,
          resumeId: selectedResumeId || null,
          requestedMode: mode,
          attestations: {
            work_authorization: attestWorkAuth,
            sponsorship: attestSponsorship,
            accuracy_declaration: attestAccuracy,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not prepare application.");
        return;
      }
      setMessage(
        `Application added in ${json.policy?.allowedMode?.replace("_", " ")} mode.${
          json.policy?.fallbackReason ? ` ${json.policy.fallbackReason}` : ""
        }`
      );
      setSelectedJob(null);
      await fetchJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Application failed.");
    } finally {
      setApplying(false);
    }
  };

  return (
    <AppShell
      title="Discover Jobs"
      subtitle="Real listings from Greenhouse, Lever, Remotive, Arbeitnow & authorized feeds"
      actions={
        <Button size="sm" onClick={handleSync} disabled={syncing}>
          {syncing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          Sync live jobs
        </Button>
      }
    >
      {message && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-[#eefaf4] p-3 text-xs text-[#065f46] flex items-center justify-between">
          <span>{message}</span>
          <button type="button" onClick={() => setMessage(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Filters */}
      <Card className="mb-6">
        <CardContent className="grid gap-3 p-4 md:grid-cols-6">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#111214]0" />
            <Input
              className="pl-9"
              placeholder="Search title, company, skill..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <Select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">All sources</option>
            <option value="greenhouse">Greenhouse</option>
            <option value="lever">Lever</option>
            <option value="remotive">Remotive</option>
            <option value="arbeitnow">Arbeitnow</option>
            <option value="adzuna">Adzuna</option>
          </Select>
          <Select value={workMode} onChange={(e) => setWorkMode(e.target.value)}>
            <option value="">Any work mode</option>
            <option value="remote">Remote</option>
            <option value="hybrid">Hybrid</option>
            <option value="onsite">Onsite</option>
          </Select>
          <Select value={minScore} onChange={(e) => setMinScore(e.target.value)}>
            <option value="0">Any match score</option>
            <option value="50">50%+ match</option>
            <option value="65">65%+ match</option>
            <option value="80">80%+ match</option>
          </Select>
          <div className="flex gap-2">
            <Select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="match">Best match</option>
              <option value="newest">Newest</option>
              <option value="salary">Highest salary</option>
            </Select>
            <Button
              variant={savedOnly ? "default" : "outline"}
              size="icon"
              onClick={() => setSavedOnly((v) => !v)}
              title="Saved jobs only"
            >
              <Bookmark className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Job cards */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center space-y-3">
            <p className="text-sm font-medium text-[#1f2937]">
              No job listings match your current filters
            </p>
            <p className="text-xs text-[#111214]0">
              Click &ldquo;Sync live jobs&rdquo; to ingest real postings from connected public job APIs (Greenhouse, Lever, Remotive, Arbeitnow).
            </p>
            <Button size="sm" onClick={handleSync} disabled={syncing}>
              <RefreshCw className="h-3.5 w-3.5" /> Sync live jobs
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {jobs.map((job) => {
            const score = job.match?.match_score ?? null;
            return (
              <Card
                key={job.id}
                className="flex flex-col justify-between transition-colors hover:border-[#cbd5e1]"
              >
                <CardContent className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-semibold text-[#111214]">
                        {job.title}
                      </h3>
                      <p className="text-sm text-[#5b616b]">{job.company}</p>
                    </div>
                    {score !== null && (
                      <Badge
                        variant={
                          score >= 75 ? "default" : score >= 50 ? "warning" : "secondary"
                        }
                        className="font-mono shrink-0"
                      >
                        {score}% match
                      </Badge>
                    )}
                  </div>

                  {score !== null && <ProgressBar value={score} />}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#5b616b]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {job.location}
                    </span>
                    <span className="capitalize">{job.work_mode}</span>
                    <span>{formatSalary(job.salary_min, job.salary_max, job.salary_currency)}</span>
                    <span>{formatRelativeDate(job.posted_at)}</span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="outline" className="capitalize">
                      {job.source}
                    </Badge>
                    <Badge variant="outline" className="capitalize">
                      {job.employment_type.replace("_", " ")}
                    </Badge>
                    {(job.required_skills ?? []).slice(0, 4).map((skill) => (
                      <Badge key={skill} variant="secondary">
                        {skill}
                      </Badge>
                    ))}
                  </div>

                  {(job.match?.eligibility_concerns?.length ?? 0) > 0 && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
                      <span>{job.match!.eligibility_concerns[0]}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#eef0f3]">
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleSave(job)}
                      >
                        <Bookmark
                          className={`h-3.5 w-3.5 ${
                            job.match?.is_saved ? "fill-emerald-400 text-emerald-700" : ""
                          }`}
                        />
                        {job.match?.is_saved ? "Saved" : "Save"}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSelectedJob(job);
                          setAttestWorkAuth(false);
                          setAttestSponsorship(false);
                          setAttestAccuracy(false);
                        }}
                      >
                        View details
                      </Button>
                    </div>
                    {job.application ? (
                      <Badge variant="info" className="capitalize">
                        {job.application.status.replace("_", " ")}
                      </Badge>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => setSelectedJob(job)}
                      >
                        Apply
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Detail & Apply Drawer */}
      {selectedJob && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setSelectedJob(null)}
          />
          <div className="relative z-10 flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-[#e5e7eb] bg-white p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-[#111214]">
                  {selectedJob.title}
                </h2>
                <p className="text-sm text-[#5b616b]">
                  {selectedJob.company} · {selectedJob.location}
                </p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setSelectedJob(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            {selectedJob.match && (
              <div className="rounded-xl border border-[#e5e7eb] bg-white p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1f2937] flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
                    Match evaluation
                  </span>
                  <Badge variant="default" className="font-mono">
                    {selectedJob.match.match_score}/100
                  </Badge>
                </div>
                <p className="text-xs leading-relaxed text-[#374151]">
                  {selectedJob.match.explanation}
                </p>
                <div className="grid gap-3 sm:grid-cols-2 text-xs">
                  <div>
                    <p className="font-medium text-emerald-700 mb-1">Matched skills</p>
                    <p className="text-[#5b616b]">
                      {selectedJob.match.matched_skills.join(", ") || "None detected yet"}
                    </p>
                  </div>
                  <div>
                    <p className="font-medium text-amber-800 mb-1">Missing skills</p>
                    <p className="text-[#5b616b]">
                      {selectedJob.match.missing_skills.join(", ") || "None"}
                    </p>
                  </div>
                </div>
                {selectedJob.match.eligibility_concerns.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 space-y-1">
                    {selectedJob.match.eligibility_concerns.map((c) => (
                      <div key={c}>• {c}</div>
                    ))}
                  </div>
                )}
                {selectedJob.match.suggested_improvements.length > 0 && (
                  <p className="text-xs text-[#5b616b]">
                    Tip: {selectedJob.match.suggested_improvements[0]}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-2">
              <Label>Description</Label>
              <div className="max-h-48 overflow-y-auto rounded-lg border border-[#e5e7eb] bg-[#f8f9fb] p-3 text-xs leading-relaxed text-[#374151] whitespace-pre-wrap">
                {selectedJob.description}
              </div>
            </div>

            <div className="rounded-xl border border-[#e5e7eb] bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <Label>Prepare application</Label>
                <a
                  href={selectedJob.application_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:underline"
                >
                  Official URL <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="resumePick">Resume version</Label>
                <Select
                  id="resumePick"
                  value={selectedResumeId}
                  onChange={(e) => setSelectedResumeId(e.target.value)}
                >
                  <option value="">Attach later</option>
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-2 pt-1 text-xs text-[#374151]">
                <p className="font-medium text-[#1f2937]">
                  Explicit sensitive attestations (required — never auto-answered):
                </p>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={attestWorkAuth} onChange={(e) => setAttestWorkAuth(e.target.checked)} className="accent-emerald-500" />
                  <span>I will confirm my legal work authorization truthfully.</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={attestSponsorship} onChange={(e) => setAttestSponsorship(e.target.checked)} className="accent-emerald-500" />
                  <span>I will confirm any visa sponsorship requirements truthfully.</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={attestAccuracy} onChange={(e) => setAttestAccuracy(e.target.checked)} className="accent-emerald-500" />
                  <span>All submitted facts are accurate and verified by me.</span>
                </label>
              </div>

              <div className="grid gap-2 sm:grid-cols-2 pt-2">
                <Button
                  disabled={applying}
                  onClick={() => handleApply("approval_required")}
                >
                  {applying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Prepare (Approval)
                </Button>
                <Button
                  variant="outline"
                  disabled={applying}
                  onClick={() => handleApply("assisted")}
                >
                  Assisted application
                </Button>
              </div>
              <p className="text-[11px] text-[#111214]0">
                Platforms without authorized API submission automatically fall back to Assisted mode.
              </p>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
