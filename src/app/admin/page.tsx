"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export default function AdminPage() {
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = async () => {
    setError(null);
    const res = await fetch("/api/admin/overview");
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Administrator access required.");
      return;
    }
    setData(json);
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const toggleSuspend = async (userId: string, currentlySuspended: boolean) => {
    await fetch("/api/admin/overview", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "toggle_suspend",
        userId,
        suspend: !currentlySuspended,
      }),
    });
    await loadOverview();
  };

  const triggerSourceSync = async (id: string) => {
    await fetch("/api/admin/sources", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "sync", id }),
    });
    await loadOverview();
  };

  return (
    <AppShell
      title="Admin Dashboard"
      subtitle="System health, users, job sources & worker telemetry (no access to private resumes)"
      actions={
        <Button variant="outline" size="sm" onClick={loadOverview}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
      }
    >
      {error && (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 mb-6">
            {[
              ["Total users", data.metrics.totalUsers],
              ["Active users", data.metrics.activeUsers],
              ["Active jobs indexed", data.metrics.jobsIndexed],
              ["Applications processed", data.metrics.applicationsProcessed],
              ["AI requests today", data.metrics.aiRequestsToday],
              ["Failed worker jobs", data.metrics.failedBackgroundJobs],
            ].map(([label, val]) => (
              <Card key={String(label)}>
                <CardContent className="p-5">
                  <p className="text-xs text-[#5b616b]">{label}</p>
                  <p className="mt-2 text-2xl font-semibold font-mono text-[#111214]">{val}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-2 mb-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" />
                  User directory (metadata only)
                </CardTitle>
                <CardDescription>Private resumes & cover letters remain isolated via RLS</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#e5e7eb] text-[#5b616b]">
                    <tr>
                      <th className="py-2">Email</th>
                      <th className="py-2">Plan</th>
                      <th className="py-2">Status</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eceef2]">
                    {(data.users ?? []).map((u: any) => (
                      <tr key={u.user_id}>
                        <td className="py-2.5 text-[#1f2937]">{u.email}</td>
                        <td className="py-2.5 uppercase font-mono">{u.plan_code || "free"}</td>
                        <td className="py-2.5">
                          <Badge variant={u.is_suspended ? "destructive" : "default"}>
                            {u.is_suspended ? "Suspended" : "Active"}
                          </Badge>
                        </td>
                        <td className="py-2.5 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => toggleSuspend(u.user_id, u.is_suspended)}
                          >
                            {u.is_suspended ? "Unsuspend" : "Suspend"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Job source connectors</CardTitle>
                <CardDescription>Trigger manual syncs or inspect feed health</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 max-h-80 overflow-y-auto">
                {(data.sources ?? []).map((s: any) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#e5e7eb] bg-[#f8f9fb] p-3 text-xs"
                  >
                    <div>
                      <p className="font-medium text-[#111214]">{s.name}</p>
                      <p className="text-[#111214]0">
                        {s.jobs_indexed_count} jobs · {s.status}
                      </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => triggerSourceSync(s.id)}>
                      Sync
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Background worker telemetry</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#e5e7eb] text-[#5b616b]">
                  <tr>
                    <th className="py-2">Queue</th>
                    <th className="py-2">Job</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Duration</th>
                    <th className="py-2">Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eceef2]">
                  {(data.workerRuns ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[#111214]0">
                        No worker runs recorded yet. Start worker via <code className="font-mono">npm run worker:dev</code>.
                      </td>
                    </tr>
                  ) : (
                    data.workerRuns.map((r: any) => (
                      <tr key={r.id}>
                        <td className="py-2 font-mono text-[#374151]">{r.queue_name}</td>
                        <td className="py-2 text-[#1f2937]">{r.job_name}</td>
                        <td className="py-2">
                          <Badge
                            variant={
                              r.status === "completed"
                                ? "default"
                                : r.status === "failed" || r.status === "dead_letter"
                                  ? "destructive"
                                  : "secondary"
                            }
                          >
                            {r.status}
                          </Badge>
                        </td>
                        <td className="py-2 font-mono text-[#5b616b]">
                          {r.duration_ms != null ? `${r.duration_ms}ms` : "—"}
                        </td>
                        <td className="py-2 text-red-700 truncate max-w-[260px]">
                          {r.error_message || "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}
    </AppShell>
  );
}
