type Row = Record<string, unknown>;

const BLOCKED_EVIDENCE_KEYS = new Set([
  'storage_path',
  'storage_bucket',
  'path',
  'file_path',
  'absolute_path',
  'secret',
  'raw_secret',
  'value',
  'token',
  'password',
  'api_key',
  'private_key',
  'raw',
  'source_url',
]);

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeEvidence(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[truncated]';
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value.slice(0, 500);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => sanitizeEvidence(item, depth + 1));
  if (typeof value === 'object') {
    const output: Record<string, unknown> = {};
    let count = 0;
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (count >= 40) break;
      if (BLOCKED_EVIDENCE_KEYS.has(key.toLowerCase())) continue;
      output[key] = sanitizeEvidence(item, depth + 1);
      count += 1;
    }
    return output;
  }
  return null;
}

function severityBadge(severity: string): string {
  const colors: Record<string, { bg: string; fg: string }> = {
    critical: { bg: '#FDE2E1', fg: '#8A1C1C' },
    high: { bg: '#FFE8D6', fg: '#8A3B00' },
    medium: { bg: '#FFF6D6', fg: '#6B5300' },
    low: { bg: '#E3F2FD', fg: '#1F4F82' },
    info: { bg: '#EEF2F7', fg: '#4A5A75' },
  };
  const palette = colors[severity] ?? colors.info;
  return `<span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:0.4px;text-transform:uppercase;background:${palette.bg};color:${palette.fg};">${escapeHtml(severity)}</span>`;
}

function renderList(items: unknown): string {
  if (!Array.isArray(items) || !items.length) return '';
  return `<ul style="margin:8px 0 0;padding-left:20px;">${items
    .map((item) => `<li style="margin:0 0 6px;">${escapeHtml(typeof item === 'string' ? item : JSON.stringify(item))}</li>`)
    .join('')}</ul>`;
}

function renderCodeExamples(examples: unknown): string {
  if (!Array.isArray(examples) || !examples.length) return '';
  return examples
    .map((example) => {
      if (!example || typeof example !== 'object') return '';
      const item = example as Record<string, unknown>;
      const title = escapeHtml(item.title ?? item.language ?? 'Example');
      const language = escapeHtml(item.language ?? 'text');
      const code = String(item.code ?? '');
      return `<div style="margin:12px 0 0;">
        <p style="margin:0 0 6px;font-weight:600;">${title} <span style="color:#5A6B8C;font-weight:400;font-size:12px;">(${language})</span></p>
        <pre style="margin:0;background:#0F1E3D;color:#E8F1FF;padding:14px;border-radius:10px;overflow:auto;font-size:12.5px;line-height:1.55;"><code>${escapeHtml(code)}</code></pre>
      </div>`;
    })
    .join('');
}

function renderFinding(finding: Row): string {
  const evidence = sanitizeEvidence(finding.evidence);
  const evidenceJson = evidence && typeof evidence === 'object' && Object.keys(evidence as object).length
    ? JSON.stringify(evidence, null, 2)
    : '';
  const component = finding.component
    ? `<p style="margin:4px 0 0;font-size:13px;color:#5A6B8C;">Component: <code>${escapeHtml(finding.component)}</code></p>`
    : '';
  return `<article id="finding-${escapeHtml(finding.finding_ref)}" style="border:1px solid #DDE8F5;border-radius:12px;padding:16px;margin:0 0 14px;background:#FFFFFF;">
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
      ${severityBadge(String(finding.severity ?? 'info'))}
      <strong style="font-size:15px;">${escapeHtml(finding.title ?? 'Finding')}</strong>
    </div>
    <p style="margin:8px 0 0;font-size:13px;color:#5A6B8C;">ID: <code>${escapeHtml(finding.finding_ref)}</code> · Category: ${escapeHtml(finding.category)} · Confidence: ${escapeHtml(finding.confidence)} · Source: ${escapeHtml(finding.detection_source)}</p>
    ${component}
    <p style="margin:10px 0 0;line-height:1.6;">${escapeHtml(finding.description ?? '')}</p>
    ${finding.remediation ? `<p style="margin:10px 0 0;line-height:1.6;"><strong>Remediation:</strong> ${escapeHtml(finding.remediation)}</p>` : ''}
    ${evidenceJson ? `<details style="margin:12px 0 0;"><summary style="cursor:pointer;font-weight:600;">Technical evidence</summary><pre style="margin:8px 0 0;background:#F3F7FC;padding:12px;border-radius:8px;overflow:auto;font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-word;">${escapeHtml(evidenceJson)}</pre></details>` : ''}
  </article>`;
}

function renderGuide(guide: Row): string {
  const steps = renderList(guide.steps);
  const best = renderList(guide.best_practices);
  const rebuild = renderList(guide.rebuild_steps);
  const republish = renderList(guide.republish_steps);
  const resubmit = renderList(guide.resubmit_steps);
  const evidence = sanitizeEvidence(guide.evidence);
  const evidenceJson = evidence && typeof evidence === 'object' && Object.keys(evidence as object).length ? JSON.stringify(evidence, null, 2) : '';
  return `<article id="guide-${escapeHtml(guide.finding_ref)}" style="border:1px solid #DDE8F5;border-radius:12px;padding:16px;margin:0 0 14px;background:#FFFFFF;">
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
      ${severityBadge(String(guide.severity ?? 'info'))}
      <strong style="font-size:15px;">${escapeHtml(guide.title ?? 'Fix guide')}</strong>
    </div>
    <p style="margin:8px 0 0;font-size:13px;color:#5A6B8C;">For finding <code>${escapeHtml(guide.finding_ref)}</code>${guide.language ? ` · Examples: ${escapeHtml(guide.language)}` : ''}</p>
    ${guide.affected_component ? `<p style="margin:8px 0 0;font-size:13px;">Affected component: <code>${escapeHtml(guide.affected_component)}</code></p>` : ''}
    <p style="margin:12px 0 0;line-height:1.6;"><strong>What was detected:</strong> ${escapeHtml(guide.what_detected ?? '')}</p>
    <p style="margin:8px 0 0;line-height:1.6;"><strong>Why it matters:</strong> ${escapeHtml(guide.why_it_matters ?? '')}</p>
    <p style="margin:8px 0 0;line-height:1.6;"><strong>Why this behaviour may be problematic:</strong> ${escapeHtml(guide.why_problematic ?? '')}</p>
    ${steps ? `<p style="margin:12px 0 0;font-weight:600;">Step-by-step fix</p>${steps}` : ''}
    ${renderCodeExamples(guide.code_examples)}
    ${best ? `<p style="margin:12px 0 0;font-weight:600;">Recommended security practices</p>${best}` : ''}
    ${rebuild ? `<p style="margin:12px 0 0;font-weight:600;">Rebuild the application</p>${rebuild}` : ''}
    ${republish ? `<p style="margin:12px 0 0;font-weight:600;">Publish a corrected GitHub Release</p>${republish}` : ''}
    ${resubmit ? `<p style="margin:12px 0 0;font-weight:600;">Resubmit for verification</p>${resubmit}` : ''}
    ${evidenceJson ? `<details style="margin:12px 0 0;"><summary style="cursor:pointer;font-weight:600;">Evidence (redacted)</summary><pre style="margin:8px 0 0;background:#F3F7FC;padding:12px;border-radius:8px;overflow:auto;font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-word;">${escapeHtml(evidenceJson)}</pre></details>` : ''}
  </article>`;
}

export type ReportPageInput = {
  report: Row;
  submission: Row;
  scan: Row | null;
  findings: Row[];
  guides: Row[];
  developer: Row | null;
  application: Row | null;
};

export function renderReportHtml(input: ReportPageInput): string {
  const { report, submission, scan, findings, guides, developer, application } = input;
  const appName = String(application?.name ?? (submission.metadata as Row | undefined)?.name ?? 'Application');
  const devName = String(developer?.name ?? 'Developer');
  const github = developer?.github_username ? `@${developer.github_username}` : '';
  const decision = String(report.decision ?? submission.decision ?? 'pending');
  const statusLabel =
    decision === 'approved'
      ? 'Approved'
      : decision === 'rejected'
        ? 'Action required'
        : decision === 'manual_review'
          ? 'Manual review'
          : 'Verification in progress';
  const statusColor = decision === 'approved' ? '#17643A' : decision === 'rejected' ? '#8A1C1C' : '#6B5300';
  const statusBg = decision === 'approved' ? '#E3F7EA' : decision === 'rejected' ? '#FDE2E1' : '#FFF6D6';
  const scanTime = scan?.completed_at ?? scan?.created_at ?? submission.completed_at ?? submission.created_at;
  const summary = String(report.summary ?? '');
  const aiReport = report.ai_report && typeof report.ai_report === 'object' ? (report.ai_report as Row) : null;
  const aiSummary = aiReport && typeof aiReport.summary === 'string' ? aiReport.summary : '';
  const aiRiskAssessment = aiReport && typeof aiReport.risk_assessment === 'string' ? aiReport.risk_assessment : '';
  const aiRiskSummary = aiReport && typeof aiReport.risk_summary === 'string' ? aiReport.risk_summary : '';
  const aiBehaviors = aiReport && Array.isArray(aiReport.suspicious_behaviors) ? (aiReport.suspicious_behaviors as Row[]) : [];

  const groups = ['critical', 'high', 'medium', 'low', 'info'].map((severity) => ({
    severity,
    items: findings.filter((finding) => String(finding.severity) === severity),
  }));
  const renderedFindings = groups
    .filter((group) => group.items.length)
    .map((group) => {
      const heading =
        group.severity === 'critical'
          ? 'Critical findings'
          : group.severity === 'high'
            ? 'Warnings — high severity'
            : group.severity === 'medium'
              ? 'Warnings — medium severity'
              : group.severity === 'low'
                ? 'Low severity findings'
                : 'Informational findings';
      return `<section style="margin:0 0 26px;">
        <h2 style="font-size:18px;margin:0 0 12px;">${heading} <span style="color:#5A6B8C;font-weight:400;font-size:14px;">(${group.items.length})</span></h2>
        ${group.items.map(renderFinding).join('')}
      </section>`;
    })
    .join('');

  const renderGuides = guides.length
    ? `<section style="margin:0 0 26px;">
        <h2 style="font-size:18px;margin:0 0 12px;">Remediation guides</h2>
        ${guides.map(renderGuide).join('')}
      </section>`
    : '';

  const blockers = decision !== 'approved';
  const resubmitSection = blockers
    ? `<section style="margin:0 0 26px;border:1px solid #DDE8F5;border-radius:12px;padding:16px;background:#F7FBFF;">
        <h2 style="font-size:18px;margin:0 0 10px;">Resubmission instructions</h2>
        <ol style="margin:0;padding-left:20px;line-height:1.7;">
          <li>Apply the fixes described in the remediation guides above.</li>
          <li>Increment your Android <code>versionCode</code> and build a new signed release APK.</li>
          <li>Publish a new GitHub Release (or rebuild in the MeowPack Web-to-APK Studio).</li>
          <li>Sign in to the MeowPack developer studio and submit the new release for verification.</li>
          <li>Rotation of any credential flagged in the report is strongly recommended even though the value is redacted.</li>
        </ol>
      </section>`
    : '';

  const expiry = report.token_expires_at ? new Date(String(report.token_expires_at)).toUTCString() : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex,nofollow,noarchive">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Security report — ${escapeHtml(appName)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #F2F7FD; color: #14245F; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; }
  main { max-width: 920px; margin: 0 auto; padding: 28px 16px 64px; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.92em; }
</style>
</head>
<body>
<main>
  <div style="background:#14245F;color:#FFFFFF;border-radius:18px;padding:24px 26px;margin-bottom:20px;">
    <p style="margin:0 0 6px;font-size:12px;letter-spacing:1px;text-transform:uppercase;opacity:0.75;">MeowPack Security Verification</p>
    <h1 style="margin:0 0 10px;font-size:26px;line-height:1.2;">${escapeHtml(appName)}</h1>
    <p style="margin:0;font-size:14px;opacity:0.85;">${escapeHtml(devName)}${github ? ` · ${escapeHtml(github)}` : ''}</p>
  </div>

  <section style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:20px;">
    <div style="background:#FFFFFF;border:1px solid #DDE8F5;border-radius:12px;padding:14px;">
      <p style="margin:0 0 4px;font-size:12px;color:#5A6B8C;text-transform:uppercase;letter-spacing:0.5px;">Verification status</p>
      <p style="margin:0;"><span style="display:inline-block;padding:4px 10px;border-radius:999px;font-weight:700;font-size:13px;background:${statusBg};color:${statusColor};">${escapeHtml(statusLabel)}</span></p>
    </div>
    <div style="background:#FFFFFF;border:1px solid #DDE8F5;border-radius:12px;padding:14px;">
      <p style="margin:0 0 4px;font-size:12px;color:#5A6B8C;text-transform:uppercase;letter-spacing:0.5px;">Risk score</p>
      <p style="margin:0;font-size:22px;font-weight:700;">${report.risk_score === null || report.risk_score === undefined ? '—' : `${escapeHtml(report.risk_score)} / 100`}</p>
    </div>
    <div style="background:#FFFFFF;border:1px solid #DDE8F5;border-radius:12px;padding:14px;">
      <p style="margin:0 0 4px;font-size:12px;color:#5A6B8C;text-transform:uppercase;letter-spacing:0.5px;">Submission ID</p>
      <p style="margin:0;font-size:13px;word-break:break-all;"><code>${escapeHtml(submission.submission_ref)}</code></p>
    </div>
    <div style="background:#FFFFFF;border:1px solid #DDE8F5;border-radius:12px;padding:14px;">
      <p style="margin:0 0 4px;font-size:12px;color:#5A6B8C;text-transform:uppercase;letter-spacing:0.5px;">Scan timestamp</p>
      <p style="margin:0;font-size:13px;">${escapeHtml(scanTime ? new Date(String(scanTime)).toUTCString() : '—')}</p>
    </div>
  </section>

  ${summary ? `<section style="background:#FFFFFF;border:1px solid #DDE8F5;border-radius:12px;padding:16px;margin-bottom:20px;">
    <h2 style="font-size:16px;margin:0 0 8px;">Summary</h2>
    <p style="margin:0;line-height:1.65;">${escapeHtml(summary)}</p>
  </section>` : ''}

  ${aiSummary || aiRiskSummary ? `<section style="background:#F7FBFF;border:1px solid #DDE8F5;border-radius:12px;padding:16px;margin-bottom:20px;">
    <h2 style="font-size:16px;margin:0 0 8px;">Assistant code review${aiRiskAssessment ? ` <span style="font-weight:400;font-size:13px;color:#5A6B8C;">(${escapeHtml(aiRiskAssessment)})</span>` : ''}</h2>
    ${aiRiskSummary ? `<p style="margin:0 0 8px;line-height:1.65;"><strong>Risk assessment:</strong> ${escapeHtml(aiRiskSummary)}</p>` : ''}
    ${aiSummary ? `<p style="margin:0;line-height:1.65;">${escapeHtml(aiSummary)}</p>` : ''}
    ${aiBehaviors.length ? `<ul style="margin:10px 0 0;padding-left:20px;">${aiBehaviors.slice(0, 10).map((behavior) => `<li style="margin:0 0 6px;">${escapeHtml(behavior.behavior ?? '')}${behavior.evidence_ref ? ` <code>${escapeHtml(behavior.evidence_ref)}</code>` : ''} — ${escapeHtml(behavior.reason ?? '')}</li>`).join('')}</ul>` : ''}
    <p style="margin:8px 0 0;font-size:12px;color:#5A6B8C;">AI code review is advisory. Deterministic findings set the risk score, and suspicious AI results can only route a release to manual review.</p>
  </section>` : ''}

  ${renderedFindings || `<p style="color:#5A6B8C;">No security findings were recorded.</p>`}
  ${renderGuides}
  ${resubmitSection}

  <footer style="margin-top:32px;font-size:12px;color:#5A6B8C;line-height:1.6;">
    Report ${escapeHtml(report.report_ref)} · Generated ${escapeHtml(report.generated_at ? new Date(String(report.generated_at)).toUTCString() : new Date().toUTCString())}${expiry ? ` · Link expires ${escapeHtml(expiry)}` : ''}.
    This page is private and must not be shared publicly. Secret values are redacted from all evidence.
  </footer>
</main>
</body>
</html>`;
}
