"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

const MODEL_ITEMS = [
  {
    title: "AI built on verified facts only",
    body: "Every tailored resume bullet, cover letter paragraph, and form answer traces directly back to your confirmed profile facts. Missing skills are flagged — never invented.",
  },
  {
    title: "Zero cost until you decide to scale",
    body: "Start free with real public job discovery across Greenhouse, Lever, Remotive, and Arbeitnow, deterministic 8-factor match scoring, and assisted tracking.",
  },
  {
    title: "Safe, authorized and private",
    body: "Row Level Security isolates every user's resumes and agent. No LinkedIn passwords, no session cookies, no scraping, and no CAPTCHA bypassing.",
  },
];

const FAQ_ITEMS = [
  {
    num: "01.",
    q: "How does AI Job Hunter find real job openings?",
    a: "It connects to officially permitted public job APIs (Greenhouse, Lever, Remotive, Arbeitnow) and credential-gated partner feeds (Adzuna, official LinkedIn/Indeed APIs), deduplicating listings by canonical URL and normalized company/title/location keys.",
  },
  {
    num: "02.",
    q: "Does the AI auto-apply on LinkedIn using my password?",
    a: "Never. We strictly refuse password collection, session cookies, and unauthorized scraping. LinkedIn uses official OIDC OAuth for identity or manual profile URLs, and routes LinkedIn applications to Assisted mode.",
  },
  {
    num: "03.",
    q: "Can I customize how match scores are calculated?",
    a: "Yes. Adjust the 8 weights inside Settings (Skills 30%, Experience 20%, Role 15%, Education 10%, Projects 10%, Location 5%, Salary 5%, Employment Type 5%) totaling 100%, with optional OpenAI vector similarity blending.",
  },
  {
    num: "04.",
    q: "Will the resume tailor invent skills I do not have?",
    a: "No. Our backend post-filters every tailored skill and project against your verified profile records, placing unmatched job keywords under a separate Missing Keywords notice.",
  },
  {
    num: "05.",
    q: "How are sensitive application questions handled?",
    a: "Legal work authorization, visa sponsorship, background-check consent, and demographic fields are always left blank and flagged for explicit user confirmation.",
  },
];

export function ModelAccordion() {
  const [openIdx, setOpenIdx] = useState(0);

  return (
    <div className="divide-y divide-[#e5e7eb] border-y border-[#e5e7eb]">
      {MODEL_ITEMS.map((item, idx) => {
        const isOpen = openIdx === idx;
        return (
          <div key={item.title} className="py-4">
            <button
              type="button"
              onClick={() => setOpenIdx(isOpen ? -1 : idx)}
              className="flex w-full items-center justify-between gap-4 text-left"
            >
              <span className="text-sm font-semibold text-[#111214]">
                {item.title}
              </span>
              {isOpen ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-[#111214]" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-[#6b7280]" />
              )}
            </button>
            {isOpen && (
              <p className="mt-2.5 text-sm leading-relaxed text-[#5b616b]">
                {item.body}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function FaqAccordion() {
  const [openIdx, setOpenIdx] = useState(0);

  return (
    <div className="divide-y divide-[#e5e7eb] border-t border-[#e5e7eb]">
      {FAQ_ITEMS.map((item, idx) => {
        const isOpen = openIdx === idx;
        return (
          <div key={item.num} className="py-5">
            <button
              type="button"
              onClick={() => setOpenIdx(isOpen ? -1 : idx)}
              className="flex w-full items-start gap-5 text-left"
            >
              <span
                className={`font-mono text-sm font-medium shrink-0 ${
                  isOpen ? "text-[#111214]" : "text-[#9ca3af]"
                }`}
              >
                {item.num}
              </span>
              <div className="flex-1 min-w-0">
                <span
                  className={`text-sm font-semibold ${
                    isOpen ? "text-[#111214]" : "text-[#5b616b]"
                  }`}
                >
                  {item.q}
                </span>
                {isOpen && (
                  <p className="mt-2 text-sm leading-relaxed text-[#5b616b]">
                    {item.a}
                  </p>
                )}
              </div>
            </button>
          </div>
        );
      })}
    </div>
  );
}
