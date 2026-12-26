"use client";

import React, { useEffect, useState } from "react";
import { GraduationCap, Loader2, Sparkles } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select, Textarea } from "@/components/ui/controls";
import { ProgressBar } from "@/components/ui/feedback";

export default function InterviewsPage() {
  const [category, setCategory] = useState("job_specific");
  const [company, setCompany] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [jobId, setJobId] = useState("");
  const [jobs, setJobs] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [progress, setProgress] = useState<any[]>([]);
  const [activeQ, setActiveQ] = useState<any | null>(null);
  const [answer, setAnswer] = useState("");
  const [evaluation, setEvaluation] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    const [iRes, jRes] = await Promise.all([
      fetch("/api/interviews"),
      fetch("/api/jobs?limit=25"),
    ]);
    if (iRes.ok) {
      const d = await iRes.json();
      setProgress(d.progress ?? []);
    }
    if (jRes.ok) {
      const d = await jRes.json();
      setJobs(d.jobs ?? []);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const generateQuestions = async () => {
    setLoading(true);
    setError(null);
    setEvaluation(null);
    try {
      const res = await fetch("/api/interviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          jobId: jobId || null,
          company: company || undefined,
          roleTitle: roleTitle || undefined,
          count: 6,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not generate questions.");
        return;
      }
      setQuestions(json.questions ?? []);
      setActiveQ(json.questions?.[0] ?? null);
    } finally {
      setLoading(false);
    }
  };

  const evaluateAnswer = async () => {
    if (!activeQ || !answer.trim()) return;
    setEvaluating(true);
    setError(null);
    try {
      const res = await fetch("/api/interviews/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: activeQ.question,
          answer,
          category,
          expectedFocus: activeQ.expectedFocus,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Evaluation failed.");
        return;
      }
      setEvaluation(json.evaluation);
      await loadData();
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <AppShell
      title="Interview Preparation"
      subtitle="Job-specific questions, Java, DSA, Frontend, MCQs, HR & AI mock evaluations"
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      <Card className="mb-6">
        <CardContent className="grid gap-3 p-4 md:grid-cols-5 md:items-end">
          <div className="space-y-1.5">
            <Label>Category</Label>
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="job_specific">Job-specific</option>
              <option value="java">Java & Spring</option>
              <option value="dsa">DSA</option>
              <option value="frontend">Frontend / React</option>
              <option value="mcq">Technical MCQs</option>
              <option value="hr">HR & Behavioral</option>
              <option value="company">Company-specific</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Target job (optional)</Label>
            <Select value={jobId} onChange={(e) => setJobId(e.target.value)}>
              <option value="">General prep</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.company} — {j.title}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Company</Label>
            <Input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Optional" />
          </div>
          <div className="space-y-1.5">
            <Label>Role title</Label>
            <Input value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} placeholder="Java Developer" />
          </div>
          <Button onClick={generateQuestions} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Generate set
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Question bank ({questions.length})</CardTitle>
              <CardDescription>Click a question to practice your answer</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {questions.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#111214]0">
                  Generate a tailored question set above to begin practicing.
                </p>
              ) : (
                questions.map((q, i) => (
                  <button
                    key={q.id ?? i}
                    type="button"
                    onClick={() => {
                      setActiveQ(q);
                      setAnswer("");
                      setEvaluation(null);
                    }}
                    className={`w-full text-left rounded-lg border p-3 text-xs transition-colors ${
                      activeQ?.question === q.question
                        ? "border-emerald-300 bg-[#eefaf4] text-[#111214]"
                        : "border-[#e5e7eb] bg-[#f8f9fb] text-[#374151] hover:border-[#cbd5e1]"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-mono text-[10px] text-[#111214]0">Q{i + 1}</span>
                      <Badge variant="outline" className="capitalize">{q.difficulty}</Badge>
                    </div>
                    <p className="leading-relaxed">{q.question}</p>
                  </button>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-emerald-700" />
                Preparation progress
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {progress.length === 0 ? (
                <p className="text-xs text-[#111214]0">
                  Complete mock evaluations to track accuracy and weak areas.
                </p>
              ) : (
                progress.map((p) => (
                  <div key={p.id} className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="capitalize font-medium text-[#1f2937]">
                        {p.category.replace("_", " ")} ({p.questions_attempted} attempted)
                      </span>
                      <span className="font-mono text-emerald-700">
                        {Math.round(Number(p.average_score))}%
                      </span>
                    </div>
                    <ProgressBar value={Number(p.average_score)} />
                    {p.weak_areas?.length > 0 && (
                      <p className="text-[11px] text-[#111214]0">
                        Weak areas: {p.weak_areas.slice(0, 4).join(", ")}
                      </p>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>AI mock interview evaluator</CardTitle>
            <CardDescription>
              Submit your response to receive a score, strengths, gaps & improved outline
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!activeQ ? (
              <p className="py-12 text-center text-sm text-[#111214]0">
                Select a generated question on the left to start answering.
              </p>
            ) : (
              <>
                <div className="rounded-xl border border-[#e5e7eb] bg-[#f5f6f8] p-4 space-y-2">
                  <Badge variant="default" className="capitalize">{activeQ.difficulty}</Badge>
                  <p className="text-sm font-medium text-[#111214] leading-relaxed">
                    {activeQ.question}
                  </p>
                  {activeQ.options?.length > 0 && (
                    <ul className="space-y-1 pt-2 text-xs text-[#374151]">
                      {activeQ.options.map((opt: string, idx: number) => (
                        <li key={idx}>
                          {String.fromCharCode(65 + idx)}. {opt}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  <Label>Your answer</Label>
                  <Textarea
                    className="min-h-[140px]"
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    placeholder="Type your response as you would explain it to an interviewer..."
                  />
                </div>
                <Button onClick={evaluateAnswer} disabled={evaluating || !answer.trim()}>
                  {evaluating && <Loader2 className="h-4 w-4 animate-spin" />}
                  Evaluate my answer
                </Button>

                {evaluation && (
                  <div className="rounded-xl border border-emerald-200 bg-[#f2fbf7] p-4 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#111214]">Feedback summary</span>
                      <Badge variant="default" className="font-mono">{evaluation.score}/100</Badge>
                    </div>
                    {evaluation.strengths?.length > 0 && (
                      <div>
                        <p className="font-medium text-[#065f46] mb-1">Strengths</p>
                        <ul className="list-disc pl-4 space-y-0.5 text-[#374151]">
                          {evaluation.strengths.map((s: string) => <li key={s}>{s}</li>)}
                        </ul>
                      </div>
                    )}
                    {evaluation.gaps?.length > 0 && (
                      <div>
                        <p className="font-medium text-amber-800 mb-1">Areas to improve</p>
                        <ul className="list-disc pl-4 space-y-0.5 text-[#374151]">
                          {evaluation.gaps.map((g: string) => <li key={g}>{g}</li>)}
                        </ul>
                      </div>
                    )}
                    <div>
                      <p className="font-medium text-[#1f2937] mb-1">Improved outline</p>
                      <p className="text-[#374151] leading-relaxed">{evaluation.improvedAnswerOutline}</p>
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
