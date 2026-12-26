import crypto from "crypto";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { getAppUrl, isLinkedInOAuthConfigured } from "@/lib/env";

/**
 * Initiates official LinkedIn OpenID Connect (OIDC) OAuth 2.0 flow.
 * Strictly requests only authorized scopes: openid profile email.
 * Never requests passwords, cookies, or scraping access.
 */
export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;

  if (!isLinkedInOAuthConfigured()) {
    return NextResponse.redirect(
      `${getAppUrl()}/integrations?error=linkedin_oauth_not_configured`
    );
  }

  const state = crypto.randomBytes(16).toString("hex");
  const redirectUri =
    process.env.LINKEDIN_REDIRECT_URI ||
    `${getAppUrl()}/api/integrations/linkedin/callback`;

  const params = new URLSearchParams({
    response_type: "code",
    client_id: process.env.LINKEDIN_CLIENT_ID!,
    redirect_uri: redirectUri,
    state,
    scope: "openid profile email",
  });

  const res = NextResponse.redirect(
    `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`
  );
  res.cookies.set("li_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
    path: "/",
  });
  return res;
}
