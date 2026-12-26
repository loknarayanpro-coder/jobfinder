"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  Bot,
  Compass,
  RefreshCw,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/feedback";
import { formatRelativeDate } from "@/lib/utils";

interface AnalyticsData {
  kpis: {
    totalJobsDiscovered: number;
    recommendedJobs: number;
    applicationsSubmitted: number;
    interviewsScheduled: number;
    offersReceived: number;
    averageMatchScore: number;
    successRate: number;
  };
  charts: {
    applicationsOverTime: Array<{ date: string; count: number }>;
    applicationsByStatus: Array<{ status: string; count: number }>;
    matchesByCategory: Array<{ category: string; count: number; avgScore: number }>;
    conversionFunnel: Array<{ stage: string; count: number }>;
  };
  recentActivity: Array<{
    id: string;
    action: string;
    status: string;
    description: string;
    created_at: string;
  }>;
}

export default function DashboardPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/analytics");
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to load analytics.");
        return;
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const kpis = data?.kpis;

  return (
    <AppShell
      title="Overview"
      subtitle="Live metrics from your private Supabase workspace"
      actions={
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadData}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
          <Button size="sm" asChild>
            <Link href="/jobs">
              <Compass className="h-3.5 w-3.5" />
              Discover jobs
            </Link>
          </Button>
        </div>
      }
    >
      {error && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {loading
          ? Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-24 w-full" />
            ))
          : [
              { label: "Total jobs discovered", value: kpis?.totalJobsDiscovered ?? 0, sub: `${kpis?.recommendedJobs ?? 0} above threshold` },
              { label: "Applications submitted", value: kpis?.applicationsSubmitted ?? 0, sub: `${kpis?.successRate ?? 0}% progression rate` },
              { label: "Interviews scheduled", value: kpis?.interviewsScheduled ?? 0, sub: `${kpis?.offersReceived ?? 0} offers received` },
              { label: "Avg job match score", value: `${kpis?.averageMatchScore ?? 0}%`, sub: "Weighted across 8 criteria" },
            ].map((item) => (
              <Card key={item.label}>
                <CardContent className="p-5">
                  <p className="text-xs font-medium text-[#5b616b]">{item.label}</p>
                  <p className="mt-2 text-3xl font-semibold tracking-tight text-[#111214] font-mono">
                    {item.value}
                  </p>
                  <p className="mt-1 text-xs text-[#111214]0">{item.sub}</p>
                </CardContent>
              </Card>
            ))}
      </div>

      {/* Charts */}
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Applications over time</CardTitle>
            <CardDescription>Tracked activity over the last 14 days</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data?.charts.applicationsOverTime ?? []}>
                  <defs>
                    <linearGradient id="appFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="date" stroke="#71717a" fontSize={11} />
                  <YAxis stroke="#71717a" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      border: "1px solid #e5e7eb",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="count"
                    stroke="#10b981"
                    strokeWidth={2}
                    fill="url(#appFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Applications by status</CardTitle>
            <CardDescription>Live breakdown across your tracker stages</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : (data?.charts.applicationsByStatus.length ?? 0) === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-sm text-[#111214]0">
                <p>No applications tracked yet.</p>
                <Button variant="link" size="sm" asChild className="mt-1">
                  <Link href="/jobs">Browse discovered jobs</Link>
                </Button>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.charts.applicationsByStatus ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="status" stroke="#71717a" fontSize={10} />
                  <YAxis stroke="#71717a" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      border: "1px solid #e5e7eb",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="count" fill="#10b981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Job matches by source</CardTitle>
            <CardDescription>Indexed volume per permitted connector</CardDescription>
          </CardHeader>
          <CardContent className="h-60">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : (data?.charts.matchesByCategory.length ?? 0) === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-[#111214]0">
                Run a job sync from Discover Jobs to populate matches.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.charts.matchesByCategory ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="category" stroke="#71717a" fontSize={11} />
                  <YAxis stroke="#71717a" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      border: "1px solid #e5e7eb",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="count" fill="#38bdf8" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Interview conversion funnel</CardTitle>
            <CardDescription>Matched → Applied → Interview → Offer</CardDescription>
          </CardHeader>
          <CardContent className="h-60">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.charts.conversionFunnel ?? []} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis type="number" stroke="#71717a" fontSize={11} allowDecimals={false} />
                  <YAxis type="category" dataKey="stage" stroke="#5b616b" fontSize={11} width={75} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      border: "1px solid #e5e7eb",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="count" fill="#10b981" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity */}
      <Card className="mt-6">
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Recent agent activity</CardTitle>
            <CardDescription>Latest real events recorded for your account</CardDescription>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link href="/agent">
              <Bot className="h-3.5 w-3.5" />
              Open agent
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          {(data?.recentActivity.length ?? 0) === 0 ? (
            <p className="py-8 text-center text-sm text-[#111214]0">
              No activity yet. Complete onboarding and sync jobs to see live updates here.
            </p>
          ) : (
            <div className="divide-y divide-[#eceef2]">
              {data!.recentActivity.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-4 py-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          item.status === "success"
                            ? "default"
                            : item.status === "error"
                              ? "destructive"
                              : item.status === "paused"
                                ? "warning"
                                : "secondary"
                        }
                      >
                        {item.action}
                      </Badge>
                      <span className="text-xs text-[#111214]0">
                        {formatRelativeDate(item.created_at)}
                      </span>
                    </div>
                    <p className="text-sm text-[#374151]">{item.description}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}
