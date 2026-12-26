"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  KanbanSquare,
  Table as TableIcon,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/controls";
import {
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUS_ORDER,
  type ApplicationStatus,
} from "@/types/database";
import { formatRelativeDate } from "@/lib/utils";

interface ApplicationRow {
  id: string;
  job_id: string;
  status: ApplicationStatus;
  application_mode: string;
  submitted_at: string | null;
  application_url: string | null;
  notes: string;
  match_score: number | null;
  updated_at: string;
  jobs: {
    title: string;
    company: string;
    location: string;
    source: string;
    application_url: string;
  } | null;
  resumes: { title: string; version: number } | null;
  cover_letters: { title: string; tone: string } | null;
}

export default function ApplicationsPage() {
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [view, setView] = useState<"kanban" | "table">("kanban");
  const [loading, setLoading] = useState(true);

  const loadApplications = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/applications");
      if (res.ok) {
        const json = await res.json();
        setApplications(json.applications ?? []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadApplications();
  }, []);

  const updateStatus = async (id: string, status: ApplicationStatus) => {
    const res = await fetch(`/api/applications/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setApplications((prev) =>
        prev.map((a) => (a.id === id ? { ...a, status } : a))
      );
    }
  };

  const approveApplication = async (id: string) => {
    const res = await fetch(`/api/applications/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approveSubmission: true }),
    });
    if (res.ok) {
      await loadApplications();
    }
  };

  const deleteApp = async (id: string) => {
    const res = await fetch(`/api/applications/${id}`, { method: "DELETE" });
    if (res.ok) {
      setApplications((prev) => prev.filter((a) => a.id !== id));
    }
  };

  return (
    <AppShell
      title="My Applications"
      subtitle="Full Kanban & Table lifecycle tracking across all 10 stages"
      actions={
        <div className="flex rounded-lg border border-[#e5e7eb] p-0.5 bg-[#f5f6f8]">
          <button
            type="button"
            onClick={() => setView("kanban")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
              view === "kanban" ? "bg-[#e5e7eb] text-[#111214]" : "text-[#5b616b]"
            }`}
          >
            <KanbanSquare className="h-3.5 w-3.5" /> Kanban
          </button>
          <button
            type="button"
            onClick={() => setView("table")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
              view === "table" ? "bg-[#e5e7eb] text-[#111214]" : "text-[#5b616b]"
            }`}
          >
            <TableIcon className="h-3.5 w-3.5" /> Table
          </button>
        </div>
      }
    >
      {loading ? (
        <p className="py-12 text-center text-sm text-[#111214]0">Loading applications...</p>
      ) : applications.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center text-sm text-[#5b616b]">
            No applications tracked yet. Prepare an application from Discover Jobs to track it here.
          </CardContent>
        </Card>
      ) : view === "kanban" ? (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {APPLICATION_STATUS_ORDER.map((status) => {
            const items = applications.filter((a) => a.status === status);
            return (
              <div
                key={status}
                className="w-72 shrink-0 rounded-xl border border-[#e5e7eb] bg-[#eef0f3] p-3 space-y-3"
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-[#1f2937]">
                    {APPLICATION_STATUS_LABELS[status]}
                  </span>
                  <Badge variant="secondary" className="font-mono">
                    {items.length}
                  </Badge>
                </div>

                <div className="space-y-2.5">
                  {items.map((app) => (
                    <div
                      key={app.id}
                      className="rounded-lg border border-[#e5e7eb] bg-white p-3 space-y-2.5"
                    >
                      <div>
                        <p className="text-sm font-medium text-[#111214] leading-snug">
                          {app.jobs?.title ?? "Untitled role"}
                        </p>
                        <p className="text-xs text-[#5b616b]">
                          {app.jobs?.company} · {app.jobs?.location}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {app.match_score !== null && (
                          <Badge variant="default" className="font-mono">
                            {app.match_score}%
                          </Badge>
                        )}
                        <Badge variant="outline" className="capitalize">
                          {app.application_mode.replace("_", " ")}
                        </Badge>
                      </div>
                      {app.status === "awaiting_approval" && (
                        <Button
                          size="sm"
                          className="w-full"
                          onClick={() => approveApplication(app.id)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve & mark applied
                        </Button>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#eef0f3]">
                        <Select
                          className="h-7 text-[11px]"
                          value={app.status}
                          onChange={(e) =>
                            updateStatus(app.id, e.target.value as ApplicationStatus)
                          }
                        >
                          {APPLICATION_STATUS_ORDER.map((s) => (
                            <option key={s} value={s}>
                              {APPLICATION_STATUS_LABELS[s]}
                            </option>
                          ))}
                        </Select>
                        {app.application_url && (
                          <a
                            href={app.application_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#5b616b] hover:text-emerald-700"
                            title="Open official application URL"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#e5e7eb] text-[#5b616b]">
                <tr>
                  <th className="p-3.5 font-medium">Role</th>
                  <th className="p-3.5 font-medium">Company</th>
                  <th className="p-3.5 font-medium">Match</th>
                  <th className="p-3.5 font-medium">Mode</th>
                  <th className="p-3.5 font-medium">Status</th>
                  <th className="p-3.5 font-medium">Updated</th>
                  <th className="p-3.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceef2]">
                {applications.map((app) => (
                  <tr key={app.id} className="hover:bg-[#f8f9fb]">
                    <td className="p-3.5 font-medium text-[#111214]">{app.jobs?.title}</td>
                    <td className="p-3.5 text-[#374151]">{app.jobs?.company}</td>
                    <td className="p-3.5 font-mono text-emerald-700">
                      {app.match_score !== null ? `${app.match_score}%` : "—"}
                    </td>
                    <td className="p-3.5 capitalize text-[#5b616b]">
                      {app.application_mode.replace("_", " ")}
                    </td>
                    <td className="p-3.5">
                      <Select
                        className="h-7 w-40 text-xs"
                        value={app.status}
                        onChange={(e) =>
                          updateStatus(app.id, e.target.value as ApplicationStatus)
                        }
                      >
                        {APPLICATION_STATUS_ORDER.map((s) => (
                          <option key={s} value={s}>
                            {APPLICATION_STATUS_LABELS[s]}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td className="p-3.5 text-[#111214]0">
                      {formatRelativeDate(app.updated_at)}
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        {app.application_url && (
                          <a
                            href={app.application_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#5b616b] hover:text-emerald-700"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteApp(app.id)}
                          className="text-[#111214]0 hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </AppShell>
  );
}
