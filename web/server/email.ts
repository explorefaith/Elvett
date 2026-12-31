import type { SupabaseClient } from '@supabase/supabase-js';
import nodemailer from 'nodemailer';
import { optionalEnv, siteUrl } from './config.js';

export type EmailTemplate =
  | 'submission_received'
  | 'verification_started'
  | 'approved'
  | 'rejected'
  | 'security_issue'
  | 'manual_review'
  | 'resubmission_successful'
  | 'otp_signup'
  | 'otp_password_reset'
  | 'otp_login'
  | 'otp_email_change'
  | 'otp_sensitive_action'
  | 'otp_verify_email'
  | 'security_alert';

export type SendNotificationInput = {
  submissionId?: string | null;
  applicationId?: string | null;
  developerId?: string | null;
  recipient: string | null;
  template: EmailTemplate;
  idempotencyKey: string;
  subject: string;
  html: string;
  text: string;
  metadata?: Record<string, unknown>;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function emailLayout(options: {
  preheader: string;
  heading: string;
  bodyHtml: string;
  footerText?: string;
}): string {
  const brand = '#1F6FE0';
  const navy = '#14245F';
  const footer = options.footerText
    ?? 'You are receiving this because a release was submitted to MeowPack. Keep this email and your report link private.';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>MeowPack</title>
</head>
<body style="margin:0;padding:0;background:#CFEEFF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:${navy};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(options.preheader)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#CFEEFF;padding:24px 12px;">
  <tr><td align="center">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#FFFFFF;border-radius:18px;overflow:hidden;border:1px solid #D7E8FA;">
      <tr><td style="background:${brand};padding:20px 28px;color:#FFFFFF;font-size:18px;font-weight:700;letter-spacing:-0.2px;">MeowPack</td></tr>
      <tr><td style="padding:28px;">
        <h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;color:${navy};">${escapeHtml(options.heading)}</h1>
        <div style="font-size:15px;line-height:1.65;color:#24365F;">${options.bodyHtml}</div>
      </td></tr>
      <tr><td style="padding:18px 28px;background:#F3F9FF;color:#5A6B8C;font-size:12px;line-height:1.6;">
        ${escapeHtml(footer)}
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

function textFromHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildSubmissionReceivedEmail(input: { appName: string; submissionRef: string; versionName?: string }): {
  subject: string;
  html: string;
  text: string;
} {
  const name = escapeHtml(input.appName);
  const version = input.versionName ? ` ${escapeHtml(input.versionName)}` : '';
  const subject = `MeowPack received ${input.appName} for security verification`;
  const bodyHtml = `
    <p style="margin:0 0 14px;">Thanks for submitting <strong>${name}${version}</strong>. Your release is now queued for automated APK integrity and security verification.</p>
    <p style="margin:0 0 14px;">Submission ID: <strong style="font-family:ui-monospace,Menlo,Consolas,monospace;">${escapeHtml(input.submissionRef)}</strong></p>
    <p style="margin:0 0 14px;">Your listing stays private while we check the APK signature, manifest, permissions, embedded code, third-party SDKs, secrets and network endpoints. We will email you as soon as the review finishes.</p>
    <p style="margin:0;color:#5A6B8C;font-size:14px;">No action is needed right now.</p>`;
  const html = emailLayout({
    preheader: `Submission ${input.submissionRef} is queued for security verification.`,
    heading: 'We received your release',
    bodyHtml,
  });
  return { subject, html, text: textFromHtml(html) };
}

export type DecisionEmailFinding = { severity: string; title: string; component?: string | null };

export function buildDecisionEmail(input: {
  appName: string;
  submissionRef: string;
  decision: 'approved' | 'rejected' | 'manual_review' | 'failed';
  riskScore: number | null;
  findings: DecisionEmailFinding[];
  reportUrl: string | null;
  reason?: string | null;
}): { subject: string; html: string; text: string } {
  const name = escapeHtml(input.appName);
  const scoreLine =
    input.riskScore === null || input.riskScore === undefined
      ? ''
      : `<p style="margin:0 0 14px;">Risk score: <strong>${input.riskScore}/100</strong></p>`;
  const reportButton = input.reportUrl
    ? `<p style="margin:22px 0;"><a href="${escapeHtml(input.reportUrl)}" style="display:inline-block;background:#1F6FE0;color:#FFFFFF;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;">Open your private security report</a></p>
       <p style="margin:0 0 14px;font-size:13px;color:#5A6B8C;">This link is private and time-limited. Do not share it publicly.</p>`
    : '';

  if (input.decision === 'approved') {
    const subject = `MeowPack approved ${input.appName}`;
    const bodyHtml = `
      <p style="margin:0 0 14px;"><strong>${name}</strong> passed automated security verification and is now available on MeowPack.</p>
      <p style="margin:0 0 14px;">Submission ID: <strong style="font-family:ui-monospace,Menlo,Consolas,monospace;">${escapeHtml(input.submissionRef)}</strong></p>
      ${scoreLine}${reportButton}
      <p style="margin:0;color:#5A6B8C;font-size:14px;">Keep your release signing key safe so future updates can be installed over this version.</p>`;
    const html = emailLayout({ preheader: `${input.appName} is approved and live.`, heading: 'Release approved', bodyHtml });
    return { subject, html, text: textFromHtml(html) };
  }

  const counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 } as Record<string, number>;
  for (const finding of input.findings) {
    counts[finding.severity] = (counts[finding.severity] ?? 0) + 1;
  }
  const summaryRows = (['critical', 'high', 'medium', 'low', 'info'] as const)
    .filter((severity) => counts[severity] > 0)
    .map((severity) => `<li style="margin:0 0 4px;"><strong>${severity.toUpperCase()}</strong>: ${counts[severity]}</li>`)
    .join('');
  const findingList = input.findings
    .filter((finding) => ['critical', 'high', 'medium'].includes(finding.severity))
    .slice(0, 12)
    .map(
      (finding) =>
        `<li style="margin:0 0 6px;"><strong>${escapeHtml(finding.severity.toUpperCase())}</strong> — ${escapeHtml(finding.title)}${finding.component ? ` <span style="color:#5A6B8C;">(${escapeHtml(finding.component)})</span>` : ''}</li>`,
    )
    .join('');
  const reason = input.reason ? `<p style="margin:0 0 14px;color:#7A2E2E;"><strong>Why:</strong> ${escapeHtml(input.reason)}</p>` : '';

  const heading =
    input.decision === 'rejected'
      ? 'Changes required before publishing'
      : input.decision === 'manual_review'
        ? 'Your release needs a manual review'
        : 'Verification could not be completed';
  const subject =
    input.decision === 'rejected'
      ? `Action required for ${input.appName}`
      : input.decision === 'manual_review'
        ? `${input.appName} is waiting for manual review`
        : `Verification failed for ${input.appName}`;
  const intro =
    input.decision === 'rejected'
      ? `<p style="margin:0 0 14px;"><strong>${name}</strong> was not published because the security scan found issues that must be fixed first.</p>`
      : input.decision === 'manual_review'
        ? `<p style="margin:0 0 14px;"><strong>${name}</strong> has been kept private while a MeowPack reviewer looks at the scan results.</p>`
        : `<p style="margin:0 0 14px;">The automated verification of <strong>${name}</strong> stopped before finishing, so it has not been published.</p>`;

  const bodyHtml = `
    ${intro}
    <p style="margin:0 0 14px;">Submission ID: <strong style="font-family:ui-monospace,Menlo,Consolas,monospace;">${escapeHtml(input.submissionRef)}</strong></p>
    ${reason}${scoreLine}
    ${summaryRows ? `<p style="margin:0 0 6px;"><strong>Detected issues</strong></p><ul style="margin:0 0 14px;padding-left:20px;">${summaryRows}</ul>` : ''}
    ${findingList ? `<p style="margin:0 0 6px;"><strong>Key findings</strong></p><ul style="margin:0 0 14px;padding-left:20px;">${findingList}</ul>` : ''}
    ${reportButton}
    <p style="margin:0 0 10px;"><strong>How to fix and resubmit</strong></p>
    <ol style="margin:0 0 14px;padding-left:20px;">
      <li style="margin:0 0 6px;">Open your private report and review each finding and remediation guide.</li>
      <li style="margin:0 0 6px;">Update your application code, dependencies or release configuration.</li>
      <li style="margin:0 0 6px;">Increment the Android version code and build a new signed release APK.</li>
      <li style="margin:0 0 6px;">Publish a new GitHub Release with the corrected APK, or rebuild in the studio.</li>
      <li style="margin:0 0 6px;">Resubmit from the MeowPack developer studio for another verification run.</li>
    </ol>
    <p style="margin:0;color:#5A6B8C;font-size:14px;">Secret values found in the APK are never included in emails or reports; rotate any exposed credentials even if they appear redacted.</p>`;

  const html = emailLayout({ preheader: `${input.appName} — ${heading}`, heading, bodyHtml });
  return { subject, html, text: textFromHtml(html) };
}

export type OtpPurpose = 'signup' | 'password_reset' | 'login' | 'email_change' | 'sensitive_action' | 'verify_email';

const OTP_COPY: Record<OtpPurpose, { heading: string; subject: string; intro: string; action: string }> = {
  signup: {
    heading: 'Confirm your account',
    subject: 'Your MeowPack verification code',
    intro: 'Use this code to verify your email and finish creating your MeowPack account.',
    action: 'Verify email',
  },
  password_reset: {
    heading: 'Reset your password',
    subject: 'Your MeowPack password reset code',
    intro: 'Use this code to reset the password for your MeowPack account.',
    action: 'Reset password',
  },
  login: {
    heading: 'Sign in to MeowPack',
    subject: 'Your MeowPack sign-in code',
    intro: 'Use this one-time code to sign in without entering your password.',
    action: 'Sign in',
  },
  email_change: {
    heading: 'Confirm your new email',
    subject: 'Confirm your new MeowPack email address',
    intro: 'Use this code to confirm the new email address for your MeowPack account.',
    action: 'Confirm email',
  },
  sensitive_action: {
    heading: 'Confirm a sensitive action',
    subject: 'Your MeowPack security confirmation code',
    intro: 'Use this code to confirm a sensitive security or account action.',
    action: 'Confirm action',
  },
  verify_email: {
    heading: 'Verify your email',
    subject: 'Verify your MeowPack email address',
    intro: 'Use this code to verify this email address for MeowPack.',
    action: 'Verify email',
  },
};

export function buildOtpEmail(input: {
  purpose: OtpPurpose;
  code: string;
  expiresMinutes?: number;
  appName?: string;
  recipient?: string;
}): { subject: string; html: string; text: string } {
  const copy = OTP_COPY[input.purpose] ?? OTP_COPY.verify_email;
  const expires = Math.max(1, Math.round(input.expiresMinutes ?? 10));
  const code = String(input.code).replace(/[^A-Za-z0-9-]/g, '').slice(0, 12);
  const spaced = code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
  const app = input.appName ? ` ${escapeHtml(input.appName)}` : '';
  const bodyHtml = `
    <p style="margin:0 0 16px;">${copy.intro}</p>
    <div style="margin:20px 0;padding:18px 20px;border-radius:14px;background:#F3F9FF;border:1px solid #D7E8FA;text-align:center;">
      <p style="margin:0 0 6px;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#5A6B8C;font-weight:700;">One-time code</p>
      <p style="margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:34px;line-height:1.2;font-weight:800;letter-spacing:6px;color:#14245F;">${escapeHtml(spaced)}</p>
    </div>
    <p style="margin:0 0 14px;">This code expires in <strong>${expires} minutes</strong> and can be used once. ${escapeHtml(copy.action)} on MeowPack${app} by entering it in the app or website.</p>
    <p style="margin:0 0 14px;padding:12px 14px;border-radius:10px;background:#FFF8E8;border:1px solid #F0DFB5;color:#6B5300;font-size:14px;">
      If you did not request this code, you can safely ignore this email. Never share this code with anyone — MeowPack staff will never ask for it.
    </p>`;
  const html = emailLayout({
    preheader: `${copy.subject} — expires in ${expires} minutes`,
    heading: copy.heading,
    bodyHtml,
    footerText: 'You are receiving this because a one-time code was requested for your MeowPack account. If this was not you, secure your account.',
  });
  return { subject: copy.subject, html, text: textFromHtml(html) };
}

type EmailProviderConfig =
  | { kind: 'smtp'; host: string; port: number; secure: boolean; user: string; pass: string; from: string }
  | { kind: 'resend'; apiKey: string; from: string }
  | null;

function resolveEmailProvider(): EmailProviderConfig {
  const smtpUser = optionalEnv('SMTP_USER');
  const smtpPass = optionalEnv('SMTP_APP_PASSWORD') || optionalEnv('SMTP_PASS');
  if (smtpUser && smtpPass) {
    const host = optionalEnv('SMTP_HOST') || 'smtp.gmail.com';
    const port = Number(optionalEnv('SMTP_PORT') || '465');
    const secureRaw = optionalEnv('SMTP_SECURE');
    const secure = secureRaw ? !['0', 'false', 'no'].includes(secureRaw.toLowerCase()) : port === 465;
    const from = optionalEnv('EMAIL_FROM') || optionalEnv('SMTP_FROM') || `MeowPack <${smtpUser}>`;
    return { kind: 'smtp', host, port: Number.isFinite(port) ? port : 465, secure, user: smtpUser, pass: smtpPass, from };
  }
  const resendKey = optionalEnv('RESEND_API_KEY');
  if (resendKey) {
    return {
      kind: 'resend',
      apiKey: resendKey,
      from: optionalEnv('EMAIL_FROM') || 'MeowPack <security@meowpack.vercel.app>',
    };
  }
  return null;
}

export function emailProviderKind(): 'smtp' | 'resend' | 'none' {
  const provider = resolveEmailProvider();
  return provider ? provider.kind : 'none';
}

async function deliverViaSmtp(
  provider: Extract<EmailProviderConfig, { kind: 'smtp' }>,
  input: { recipient: string; subject: string; html: string; text: string; idempotencyKey: string },
): Promise<{ providerMessageId: string | null }> {
  const transport = nodemailer.createTransport({
    host: provider.host,
    port: provider.port,
    secure: provider.secure,
    auth: { user: provider.user, pass: provider.pass },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 20000,
    tls: { minVersion: 'TLSv1.2' },
  });
  try {
    const info = await transport.sendMail({
      from: provider.from,
      to: input.recipient,
      subject: input.subject,
      html: input.html,
      text: input.text,
      replyTo: optionalEnv('EMAIL_REPLY_TO') || undefined,
      headers: { 'X-MeowPack-Idempotency-Key': input.idempotencyKey },
    });
    return { providerMessageId: typeof info.messageId === 'string' ? info.messageId : null };
  } finally {
    transport.close();
  }
}

async function deliverViaResend(
  provider: Extract<EmailProviderConfig, { kind: 'resend' }>,
  input: { recipient: string; subject: string; html: string; text: string; idempotencyKey: string },
): Promise<{ providerMessageId: string | null }> {
  const resendUrl = process.env.RESEND_API_URL || 'https://api.resend.com/emails';
  const response = await fetch(resendUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${provider.apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': input.idempotencyKey,
    },
    body: JSON.stringify({
      from: provider.from,
      to: [input.recipient],
      subject: input.subject,
      html: input.html,
      text: input.text,
      reply_to: optionalEnv('EMAIL_REPLY_TO') || undefined,
    }),
    signal: AbortSignal.timeout(12000),
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const message = typeof payload.message === 'string' ? payload.message : `Resend returned ${response.status}.`;
    throw new Error(message);
  }
  return { providerMessageId: typeof payload.id === 'string' ? payload.id : null };
}

export async function sendNotification(
  admin: SupabaseClient,
  input: SendNotificationInput,
): Promise<{ status: string; id: string | null }> {
  const provider = resolveEmailProvider();
  const providerName = provider ? provider.kind : 'none';
  const insert = await admin
    .from('notification_logs')
    .insert({
      submission_id: input.submissionId ?? null,
      application_id: input.applicationId ?? null,
      developer_id: input.developerId ?? null,
      channel: 'email',
      recipient: input.recipient,
      template: input.template,
      idempotency_key: input.idempotencyKey,
      subject: input.subject,
      status: 'queued',
      provider: providerName,
      metadata: input.metadata ?? {},
    })
    .select('id')
    .single();

  let logId: string | null = insert.data?.id ? String(insert.data.id) : null;
  if (insert.error) {
    if (insert.error.code !== '23505') {
      console.warn('Notification log insert failed:', insert.error.message);
      return { status: 'failed', id: null };
    }
    const { data: existing } = await admin
      .from('notification_logs')
      .select('id, status')
      .eq('idempotency_key', input.idempotencyKey)
      .maybeSingle();
    if (!existing) return { status: 'failed', id: null };
    if (existing.status === 'sent' || existing.status === 'skipped') {
      return { status: String(existing.status), id: String(existing.id) };
    }
    logId = String(existing.id);
  }
  if (!logId) return { status: 'failed', id: null };

  const recipient = input.recipient?.trim() ?? '';
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    await admin
      .from('notification_logs')
      .update({ status: 'skipped', error: 'No valid recipient email address is available.', attempts: 1 })
      .eq('id', logId);
    return { status: 'skipped', id: logId };
  }
  if (!provider) {
    await admin
      .from('notification_logs')
      .update({
        status: 'skipped',
        error: 'SMTP app-password (SMTP_USER/SMTP_APP_PASSWORD) or RESEND_API_KEY is not configured.',
        attempts: 1,
      })
      .eq('id', logId);
    return { status: 'skipped', id: logId };
  }

  try {
    const deliveryInput = {
      recipient,
      subject: input.subject,
      html: input.html,
      text: input.text,
      idempotencyKey: input.idempotencyKey,
    };
    const delivered = provider.kind === 'smtp'
      ? await deliverViaSmtp(provider, deliveryInput)
      : await deliverViaResend(provider, deliveryInput);
    await admin
      .from('notification_logs')
      .update({
        status: 'sent',
        provider: providerName,
        provider_message_id: delivered.providerMessageId,
        attempts: 1,
        sent_at: new Date().toISOString(),
        error: null,
      })
      .eq('id', logId);
    return { status: 'sent', id: logId };
  } catch (error) {
    await admin
      .from('notification_logs')
      .update({
        status: 'failed',
        provider: providerName,
        error: (error instanceof Error ? error.message : 'Email delivery failed.').slice(0, 500),
        attempts: 1,
      })
      .eq('id', logId);
    return { status: 'failed', id: logId };
  }
}

export async function notifySubmissionReceived(
  admin: SupabaseClient,
  input: {
    submissionId: string;
    submissionRef: string;
    applicationId: string;
    developerId: string;
    recipient: string | null;
    appName: string;
    versionName?: string;
  },
): Promise<void> {
  const email = buildSubmissionReceivedEmail({
    appName: input.appName,
    submissionRef: input.submissionRef,
    versionName: input.versionName,
  });
  await sendNotification(admin, {
    submissionId: input.submissionId,
    applicationId: input.applicationId,
    developerId: input.developerId,
    recipient: input.recipient,
    template: 'submission_received',
    idempotencyKey: `submission_received:${input.submissionRef}`,
    subject: email.subject,
    html: email.html,
    text: email.text,
  });
}

export async function notifyDecision(
  admin: SupabaseClient,
  input: {
    submissionId: string;
    submissionRef: string;
    applicationId: string | null;
    developerId: string;
    recipient: string | null;
    appName: string;
    decision: 'approved' | 'rejected' | 'manual_review' | 'failed';
    riskScore: number | null;
    findings: DecisionEmailFinding[];
    reportToken?: string | null;
    reason?: string | null;
  },
): Promise<void> {
  const reportUrl = input.reportToken ? `${siteUrl()}/api/report?token=${encodeURIComponent(input.reportToken)}` : null;
  const email = buildDecisionEmail({
    appName: input.appName,
    submissionRef: input.submissionRef,
    decision: input.decision,
    riskScore: input.riskScore,
    findings: input.findings,
    reportUrl,
    reason: input.reason ?? null,
  });
  await sendNotification(admin, {
    submissionId: input.submissionId,
    applicationId: input.applicationId,
    developerId: input.developerId,
    recipient: input.recipient,
    template: input.decision === 'approved' ? 'approved' : input.decision === 'manual_review' ? 'manual_review' : input.decision === 'failed' ? 'security_issue' : 'rejected',
    idempotencyKey: `decision:${input.submissionRef}:${input.decision}`,
    subject: email.subject,
    html: email.html,
    text: email.text,
    metadata: { decision: input.decision, risk_score: input.riskScore },
  });
}

export function reportAccessDeniedPage(): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Report unavailable</title></head><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;background:#f5f7fb;color:#14245F;padding:48px 20px;text-align:center;"><h1 style="font-size:22px;margin:0 0 12px;">This security report is unavailable</h1><p style="color:#5A6B8C;margin:0;">The link may have expired, been revoked, or is incorrect. Sign in to the developer studio to request a new review.</p></body></html>`;
}

export function reportAccessRateLimitedPage(): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Too many requests</title></head><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;background:#f5f7fb;color:#14245F;padding:48px 20px;text-align:center;"><h1 style="font-size:22px;margin:0 0 12px;">Too many requests</h1><p style="color:#5A6B8C;margin:0;">Please wait a moment before opening this report again.</p></body></html>`;
}
