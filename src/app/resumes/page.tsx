"use client";

import React, { useEffect, useState } from "react";
import {
  Download,
  FileText,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label, Select } from "@/components/ui/controls";
import { formatRelativeDate } from "@/lib/utils";

export default function ResumesPage() {
  const [resumes, setResumes] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [selectedJobId, setSelectedJobId] = useState("");
  const [uploading, setUploading] = useState(false);
  const [tailoring, setTailoring] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeResume, setActiveResume] = useState<any | null>(null);

  const loadAll = async () => {
    const [resR, jobsR] = await Promise.all([
      fetch("/api/resumes"),
      fetch("/api/jobs?limit=30"),
    ]);
    if (resR.ok) {
      const d = await resR.json();
      setResumes(d.resumes ?? []);
      if (!activeResume && d.resumes?.[0]) setActiveResume(d.resumes[0]);
    }
    if (jobsR.ok) {
      const d = await jobsR.json();
      setJobs(d.jobs ?? []);
      if (d.jobs?.[0]?.id) setSelectedJobId(d.jobs[0].id);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
        setError(data.error || "Upload failed.");
        return;
      }
      setNotice(data.aiWarning || "Resume uploaded and parsed successfully.");
      setActiveResume(data.resume);
      await loadAll();
    } finally {
      setUploading(false);
    }
  };

  const handleTailor = async () => {
    if (!selectedJobId) return;
    setTailoring(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/resumes/tailor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: selectedJobId,
          resumeId: activeResume?.id ?? null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Resume tailoring failed.");
        return;
      }
      setNotice(
        "Created job-specific resume version traced strictly to your verified profile facts."
      );
      setActiveResume(json.resume);
      await loadAll();
    } finally {
      setTailoring(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/resumes/${id}`, { method: "DELETE" });
    if (res.ok) {
      setResumes((p) => p.filter((r) => r.id !== id));
      if (activeResume?.id === id) setActiveResume(null);
    }
  };

  return (
    <AppShell
      title="AI Resume Studio"
      subtitle="Upload, tailor with provenance traceability, and export ATS-clean PDFs"
      actions={
        <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[#0e1013] px-3 text-xs font-semibold text-white hover:bg-[#23272e]">
          {uploading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="h-3.5 w-3.5" />
          )}
          Upload PDF/DOCX
          <input
            type="file"
            accept=".pdf,.docx,.doc"
            className="hidden"
            onChange={handleUpload}
          />
        </label>
      }
    >
      {notice && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-[#eefaf4] p-3 text-xs text-[#065f46]">
          {notice}
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Tailoring bar */}
      <Card className="mb-6">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <Label>Generate tailored version for target job</Label>
            <Select
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
            >
              {jobs.length === 0 && <option value="">No indexed jobs yet</option>}
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.company} — {j.title}
                </option>
              ))}
            </Select>
          </div>
          <Button onClick={handleTailor} disabled={tailoring || !selectedJobId}>
            {tailoring ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            Tailor with AI
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Versions list */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle>Resume versions ({resumes.length})</CardTitle>
            <CardDescription>Every claim traces to verified profile data</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {resumes.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#111214]0">
                Upload a PDF or DOCX resume to get started.
              </p>
            ) : (
              resumes.map((r) => (
                <div
                  key={r.id}
                  onClick={() => setActiveResume(r)}
                  className={`cursor-pointer rounded-lg border p-3 transition-colors space-y-2 ${
                    activeResume?.id === r.id
                      ? "border-emerald-300 bg-[#f2fbf7]"
                      : "border-[#e5e7eb] bg-[#f8f9fb] hover:border-[#cbd5e1]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="h-4 w-4 shrink-0 text-emerald-700" />
                      <span className="truncate text-sm font-medium text-[#111214]">
                        {r.title}
                      </span>
                    </div>
                    <Badge variant="outline">v{r.version}</Badge>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#111214]0">
                    <span>{formatRelativeDate(r.created_at)}</span>
                    <div className="flex items-center gap-2">
                      <a
                        href={`/api/resumes/${r.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="text-emerald-700 hover:underline inline-flex items-center gap-1"
                      >
                        <Download className="h-3 w-3" /> PDF
                      </a>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(r.id);
                        }}
                        className="hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Live Preview & Provenance */}
        <Card className="lg:col-span-8">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>{activeResume?.title || "Resume preview"}</CardTitle>
              <CardDescription className="flex items-center gap-1.5 mt-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                Provenance-verified — zero invented skills or employment history
              </CardDescription>
            </div>
            {activeResume && (
              <Button variant="outline" size="sm" asChild>
                <a href={`/api/resumes/${activeResume.id}`}>
                  <Download className="h-3.5 w-3.5" /> Export PDF
                </a>
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {!activeResume ? (
              <p className="py-12 text-center text-sm text-[#111214]0">
                Select or upload a resume version to preview it here.
              </p>
            ) : (
              <div className="space-y-4">
                {activeResume.provenance_map?.missingKeywordsNotClaimed?.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <strong>Missing keywords intentionally NOT claimed:</strong>{" "}
                    {activeResume.provenance_map.missingKeywordsNotClaimed.join(", ")}
                  </div>
                )}
                <div className="rounded-xl border border-[#e5e7eb] bg-[#f5f6f8] p-6 space-y-4 text-sm">
                  <div>
                    <h2 className="text-xl font-semibold text-[#111214]">
                      {activeResume.structured_data?.fullName || "Candidate"}
                    </h2>
                    <p className="text-xs text-[#5b616b]">
                      {[
                        activeResume.structured_data?.email,
                        activeResume.structured_data?.phone,
                        activeResume.structured_data?.linkedinUrl,
                        activeResume.structured_data?.githubUrl,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  {activeResume.structured_data?.summary && (
                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-emerald-700 mb-1">
                        Summary
                      </h4>
                      <p className="text-[#374151] leading-relaxed text-xs">
                        {activeResume.structured_data.summary}
                      </p>
                    </div>
                  )}
                  {activeResume.structured_data?.skills?.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-emerald-700 mb-1.5">
                        Verified Technical Skills
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {activeResume.structured_data.skills.map((s: string) => (
                          <Badge key={s} variant="secondary">
                            {s}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                  {activeResume.structured_data?.projects?.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-emerald-700 mb-1.5">
                        Projects
                      </h4>
                      <div className="space-y-2">
                        {activeResume.structured_data.projects.map((p: any, i: number) => (
                          <div key={i} className="text-xs">
                            <p className="font-medium text-[#111214]">{p.name}</p>
                            <p className="text-[#5b616b]">{p.description}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
