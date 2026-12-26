import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { getAppUrl, isLinkedInOAuthConfigured } from "@/lib/env";
import { encryptSecret } from "@/lib/security/encryption";
import { dbQuery } from "@/lib/db/pool";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return NextResponse.redirect(`${getAppUrl()}/login`);
  const { user } = auth.ctx;

  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const cookieStore = await cookies();
  const savedState = cookieStore.get("li_oauth_state")?.value;

  if (!code || !state || !savedState || state !== savedState || !isLinkedInOAuthConfigured()) {
    return NextResponse.redirect(`${getAppUrl()}/integrations?error=linkedin_state_invalid`);
  }

  const redirectUri = process.env.LINKEDIN_REDIRECT_URI || `${getAppUrl()}/api/integrations/linkedin/callback`;
  const tokenRes = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: process.env.LINKEDIN_CLIENT_ID!,
      client_secret: process.env.LINKEDIN_CLIENT_SECRET!,
      redirect_uri: redirectUri,
    }),
  });
  if (!tokenRes.ok) return NextResponse.redirect(`${getAppUrl()}/integrations?error=linkedin_token_failed`);

  const tokenJson = await tokenRes.json();
  const accessToken = String(tokenJson.access_token || "");
  let profileLabel = "LinkedIn Account";
  if (accessToken) {
    const meRes = await fetch("https://api.linkedin.com/v2/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (meRes.ok) {
      const me = await meRes.json();
      profileLabel = me.name || me.email || profileLabel;
    }
  }

  let encrypted: string | null = null;
  try { encrypted = encryptSecret(JSON.stringify({ access_token: accessToken })); } catch { encrypted = null; }

  await dbQuery(
    `INSERT INTO public.integrations (user_id, provider, account_label, encrypted_credentials, scopes, connection_status, last_synced_at)
     VALUES ($1, 'linkedin', $2, $3, ARRAY['openid','profile','email'], 'connected', now())
     ON CONFLICT (user_id, provider) DO UPDATE SET
       account_label = EXCLUDED.account_label,
       encrypted_credentials = COALESCE(EXCLUDED.encrypted_credentials, public.integrations.encrypted_credentials),
       connection_status = 'connected',
       last_synced_at = now()`,
    [user.id, profileLabel, encrypted]
  );

  const response = NextResponse.redirect(`${getAppUrl()}/integrations?connected=linkedin`);
  response.cookies.delete("li_oauth_state");
  return response;
}
