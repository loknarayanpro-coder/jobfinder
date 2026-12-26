import { Resend } from "resend";
import { isResendConfigured } from "@/lib/env";

let resendClient: Resend | null = null;

function getResend(): Resend | null {
  if (!isResendConfigured()) return null;
  if (!resendClient) {
    resendClient = new Resend(process.env.RESEND_API_KEY);
  }
  return resendClient;
}

export async function sendNotificationEmail(params: {
  to: string;
  subject: string;
  heading: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
}): Promise<{ sent: boolean; id?: string; reason?: string }> {
  const resend = getResend();
  if (!resend) {
    return { sent: false, reason: "RESEND_API_KEY not configured" };
  }

  const from =
    process.env.NOTIFICATION_FROM_EMAIL ||
    "AI Job Hunter <notifications@aijobhunter.app>";

  const html = `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#09090b; color:#e4e4e7; padding:32px; border-radius:12px;">
    <div style="max-width:560px; margin:0 auto; background:#111114; border:1px solid #27272a; border-radius:12px; padding:28px;">
      <p style="color:#10b981; font-size:12px; font-weight:600; letter-spacing:0.08em; text-transform:uppercase; margin:0 0 8px;">AI Job Hunter</p>
      <h1 style="color:#fafafa; font-size:20px; margin:0 0 12px;">${params.heading}</h1>
      <p style="color:#a1a1aa; font-size:14px; line-height:1.6; margin:0 0 20px;">${params.body}</p>
      ${
        params.ctaLabel && params.ctaUrl
          ? `<a href="${params.ctaUrl}" style="display:inline-block; background:#10b981; color:#09090b; text-decoration:none; font-weight:600; font-size:14px; padding:10px 18px; border-radius:8px;">${params.ctaLabel}</a>`
          : ""
      }
      <hr style="border:none; border-top:1px solid #27272a; margin:24px 0;" />
      <p style="color:#71717a; font-size:12px; margin:0;">You can manage notification preferences anytime in Settings.</p>
    </div>
  </div>`;

  const result = await resend.emails.send({
    from,
    to: params.to,
    subject: params.subject,
    html,
  });

  if (result.error) {
    return { sent: false, reason: result.error.message };
  }
  return { sent: true, id: result.data?.id };
}
