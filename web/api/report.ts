import type { IncomingMessage, ServerResponse } from 'node:http';
import { createAdminClient, optionalEnv } from '../server/config.js';
import { reportAccessDeniedPage, reportAccessRateLimitedPage } from '../server/email.js';
import { renderReportHtml } from '../server/report-html.js';
import { normalizePolicy, type RiskPolicy } from '../server/risk.js';
import { sha256Hex } from '../server/security.js';

type Row = Record<string, any>;

function clientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const candidate = (first ?? req.headers['x-real-ip'] ?? '').toString().split(',')[0].trim();
  return candidate || 'unknown';
}

function sendHtml(res: ServerResponse, status: number, html: string): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; script-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  );
  res.end(html);
}

async function loadPolicy(): Promise<RiskPolicy> {
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from('security_policy_config')
      .select('policy, version')
      .eq('active', true)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();
    const policy = normalizePolicy(data?.policy ?? null);
    if (data && typeof data.version === 'number') policy.version = data.version;
    return policy;
  } catch {
    return normalizePolicy(null);
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    sendHtml(res, 405, reportAccessDeniedPage());
    return;
  }

  const url = new URL(req.url ?? '/', 'https://meowpack.local');
  const token = (url.searchParams.get('token') ?? '').trim();
  if (!token || token.length < 32 || token.length > 200 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    sendHtml(res, 404, reportAccessDeniedPage());
    return;
  }

  try {
    const admin = createAdminClient();
    const policy = await loadPolicy();
    const salt = optionalEnv('REPORT_RATE_LIMIT_SALT') || optionalEnv('VERIFICATION_INTERNAL_SECRET') || 'meowpack-report';
    const tokenHash = sha256Hex(token);
    const ipHash = sha256Hex(`${salt}|${clientIp(req)}`);
    const { data: allowed, error: rateError } = await admin.rpc('consume_rate_limit', {
      p_key: `report:${ipHash}:${tokenHash.slice(0, 24)}`,
      p_limit: policy.report.rate_limit_per_hour,
      p_window_seconds: 3600,
    });
    if (rateError) console.warn('Report rate limit check failed:', rateError.message);
    if (!rateError && allowed === false) {
      sendHtml(res, 429, reportAccessRateLimitedPage());
      return;
    }

    const { data: reportData, error: reportError } = await admin
      .from('security_reports')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();
    if (reportError) console.error('Report lookup failed:', reportError.message);
    const report = (reportData as Row | null) ?? null;
    if (!report || report.status !== 'final' || report.token_revoked_at) {
      sendHtml(res, 404, reportAccessDeniedPage());
      return;
    }
    const expiresAt = report.token_expires_at ? new Date(String(report.token_expires_at)).getTime() : 0;
    if (!expiresAt || expiresAt <= Date.now()) {
      sendHtml(res, 404, reportAccessDeniedPage());
      return;
    }

    const submissionId = String(report.submission_id);
    const { data: submissionData } = await admin.from('verification_submissions').select('*').eq('id', submissionId).maybeSingle();
    const submission = (submissionData as Row | null) ?? null;
    if (!submission) {
      sendHtml(res, 404, reportAccessDeniedPage());
      return;
    }

    const [scanResult, findingsResult, guidesResult, developerResult, applicationResult] = await Promise.all([
      report.scan_id
        ? admin.from('security_scans').select('*').eq('id', report.scan_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      admin.from('security_findings').select('*').eq('submission_id', submissionId).order('created_at', { ascending: true }),
      admin.from('remediation_guides').select('*').eq('submission_id', submissionId).order('created_at', { ascending: true }),
      admin.from('developers').select('id, name, slug, github_username, verified').eq('id', submission.developer_id).maybeSingle(),
      submission.application_id
        ? admin.from('applications').select('id, name, slug, package_name, version_name, version_code, icon_url').eq('id', submission.application_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    const html = renderReportHtml({
      report,
      submission,
      scan: (scanResult.data as Row | null) ?? null,
      findings: (findingsResult.data ?? []) as Row[],
      guides: (guidesResult.data ?? []) as Row[],
      developer: (developerResult.data as Row | null) ?? null,
      application: (applicationResult.data as Row | null) ?? null,
    });
    sendHtml(res, 200, html);
  } catch (error) {
    console.error('Report page error:', error instanceof Error ? error.message : String(error));
    sendHtml(res, 500, reportAccessDeniedPage());
  }
}
