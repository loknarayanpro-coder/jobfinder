"use client";

import React, { useState } from "react";
import Link from "next/link";
import { BriefcaseBusiness, CheckCircle2, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/controls";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function RegisterPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: authErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: fullName.trim() },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
        },
      });
      if (authErr) {
        setError(authErr.message);
        return;
      }
      setVerificationSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setError(null);
    try {
      const supabase = createClient();
      const { error: authErr } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
        },
      });
      if (authErr) setError(authErr.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-up unavailable.");
    }
  };

  return (
    <div className="flex min-h-[100dvh] items-center justify-center hero-mint-gradient px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <Link href="/" className="flex items-center justify-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0e1013] text-white">
            <BriefcaseBusiness className="h-4 w-4" />
          </div>
          <span className="text-base font-bold tracking-tight text-[#111214]">
            AI Job Hunter
          </span>
        </Link>

        <Card className="shadow-xl shadow-emerald-950/5">
          <CardHeader>
            <CardTitle>Create your private workspace</CardTitle>
            <CardDescription>
              Every user gets an isolated profile, resume vault, AI agent, and application history.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {verificationSent ? (
              <div className="space-y-4 rounded-xl border border-emerald-200 bg-[#eefaf4] p-4 text-sm text-[#065f46]">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Verification email sent
                </div>
                <p className="text-xs leading-relaxed text-[#374151]">
                  We sent a confirmation link to <strong>{email}</strong>. Click it to verify
                  your account and launch guided onboarding.
                </p>
                <Button variant="outline" size="sm" asChild className="w-full">
                  <Link href="/login">Return to sign in</Link>
                </Button>
              </div>
            ) : (
              <>
                {error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    {error}
                  </div>
                )}

                <form onSubmit={handleRegister} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="fullName">Full name</Label>
                    <Input
                      id="fullName"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Your full name"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="password">Password (min 8 chars)</Label>
                    <Input
                      id="password"
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a strong password"
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={loading}>
                    {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                    Create account
                  </Button>
                </form>

                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={handleGoogleSignUp}
                >
                  Continue with Google
                </Button>

                <p className="text-center text-xs text-[#5b616b]">
                  Already have an account?{" "}
                  <Link href="/login" className="font-medium text-[#111214] underline underline-offset-2">
                    Sign in
                  </Link>
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
