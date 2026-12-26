import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  Globe,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FaqAccordion, ModelAccordion } from "@/components/landing/landing-interactive";
import { isSupabaseConfigured } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { PlanLimits } from "@/types/database";

export const dynamic = "force-dynamic";

async function loadPlans(): Promise<PlanLimits[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from("plan_limits")
      .select("*")
      .order("price_inr_monthly", { ascending: true });
    return (data as PlanLimits[]) ?? [];
  } catch {
    return [];
  }
}

export default async function LandingPage() {
  const plans = await loadPlans();

  return (
    <div className="min-h-[100dvh] bg-white text-[#111214]">
      {/* HERO + NAVBAR ON MINT ATMOSPHERIC WASH */}
      <div className="hero-mint-gradient relative overflow-hidden">
        {/* Top Nav */}
        <header className="mx-auto flex h-20 max-w-7xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2 shrink-0">
            <span className="text-lg font-extrabold tracking-tight text-[#111214]">
              JOBHUNTER<sup className="ml-0.5 text-[10px] font-semibold">AI</sup>
            </span>
          </Link>

          <nav className="hidden items-center gap-8 text-sm font-medium text-[#2d333b] md:flex">
            <a href="#integrations" className="hover:text-[#0e1013] transition-colors">
              Integrations
            </a>
            <a href="#ai-model" className="hover:text-[#0e1013] transition-colors">
              AI Matching
            </a>
            <a href="#metrics" className="hover:text-[#0e1013] transition-colors">
              Capabilities
            </a>
            <a href="#faq" className="hover:text-[#0e1013] transition-colors">
              FAQ
            </a>
            <a href="#pricing" className="hover:text-[#0e1013] transition-colors">
              Pricing
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <Button variant="outline" size="sm" asChild className="border-white/70 bg-white/85 backdrop-blur-sm">
              <Link href="/login">Login</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/register">Join</Link>
            </Button>
          </div>
        </header>

        {/* Hero Split */}
        <section className="mx-auto grid max-w-7xl gap-10 px-6 pt-10 pb-0 lg:grid-cols-12 lg:items-end lg:pt-12">
          <div className="lg:col-span-6 pb-16 lg:pb-24 space-y-6">
            <h1 className="text-4xl font-semibold tracking-tight leading-[1.06] text-[#111214] sm:text-5xl lg:text-[56px]">
              Reimagine job hunting,
              <br />
              Simple solutions
            </h1>
            <p className="max-w-[44ch] text-base leading-relaxed text-[#4b5563]">
              Automatically discover real roles, score your verified qualifications,
              tailor truthful resumes, and track every application in one place.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button size="lg" asChild>
                <Link href="/register">Create Account</Link>
              </Button>
              <Button size="lg" variant="outline" asChild className="bg-white/90">
                <a href="#integrations">
                  Explore Workflow
                  <ArrowRight className="h-4 w-4" />
                </a>
              </Button>
            </div>

            <div className="pt-6 space-y-2">
              <div className="flex items-center -space-x-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[#0e1013] text-[10px] font-bold text-white">
                  GH
                </span>
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-[10px] font-bold text-white">
                  LV
                </span>
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[#374151] text-[10px] font-bold text-white">
                  RM
                </span>
              </div>
              <p className="text-2xl font-semibold tracking-tight text-[#111214]">
                8-Factor AI Matching
              </p>
              <p className="max-w-[34ch] text-xs leading-relaxed text-[#5b616b]">
                Transparent scoring across skills, experience, role relevance, education,
                projects, location, salary, and work mode.
              </p>
            </div>
          </div>

          {/* Right Phone Frame App Showcase */}
          <div className="lg:col-span-6 relative flex justify-center lg:justify-end">
            <div className="relative w-full max-w-[340px]">
              {/* Phone outer shell */}
              <div className="rounded-t-[44px] border-[10px] border-b-0 border-[#14161a] bg-white p-5 pb-12 shadow-2xl shadow-emerald-950/15">
                <div className="mx-auto mb-5 h-5 w-24 rounded-full bg-[#14161a]" />
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-[11px] font-medium text-[#6b7280]">
                      Match Readout
                    </p>
                    <p className="text-sm font-bold text-[#111214]">
                      Weighted Profile Fit
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-bold font-mono text-[#111214]">8</p>
                    <p className="text-[10px] text-emerald-700 font-medium">Criteria</p>
                  </div>
                </div>

                {/* Crisp minimalist line graphic */}
                <div className="mt-5 rounded-xl bg-[#f8faf9] border border-[#e5ece8] p-3">
                  <svg viewBox="0 0 260 72" className="w-full h-16" fill="none">
                    <path
                      d="M4 54 C 42 50, 62 32, 95 40 C 128 48, 152 16, 188 22 C 218 27, 238 14, 256 10"
                      stroke="#10b981"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M4 54 C 42 50, 62 32, 95 40 C 128 48, 152 16, 188 22 C 218 27, 238 14, 256 10 L256 70 L4 70 Z"
                      fill="url(#mintArea)"
                    />
                    <defs>
                      <linearGradient id="mintArea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
                        <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                  </svg>
                </div>

                {/* Pipeline list preview */}
                <div className="mt-5 space-y-2.5">
                  <p className="text-xs font-bold text-[#111214]">Application Pipeline</p>
                  {[
                    { name: "Greenhouse Feed", tag: "Public JSON", color: "bg-emerald-100 text-emerald-800" },
                    { name: "Lever Postings", tag: "Public JSON", color: "bg-slate-100 text-slate-700" },
                    { name: "Remotive & Arbeitnow", tag: "Remote API", color: "bg-emerald-100 text-emerald-800" },
                  ].map((item) => (
                    <div
                      key={item.name}
                      className="flex items-center justify-between rounded-xl border border-[#eceef2] bg-[#fafbfc] px-3 py-2.5"
                    >
                      <span className="text-xs font-semibold text-[#111214]">
                        {item.name}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${item.color}`}>
                        {item.tag}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Floating callout card left */}
              <div className="hidden sm:block absolute -left-16 bottom-28 w-44 rounded-2xl border border-[#e6e8ec] bg-white p-3.5 shadow-xl shadow-slate-900/8">
                <p className="text-[10px] font-medium text-[#6b7280]">Skills Weight</p>
                <p className="mt-1 text-lg font-bold font-mono text-[#111214]">30%</p>
                <div className="mt-2 h-1.5 rounded-full bg-[#eef0f3]">
                  <div className="h-full w-3/4 rounded-full bg-emerald-500" />
                </div>
              </div>

              {/* Floating callout card right */}
              <div className="hidden sm:block absolute -right-10 bottom-40 w-44 rounded-2xl border border-[#e6e8ec] bg-white p-3.5 shadow-xl shadow-slate-900/8">
                <p className="text-[10px] font-medium text-[#6b7280]">Ethical Policy</p>
                <p className="mt-1 text-sm font-bold text-[#111214]">No Scraping</p>
                <p className="mt-0.5 text-[10px] text-emerald-700 font-medium">
                  Authorized APIs only
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Notched white connector logo strip */}
        <div className="relative z-10 mx-auto max-w-5xl rounded-t-3xl bg-white px-6 py-7 shadow-[0_-10px_30px_rgba(16,24,40,0.03)]">
          <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-4 text-sm font-semibold tracking-tight text-[#1f2937] sm:justify-between">
            <span>Greenhouse</span>
            <span>Lever</span>
            <span>Remotive</span>
            <span>Arbeitnow</span>
            <span>Adzuna API</span>
            <span>Supabase RLS</span>
          </div>
        </div>
      </div>

      {/* SECTION 2: 3-COLUMN FEATURE CARDS (CENTER MINT WASH) */}
      <section id="integrations" className="mx-auto max-w-7xl px-6 py-24 space-y-14">
        <div className="mx-auto max-w-xl text-center">
          <h2 className="text-3xl font-semibold tracking-tight leading-tight text-[#111214] sm:text-4xl">
            Integrations to control your career and more
          </h2>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {/* Card 1: Cool gray */}
          <div className="rounded-3xl bg-[#f5f6f8] p-8 flex flex-col justify-between min-h-[280px]">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-sm text-[#111214]">
              <Zap className="h-5 w-5" />
            </div>
            <div className="space-y-3 pt-12">
              <h3 className="text-xl font-semibold tracking-tight text-[#111214]">
                Speed up your discovery
              </h3>
              <p className="text-sm leading-relaxed text-[#5b616b]">
                Sync permitted public job boards with canonical URL deduplication and
                automatic expiration checks through BullMQ workers.
              </p>
            </div>
          </div>

          {/* Card 2: Highlighted soft mint wash (exact reference treatment!) */}
          <div className="card-mint-tint rounded-3xl p-8 flex flex-col justify-between min-h-[280px]">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white/90 shadow-sm text-emerald-700">
              <Globe className="h-5 w-5" />
            </div>
            <div className="space-y-3 pt-12">
              <h3 className="text-xl font-semibold tracking-tight text-[#111214]">
                Verified Resume Studio
              </h3>
              <p className="text-sm leading-relaxed text-[#374151]">
                Upload PDF or DOCX, confirm extracted facts, tailor versions per role
                with strict provenance tracking, and export clean PDFs.
              </p>
            </div>
          </div>

          {/* Card 3: Cool gray */}
          <div className="rounded-3xl bg-[#f5f6f8] p-8 flex flex-col justify-between min-h-[280px]">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-sm text-emerald-700">
              <Compass className="h-5 w-5" />
            </div>
            <div className="space-y-3 pt-12">
              <h3 className="text-xl font-semibold tracking-tight text-[#111214]">
                Click Apply with Policy Safety
              </h3>
              <p className="text-sm leading-relaxed text-[#5b616b]">
                Automatic submission only when authorized, Approval Required by default,
                and seamless Assisted fallback on restricted platforms.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: AI MODEL ACCORDION + VISUAL DASHBOARD CARD */}
      <section id="ai-model" className="mx-auto max-w-7xl px-6 pb-24">
        <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5 space-y-6">
            <h2 className="text-3xl font-semibold tracking-tight leading-tight text-[#111214] sm:text-4xl">
              Check our Matching Engine built with AI
            </h2>
            <ModelAccordion />
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-3xl border border-[#e6e8ec] bg-[#f8f9fb] p-6 sm:p-8 shadow-[0_12px_40px_rgba(16,24,40,0.05)]">
              <div className="rounded-2xl border border-[#e6e8ec] bg-white p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#eceef2] pb-4">
                  <div>
                    <p className="text-xs font-medium text-[#6b7280]">Scoring Breakdown</p>
                    <p className="text-base font-bold text-[#111214]">
                      Configurable Match Weights
                    </p>
                  </div>
                  <Badge variant="default" className="font-mono">
                    Total 100%
                  </Badge>
                </div>

                <div className="grid gap-6 sm:grid-cols-2 sm:items-center">
                  {/* Semi-circle SVG gauge matching reference visual weight */}
                  <div className="flex flex-col items-center justify-center">
                    <svg viewBox="0 0 220 125" className="w-full max-w-[220px]">
                      <path
                        d="M 20 110 A 90 90 0 0 1 200 110"
                        fill="none"
                        stroke="#eef0f3"
                        strokeWidth="18"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 20 110 A 90 90 0 0 1 135 24"
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth="18"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 135 24 A 90 90 0 0 1 196 90"
                        fill="none"
                        stroke="#0e1013"
                        strokeWidth="18"
                        strokeLinecap="round"
                      />
                      <text
                        x="110"
                        y="86"
                        textAnchor="middle"
                        className="fill-[#111214] text-2xl font-bold font-mono"
                      >
                        100%
                      </text>
                      <text
                        x="110"
                        y="106"
                        textAnchor="middle"
                        className="fill-[#6b7280] text-[11px]"
                      >
                        Configurable Model
                      </text>
                    </svg>
                    <div className="mt-2 flex items-center gap-4 text-[11px] text-[#5b616b]">
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-amber-500" /> Skills & Exp
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#0e1013]" /> Role & Fit
                      </span>
                    </div>
                  </div>

                  {/* Clean horizontal bars */}
                  <div className="space-y-3">
                    {[
                      ["Technical skills", "30%"],
                      ["Experience", "20%"],
                      ["Job role relevance", "15%"],
                      ["Education & projects", "20%"],
                      ["Location, salary & type", "15%"],
                    ].map(([label, pct]) => (
                      <div key={label} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-[#374151]">{label}</span>
                          <span className="font-mono text-[#111214] font-semibold">{pct}</span>
                        </div>
                        <div className="h-2 rounded-full bg-[#f1f3f5]">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${parseInt(pct, 10) * 2.8}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4: METRICS + REAL EDITORIAL PORTRAIT (COOL GRAY BAND) */}
      <section id="metrics" className="bg-[#f4f5f7] py-20">
        <div className="mx-auto grid max-w-7xl gap-12 px-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5 space-y-9">
            {[
              {
                label: "PostgreSQL Tables with RLS",
                num: "22",
                desc: "Every user-owned table isolates resumes, preferences, applications, and agent history via Row Level Security.",
              },
              {
                label: "Application Tracker Stages",
                num: "10",
                desc: "Track roles from Discovered and Preparing through Awaiting Approval, Interview Scheduled, and Offer Received.",
              },
              {
                label: "Ethical Automation Modes",
                num: "03",
                desc: "Mode A Automatic (authorized APIs), Mode B Approval Required, and Mode C Assisted fallback everywhere else.",
              },
            ].map((stat) => (
              <div key={stat.label} className="space-y-1.5">
                <p className="text-xs font-medium text-[#5b616b]">{stat.label}</p>
                <p className="text-5xl font-semibold tracking-tight text-[#111214] font-mono">
                  {stat.num}
                </p>
                <p className="max-w-[38ch] text-xs leading-relaxed text-[#6b7280]">
                  {stat.desc}
                </p>
              </div>
            ))}
          </div>

          <div className="lg:col-span-7 relative flex justify-center lg:justify-end">
            <div className="relative w-full max-w-[460px]">
              <div className="overflow-hidden rounded-3xl bg-[#eaecf0] shadow-lg">
                <Image
                  src="/images/career-professional.jpg"
                  alt="Smiling software engineer reviewing job matches on smartphone"
                  width={460}
                  height={613}
                  sizes="(max-width: 1024px) 100vw, 460px"
                  className="aspect-[3/4] w-full object-cover object-top"
                />
              </div>

              {/* Floating breakdown card matching reference image */}
              <div className="absolute -bottom-6 left-4 right-4 sm:left-auto sm:right-6 sm:w-[320px] rounded-2xl border border-[#e6e8ec] bg-white p-4 shadow-xl shadow-slate-900/10 flex items-center gap-4">
                <svg viewBox="0 0 64 64" className="h-16 w-16 shrink-0">
                  <circle cx="32" cy="32" r="24" fill="none" stroke="#e5e7eb" strokeWidth="10" />
                  <circle
                    cx="32"
                    cy="32"
                    r="24"
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="10"
                    strokeDasharray="75 151"
                    strokeDashoffset="0"
                    transform="rotate(-90 32 32)"
                  />
                  <circle
                    cx="32"
                    cy="32"
                    r="24"
                    fill="none"
                    stroke="#0e1013"
                    strokeWidth="10"
                    strokeDasharray="45 151"
                    strokeDashoffset="-75"
                    transform="rotate(-90 32 32)"
                  />
                </svg>
                <div className="space-y-1 text-xs flex-1">
                  <p className="font-semibold text-[#111214]">Match Profile Mix</p>
                  <div className="flex justify-between text-[#5b616b]">
                    <span>Skills & Projects</span>
                    <span className="font-mono font-semibold text-[#111214]">40%</span>
                  </div>
                  <div className="flex justify-between text-[#5b616b]">
                    <span>Exp & Role Fit</span>
                    <span className="font-mono font-semibold text-[#111214]">35%</span>
                  </div>
                  <div className="flex justify-between text-[#5b616b]">
                    <span>Prefs & Education</span>
                    <span className="font-mono font-semibold text-[#111214]">25%</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 5: EDITORIAL FAQ */}
      <section id="faq" className="mx-auto max-w-7xl px-6 py-28">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between mb-12">
          <h2 className="max-w-md text-3xl font-semibold tracking-tight leading-tight text-[#111214] sm:text-4xl">
            Control every application and learn how it works
          </h2>
          <Button variant="outline" size="sm" asChild>
            <Link href="/register">
              Start Free
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>

        <div className="grid gap-12 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-4 relative">
            <div className="overflow-hidden rounded-3xl bg-[#f3f4f6] shadow-md">
              <Image
                src="/images/faq-team.jpg"
                alt="Engineers collaborating around laptop in bright modern office"
                width={480}
                height={360}
                sizes="(max-width: 1024px) 100vw, 400px"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
            <div className="absolute -bottom-5 right-4 rounded-2xl border border-[#e6e8ec] bg-white px-4 py-3 shadow-lg flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#dcf7eb] text-emerald-700">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#111214]">RLS Verified</p>
                <p className="text-[11px] text-[#6b7280]">Private user vault</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-8">
            <FaqAccordion />
          </div>
        </div>
      </section>

      {/* SECTION 6: PRICING (LIGHT BAND) */}
      <section id="pricing" className="bg-[#f4f5f7] py-20">
        <div className="mx-auto max-w-7xl px-6 space-y-10">
          <div className="mx-auto max-w-xl text-center space-y-2">
            <h2 className="text-3xl font-semibold tracking-tight text-[#111214]">
              Simple, transparent plans
            </h2>
            <p className="text-sm text-[#5b616b]">
              Loaded dynamically from PostgreSQL and verified server-side with Razorpay HMAC-SHA256 webhooks.
            </p>
          </div>

          {plans.length > 0 ? (
            <div className="grid gap-6 md:grid-cols-3">
              {plans.map((plan) => (
                <div
                  key={plan.plan_code}
                  className={`rounded-3xl p-7 flex flex-col justify-between space-y-6 ${
                    plan.plan_code === "pro"
                      ? "card-mint-tint border border-emerald-200 shadow-lg"
                      : "bg-white border border-[#e6e8ec]"
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-lg font-semibold text-[#111214]">
                        {plan.display_name}
                      </h3>
                      {plan.plan_code === "pro" && <Badge variant="default">Popular</Badge>}
                    </div>
                    <div className="text-3xl font-semibold tracking-tight text-[#111214] font-mono">
                      ₹{plan.price_inr_monthly.toLocaleString("en-IN")}
                      <span className="text-sm font-sans font-normal text-[#5b616b]">/mo</span>
                    </div>
                    <ul className="space-y-2.5 text-sm text-[#374151]">
                      {(plan.features ?? []).map((f) => (
                        <li key={f} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Button
                    variant={plan.plan_code === "pro" ? "default" : "outline"}
                    className="w-full"
                    asChild
                  >
                    <Link href="/register">Start with {plan.display_name}</Link>
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-3xl border border-[#e6e8ec] bg-white p-10 text-center space-y-3">
              <Sparkles className="mx-auto h-6 w-6 text-emerald-600" />
              <p className="text-sm font-medium text-[#111214]">
                Plans load live from your Supabase <code className="font-mono text-emerald-700">plan_limits</code> table.
              </p>
              <p className="text-xs text-[#6b7280]">
                Run <code className="font-mono">0001_initial_schema.sql</code>, <code className="font-mono">0002_rls_and_storage.sql</code>, and <code className="font-mono">seed.sql</code> in Supabase SQL Editor.
              </p>
              <Button size="sm" asChild className="mt-2">
                <Link href="/register">Create account</Link>
              </Button>
            </div>
          )}
        </div>
      </section>

      <footer className="border-t border-[#e5e7eb] bg-white py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 text-xs text-[#6b7280] sm:flex-row">
          <span className="font-semibold text-[#111214]">JOBHUNTER AI</span>
          <div className="flex items-center gap-6">
            <Link href="/login" className="hover:text-[#111214]">Sign in</Link>
            <Link href="/register" className="hover:text-[#111214]">Create account</Link>
            <Link href="/api/health" className="hover:text-[#111214]">System health</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
