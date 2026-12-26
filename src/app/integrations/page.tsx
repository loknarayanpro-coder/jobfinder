"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, CreditCard, ExternalLink, Plug, ShieldAlert, Unplug } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label } from "@/components/ui/controls";

export default function IntegrationsPage() {
  const [data, setData] = useState<any | null>(null);
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadIntegrations = async () => {
    const res = await fetch("/api/integrations");
    if (res.ok) {
      const json = await res.json();
      setData(json);
      const li = (json.integrations ?? []).find((i: any) => i.provider === "linkedin");
      if (li?.profile_url) setLinkedinUrl(li.profile_url);
    }
  };

  useEffect(() => {
    loadIntegrations();
  }, []);

  const saveLinkedinUrl = async () => {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/integrations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "linkedin", profile_url: linkedinUrl }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Could not save LinkedIn profile URL.");
      return;
    }
    setNotice("LinkedIn profile URL saved. Scraping and password collection are strictly disabled.");
    await loadIntegrations();
  };

  const disconnect = async (provider: string) => {
    await fetch("/api/integrations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, disconnect: true }),
    });
    setNotice(`Disconnected ${provider}.`);
    await loadIntegrations();
  };

  const startUpgrade = async (planCode: "pro" | "premium") => {
    setError(null);
    const res = await fetch("/api/billing/razorpay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planCode }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Payment initialization unavailable.");
      return;
    }
    setNotice(
      `Razorpay order ${json.orderId} created (₹${(json.amount / 100).toLocaleString("en-IN")}). Complete checkout using Razorpay Checkout.js.`
    );
  };

  const liIntegration = (data?.integrations ?? []).find((i: any) => i.provider === "linkedin");

  return (
    <AppShell
      title="Integrations & Billing"
      subtitle="Authorized OAuth connections, permitted job feeds, and subscription plan"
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

      {/* LinkedIn & Policy */}
      <div className="grid gap-5 lg:grid-cols-2 mb-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>LinkedIn (Official OAuth / Profile URL)</CardTitle>
              <Badge
                variant={
                  liIntegration?.connection_status === "connected" ? "default" : "warning"
                }
                className="capitalize"
              >
                {(liIntegration?.connection_status ?? "disconnected").replace(/_/g, " ")}
              </Badge>
            </div>
            <CardDescription>
              Uses only authorized OIDC OAuth (openid, profile, email) or manual profile URLs.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                AI Job Hunter never asks for LinkedIn passwords or session cookies, never scrapes private pages, and routes LinkedIn applications to Assisted mode.
              </span>
            </div>

            <div className="space-y-2">
              <Label htmlFor="liUrl">LinkedIn profile URL</Label>
              <div className="flex gap-2">
                <Input
                  id="liUrl"
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                  placeholder="https://www.linkedin.com/in/your-handle"
                />
                <Button onClick={saveLinkedinUrl}>Save</Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild>
                <a href="/api/integrations/linkedin/start">
                  <Plug className="h-3.5 w-3.5" />
                  Connect official OAuth
                  <ExternalLink className="h-3 w-3" />
                </a>
              </Button>
              {liIntegration?.connection_status !== "disconnected" && liIntegration && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => disconnect("linkedin")}
                >
                  <Unplug className="h-3.5 w-3.5" />
                  Disconnect
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Connected job discovery sources</CardTitle>
            <CardDescription>Live connector status across permitted APIs</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 max-h-72 overflow-y-auto">
            {(data?.sources ?? []).map((src: any) => (
              <div
                key={src.id}
                className="flex items-center justify-between rounded-lg border border-[#e5e7eb] bg-[#f8f9fb] p-3 text-xs"
              >
                <div>
                  <p className="font-medium text-[#111214]">{src.name}</p>
                  <p className="text-[#111214]0 capitalize">
                    {src.provider_type.replace("_", " ")} · {src.jobs_indexed_count} indexed
                  </p>
                </div>
                <Badge
                  variant={
                    src.status === "healthy"
                      ? "default"
                      : src.status === "requires_credentials"
                        ? "warning"
                        : "destructive"
                  }
                  className="capitalize"
                >
                  {src.status.replace(/_/g, " ")}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Subscription / Razorpay */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-emerald-700" />
            Subscription plan (Razorpay)
          </CardTitle>
          <CardDescription>
            Current plan:{" "}
            <strong className="text-[#111214] uppercase">
              {data?.subscription?.plan_code || "free"}
            </strong>
            . Limits are enforced server-side from PostgreSQL.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-3">
            {(data?.plans ?? []).map((plan: any) => {
              const isCurrent = (data?.subscription?.plan_code || "free") === plan.plan_code;
              return (
                <div
                  key={plan.plan_code}
                  className={`rounded-xl border p-5 flex flex-col justify-between space-y-4 ${
                    isCurrent
                      ? "border-emerald-300 bg-[#f2fbf7]"
                      : "border-[#e5e7eb] bg-[#f8f9fb]"
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="font-semibold text-[#111214]">{plan.display_name}</h4>
                      {isCurrent && <Badge variant="default">Current</Badge>}
                    </div>
                    <p className="text-2xl font-semibold font-mono text-[#111214]">
                      ₹{plan.price_inr_monthly.toLocaleString("en-IN")}
                      <span className="text-xs font-sans font-normal text-[#5b616b]">/mo</span>
                    </p>
                    <ul className="space-y-1.5 text-xs text-[#374151]">
                      {(plan.features ?? []).map((f: string) => (
                        <li key={f} className="flex items-start gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-700" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  {!isCurrent && plan.plan_code !== "free" && (
                    <Button
                      size="sm"
                      className="w-full"
                      onClick={() => startUpgrade(plan.plan_code)}
                    >
                      Upgrade to {plan.display_name}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </AppShell>
  );
}
