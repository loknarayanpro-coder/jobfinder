"use client";

import React, { useEffect, useState } from "react";
import {
  Bot,
  Loader2,
  PauseCircle,
  PlayCircle,
  Send,
  SlidersHorizontal,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select, Textarea } from "@/components/ui/controls";
import { formatRelativeDate } from "@/lib/utils";

const EXAMPLE_PROMPTS = [
  "Find 10 Java developer jobs in Chennai",
  "Find remote software engineer positions",
  "Show me the applications I submitted this week",
  "Apply to suitable jobs that meet my conditions",
];

export default function AgentPage() {
  const [settings, setSettings] = useState<any>({
    enabled: true,
    paused: false,
    search_frequency: "daily",
    max_applications_daily: 5,
    auto_apply_mode: "approval_required",
    minimum_match_score: 65,
    career_goals: "",
  });
  const [logs, setLogs] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAgent = async () => {
    const res = await fetch("/api/agent/settings");
    if (res.ok) {
      const json = await res.json();
      if (json.settings) setSettings(json.settings);
      setLogs(json.logs ?? []);
      setMessages(json.messages ?? []);
    }
  };

  useEffect(() => {
    loadAgent();
  }, []);

  const togglePause = async () => {
    const nextPaused = !settings.paused;
    const res = await fetch("/api/agent/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paused: nextPaused }),
    });
    if (res.ok) {
      const json = await res.json();
      setSettings(json.settings);
      await loadAgent();
    }
  };

  const saveSettings = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/agent/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: settings.enabled,
          paused: settings.paused,
          search_frequency: settings.search_frequency,
          max_applications_daily: Number(settings.max_applications_daily),
          auto_apply_mode: settings.auto_apply_mode,
          minimum_match_score: Number(settings.minimum_match_score),
          career_goals: settings.career_goals || "",
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j.error || "Failed to save settings.");
      }
    } finally {
      setSaving(false);
    }
  };

  const sendMessage = async (text?: string) => {
    const msg = (text ?? input).trim();
    if (!msg) return;
    setSending(true);
    setError(null);
    setInput("");
    setMessages((prev) => [...prev, { id: `tmp-${Date.now()}`, role: "user", content: msg }]);
    try {
      const res = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: msg }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Agent request failed.");
        return;
      }
      await loadAgent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setSending(false);
    }
  };

  return (
    <AppShell
      title="Personal AI Job Agent"
      subtitle="Isolated agent operating strictly for your account"
      actions={
        <Button
          variant={settings.paused ? "default" : "destructive"}
          size="sm"
          onClick={togglePause}
        >
          {settings.paused ? (
            <>
              <PlayCircle className="h-4 w-4" /> Resume agent
            </>
          ) : (
            <>
              <PauseCircle className="h-4 w-4" /> Pause agent
            </>
          )}
        </Button>
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Conversational Console */}
        <Card className="lg:col-span-8 flex flex-col min-h-[560px]">
          <CardHeader className="border-b border-[#e5e7eb] pb-4 flex flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#dcf7eb] border border-emerald-200 text-emerald-700">
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <CardTitle>Assistant console</CardTitle>
                <CardDescription>
                  Commands query your real indexed jobs, matches, and tracker
                </CardDescription>
              </div>
            </div>
            <Badge variant={settings.paused ? "warning" : "default"}>
              {settings.paused ? "Paused" : "Active"}
            </Badge>
          </CardHeader>

          <CardContent className="flex-1 flex flex-col justify-between p-4 gap-4">
            <div className="flex-1 space-y-3 overflow-y-auto max-h-[380px] pr-1">
              {messages.length === 0 ? (
                <div className="py-10 text-center space-y-4">
                  <p className="text-sm text-[#5b616b]">
                    Ask your personal AI agent to search roles, review weekly applications, or check eligibility.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {EXAMPLE_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => sendMessage(prompt)}
                        className="rounded-lg border border-[#e5e7eb] bg-[#f5f6f8] px-3 py-1.5 text-xs text-[#374151] hover:border-emerald-300 hover:text-[#065f46] transition-colors"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-3 text-sm ${
                      m.role === "user"
                        ? "ml-auto max-w-[82%] border-emerald-200 bg-[#eefaf4] text-[#111214]"
                        : "mr-auto max-w-[90%] border-[#e5e7eb] bg-[#f8f9fb] text-[#1f2937]"
                    }`}
                  >
                    <p className="leading-relaxed">{m.content}</p>
                    {m.action_result?.jobs?.length > 0 && (
                      <div className="mt-3 space-y-1.5">
                        {m.action_result.jobs.slice(0, 6).map((j: any) => (
                          <div
                            key={j.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[#eef0f3] bg-white px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-medium text-[#111214]">{j.title}</span>
                              <span className="text-[#111214]0"> · {j.company} · {j.location}</span>
                            </div>
                            {j.match_score !== null && (
                              <Badge variant="default" className="font-mono shrink-0">
                                {j.match_score}%
                              </Badge>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    {m.action_result?.applications?.length > 0 && (
                      <div className="mt-3 space-y-1.5">
                        {m.action_result.applications.map((a: any) => (
                          <div
                            key={a.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[#eef0f3] bg-white px-3 py-2 text-xs"
                          >
                            <span>
                              {a.jobs?.title} · {a.jobs?.company}
                            </span>
                            <Badge variant="info" className="capitalize">
                              {String(a.status).replace("_", " ")}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="flex items-center gap-2 pt-3 border-t border-[#e5e7eb]"
            >
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask e.g. 'Find remote software engineer positions'..."
                disabled={sending}
              />
              <Button type="submit" disabled={sending || !input.trim()}>
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Send
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Controls & Activity */}
        <div className="lg:col-span-4 space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-emerald-700" />
                Agent configuration
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label>Search frequency</Label>
                <Select
                  value={settings.search_frequency}
                  onChange={(e) => setSettings({ ...settings, search_frequency: e.target.value })}
                >
                  <option value="hourly">Hourly</option>
                  <option value="every_6h">Every 6 hours</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Application mode policy</Label>
                <Select
                  value={settings.auto_apply_mode}
                  onChange={(e) => setSettings({ ...settings, auto_apply_mode: e.target.value })}
                >
                  <option value="approval_required">Mode B — Approval required</option>
                  <option value="assisted">Mode C — Assisted only</option>
                  <option value="automatic">Mode A — Automatic (authorized APIs)</option>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Max apps / day</Label>
                  <Input
                    type="number"
                    min="0"
                    max="50"
                    value={settings.max_applications_daily}
                    onChange={(e) =>
                      setSettings({ ...settings, max_applications_daily: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Min match score</Label>
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    value={settings.minimum_match_score}
                    onChange={(e) =>
                      setSettings({ ...settings, minimum_match_score: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Career goals</Label>
                <Textarea
                  className="min-h-[72px]"
                  value={settings.career_goals || ""}
                  onChange={(e) => setSettings({ ...settings, career_goals: e.target.value })}
                  placeholder="Target backend Java/Spring roles in Chennai or remote..."
                />
              </div>
              <Button className="w-full" onClick={saveSettings} disabled={saving}>
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save configuration
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Activity logs</CardTitle>
            </CardHeader>
            <CardContent className="max-h-64 space-y-2.5 overflow-y-auto">
              {logs.length === 0 ? (
                <p className="text-xs text-[#111214]0">No agent events logged yet.</p>
              ) : (
                logs.map((l) => (
                  <div key={l.id} className="rounded-lg border border-[#eef0f3] bg-[#f8f9fb] p-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <Badge variant={l.status === "paused" ? "warning" : l.status === "error" ? "destructive" : "secondary"}>
                        {l.action}
                      </Badge>
                      <span className="text-[#111214]0">{formatRelativeDate(l.created_at)}</span>
                    </div>
                    <p className="text-[#374151] leading-relaxed">{l.description}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
