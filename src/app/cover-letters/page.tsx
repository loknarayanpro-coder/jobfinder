"use client";

import React, { useEffect, useState } from "react";
import { Copy, Loader2, Save, Sparkles, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select, Textarea } from "@/components/ui/controls";

export default function CoverLettersPage() {
  const [letters, setLetters] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [company, setCompany] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [tone, setTone] = useState<"professional" | "concise" | "enthusiastic">("professional");
  const [selectedJobId, setSelectedJobId] = useState("");
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [active, setActive] = useState<any | null>(null);
  const [editContent, setEditContent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = async () => {
    const [lRes, jRes] = await Promise.all([
      fetch("/api/cover-letters"),
      fetch("/api/jobs?limit=30"),
    ]);
    if (lRes.ok) {
      const d = await lRes.json();
      setLetters(d.coverLetters ?? []);
      if (!active && d.coverLetters?.[0]) {
        setActive(d.coverLetters[0]);
        setEditContent(d.coverLetters[0].content);
      }
    }
    if (jRes.ok) {
      const d = await jRes.json();
      setJobs(d.jobs ?? []);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickJob = (id: string) => {
    setSelectedJobId(id);
    const j = jobs.find((x) => x.id === id);
    if (j) {
      setCompany(j.company);
      setJobTitle(j.title);
      setJobDescription(j.description.slice(0, 6000));
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/cover-letters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: selectedJobId || null,
          company,
          jobTitle,
          jobDescription,
          tone,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to generate cover letter.");
        return;
      }
      setActive(json.coverLetter);
      setEditContent(json.coverLetter.content);
      setNotice("Cover letter generated strictly from your verified profile data.");
      await loadAll();
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!active) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/cover-letters/${active.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: editContent }),
      });
      if (res.ok) {
        setNotice("Changes saved.");
        await loadAll();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/cover-letters/${id}`, { method: "DELETE" });
    if (res.ok) {
      setLetters((prev) => prev.filter((l) => l.id !== id));
      if (active?.id === id) {
        setActive(null);
        setEditContent("");
      }
    }
  };

  return (
    <AppShell
      title="Cover Letters"
      subtitle="Generate tailored, verified cover letters and edit before sending"
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-[#eefaf4] p-3 text-xs text-[#065f46]">
          {notice}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Generate cover letter</CardTitle>
            <CardDescription>Pick an indexed job or paste a description</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleGenerate} className="space-y-4">
              <div className="space-y-1.5">
                <Label>Autofill from discovered job (optional)</Label>
                <Select value={selectedJobId} onChange={(e) => pickJob(e.target.value)}>
                  <option value="">Select a job...</option>
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.company} — {j.title}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Company *</Label>
                  <Input required value={company} onChange={(e) => setCompany(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Role title *</Label>
                  <Input required value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Writing style</Label>
                <Select value={tone} onChange={(e) => setTone(e.target.value as any)}>
                  <option value="professional">Professional</option>
                  <option value="concise">Concise</option>
                  <option value="enthusiastic">Enthusiastic</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Job description *</Label>
                <Textarea
                  required
                  className="min-h-[140px]"
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  placeholder="Paste the job description here..."
                />
              </div>
              <Button type="submit" className="w-full" disabled={generating}>
                {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                Generate cover letter
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="lg:col-span-7 space-y-5">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>{active?.title || "Editor"}</CardTitle>
                <CardDescription>Review and edit before using in an application</CardDescription>
              </div>
              {active && (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigator.clipboard.writeText(editContent)}
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </Button>
                  <Button size="sm" onClick={handleSave} disabled={saving}>
                    <Save className="h-3.5 w-3.5" /> Save
                  </Button>
                </div>
              )}
            </CardHeader>
            <CardContent>
              {active ? (
                <Textarea
                  className="min-h-[300px] leading-relaxed font-sans"
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                />
              ) : (
                <p className="py-12 text-center text-sm text-[#111214]0">
                  Generated or saved cover letters will appear here for editing.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Saved cover letters ({letters.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {letters.map((l) => (
                <div
                  key={l.id}
                  onClick={() => {
                    setActive(l);
                    setEditContent(l.content);
                  }}
                  className="flex items-center justify-between rounded-lg border border-[#e5e7eb] bg-[#f8f9fb] px-3 py-2.5 cursor-pointer hover:border-[#cbd5e1]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#111214]">{l.title}</p>
                    <Badge variant="outline" className="mt-1 capitalize">{l.tone}</Badge>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(l.id);
                    }}
                    className="text-[#111214]0 hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
