"use client";

import React, { useEffect, useState } from "react";
import { Download, Loader2, Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/controls";
import { Switch } from "@/components/ui/feedback";
import { DEFAULT_MATCHING_WEIGHTS, type MatchingWeights } from "@/types/database";

export default function SettingsPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [education, setEducation] = useState("");
  const [skillsText, setSkillsText] = useState("");
  const [targetRolesText, setTargetRolesText] = useState("");
  const [locationsText, setLocationsText] = useState("");
  const [excludedText, setExcludedText] = useState("");
  const [minScore, setMinScore] = useState("60");
  const [minSalary, setMinSalary] = useState("");
  const [weights, setWeights] = useState<MatchingWeights>(DEFAULT_MATCHING_WEIGHTS);
  const [notifPrefs, setNotifPrefs] = useState({
    email_new_matches: true,
    email_application_updates: true,
    email_interview_reminders: true,
    email_agent_failures: true,
    email_weekly_report: true,
    in_app_enabled: true,
  });
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.profile) {
          setFullName(d.profile.full_name || "");
          setPhone(d.profile.phone || "");
          setEducation(d.profile.education || "");
        }
        if (Array.isArray(d?.skills)) setSkillsText(d.skills.join(", "));
        if (d?.preferences) {
          setTargetRolesText((d.preferences.target_roles ?? []).join(", "));
          setLocationsText((d.preferences.locations ?? []).join(", "));
          setExcludedText((d.preferences.excluded_companies ?? []).join(", "));
          setMinScore(String(d.preferences.minimum_match_score ?? 60));
          setMinSalary(d.preferences.min_salary ? String(d.preferences.min_salary) : "");
          if (d.preferences.matching_weights) setWeights(d.preferences.matching_weights);
          if (d.preferences.notification_preferences) {
            setNotifPrefs(d.preferences.notification_preferences);
          }
        }
      });
  }, []);

  const weightSum = Object.values(weights).reduce((a, b) => a + Number(b), 0);

  const handleSave = async () => {
    if (Math.abs(weightSum - 100) > 1) {
      setError(`Matching weights must total 100% (currently ${weightSum}%).`);
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const [pRes, prefRes] = await Promise.all([
        fetch("/api/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            full_name: fullName.trim() || "Candidate",
            phone: phone.trim() || null,
            education: education.trim() || null,
            skills: skillsText.split(",").map((s) => s.trim()).filter(Boolean),
          }),
        }),
        fetch("/api/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            target_roles: targetRolesText.split(",").map((s) => s.trim()).filter(Boolean),
            locations: locationsText.split(",").map((s) => s.trim()).filter(Boolean),
            excluded_companies: excludedText.split(",").map((s) => s.trim()).filter(Boolean),
            minimum_match_score: Number(minScore),
            min_salary: minSalary ? parseInt(minSalary, 10) : null,
            matching_weights: weights,
            notification_preferences: notifPrefs,
          }),
        }),
      ]);
      if (!pRes.ok || !prefRes.ok) {
        setError("Failed to update settings. Please check input values.");
        return;
      }
      setNotice("Settings saved successfully.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    const res = await fetch("/api/account/delete", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: deleteConfirm }),
    });
    if (res.ok) {
      router.push("/");
    } else {
      const j = await res.json().catch(() => ({}));
      setError(j.error || "Account deletion failed.");
    }
  };

  return (
    <AppShell
      title="Settings"
      subtitle="Profile, matching weights, notification preferences & privacy controls"
      actions={
        <Button size="sm" onClick={handleSave} disabled={saving}>
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save changes
        </Button>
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

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Profile & preferences</CardTitle>
            <CardDescription>Used for matching and verified form drafts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Full name</Label>
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Education</Label>
              <Input value={education} onChange={(e) => setEducation(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Verified skills (comma-separated)</Label>
              <Input value={skillsText} onChange={(e) => setSkillsText(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Target roles</Label>
              <Input value={targetRolesText} onChange={(e) => setTargetRolesText(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Preferred locations</Label>
                <Input value={locationsText} onChange={(e) => setLocationsText(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Excluded companies</Label>
                <Input value={excludedText} onChange={(e) => setExcludedText(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Minimum match score</Label>
                <Input type="number" min="0" max="100" value={minScore} onChange={(e) => setMinScore(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Min annual salary (INR)</Label>
                <Input type="number" value={minSalary} onChange={(e) => setMinSalary(e.target.value)} />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Configurable matching weights</CardTitle>
              <span className={`font-mono text-xs ${Math.abs(weightSum - 100) <= 1 ? "text-emerald-700" : "text-red-400"}`}>
                Total: {weightSum}%
              </span>
            </div>
            <CardDescription>Must sum to 100%</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            {(Object.keys(DEFAULT_MATCHING_WEIGHTS) as Array<keyof MatchingWeights>).map((key) => (
              <div key={key} className="space-y-1.5">
                <Label className="capitalize">{key.replace(/([A-Z])/g, " $1")}</Label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={weights[key]}
                  onChange={(e) =>
                    setWeights((prev) => ({
                      ...prev,
                      [key]: Number(e.target.value) || 0,
                    }))
                  }
                />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Notification preferences</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {(
              [
                ["email_new_matches", "Email alerts for high-scoring matches"],
                ["email_application_updates", "Application submission & status emails"],
                ["email_interview_reminders", "Interview reminders"],
                ["email_agent_failures", "Agent error notifications"],
                ["email_weekly_report", "Weekly career progress report"],
                ["in_app_enabled", "In-app notifications"],
              ] as const
            ).map(([k, label]) => (
              <div key={k} className="flex items-center justify-between text-sm">
                <span className="text-[#374151]">{label}</span>
                <Switch
                  checked={notifPrefs[k]}
                  onCheckedChange={(v) => setNotifPrefs((p) => ({ ...p, [k]: v }))}
                />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="border-red-200">
          <CardHeader>
            <CardTitle>Privacy, export & account deletion</CardTitle>
            <CardDescription>Download all your records or permanently delete your account</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button variant="outline" asChild>
              <a href="/api/account/export">
                <Download className="h-4 w-4" /> Export my data (JSON)
              </a>
            </Button>

            <div className="space-y-2 border-t border-[#e5e7eb] pt-4">
              <Label>Type DELETE_MY_ACCOUNT to permanently delete</Label>
              <div className="flex gap-2">
                <Input
                  value={deleteConfirm}
                  onChange={(e) => setDeleteConfirm(e.target.value)}
                  placeholder="DELETE_MY_ACCOUNT"
                />
                <Button
                  variant="destructive"
                  disabled={deleteConfirm !== "DELETE_MY_ACCOUNT"}
                  onClick={handleDeleteAccount}
                >
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
