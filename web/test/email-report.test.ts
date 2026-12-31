import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDecisionEmail, buildSubmissionReceivedEmail, emailLayout, reportAccessDeniedPage } from '../server/email.ts';
import { renderReportHtml } from '../server/report-html.ts';

test('submission received email includes reference and escapes app name', () => {
  const email = buildSubmissionReceivedEmail({ appName: 'Cat <script>alert(1)</script>', submissionRef: 'sub_abc123', versionName: '1.0.0' });
  assert.match(email.subject, /Cat <script>/);
  assert.match(email.html, /sub_abc123/);
  assert.doesNotMatch(email.html, /<script>alert/);
  assert.match(email.html, /&lt;script&gt;/);
  assert.ok(email.text.includes('sub_abc123'));
});

test('approved email contains a private report link when provided', () => {
  const email = buildDecisionEmail({
    appName: 'Weather',
    submissionRef: 'sub_1',
    decision: 'approved',
    riskScore: 4,
    findings: [],
    reportUrl: 'https://meowpack.vercel.app/api/report?token=abc',
  });
  assert.match(email.subject, /approved/i);
  assert.match(email.html, /https:\/\/meowpack\.vercel\.app\/api\/report\?token=abc/);
  assert.match(email.html, /4\/100/);
  assert.match(email.text, /private/i);
});

test('rejected email summarises issues without secret evidence', () => {
  const email = buildDecisionEmail({
    appName: 'Demo',
    submissionRef: 'sub_2',
    decision: 'rejected',
    riskScore: 64,
    findings: [
      { severity: 'critical', title: 'Critical secret material embedded in the APK', component: 'APK strings' },
      { severity: 'high', title: 'Unprotected exported receiver', component: '.BootReceiver' },
    ],
    reportUrl: 'https://meowpack.vercel.app/api/report?token=xyz',
    reason: 'Blocking critical findings: SEC-SECRETS-CRITICAL.',
  });
  assert.match(email.subject, /action required/i);
  assert.match(email.html, /CRITICAL/);
  assert.match(email.html, /Open your private security report/);
  assert.match(email.html, /sub_2/);
  assert.match(email.html, /How to fix and resubmit/);
  assert.doesNotMatch(email.html, /AKIA|BEGIN PRIVATE KEY|password=/i);
});

test('manual review email tells the developer the listing stays private', () => {
  const email = buildDecisionEmail({
    appName: 'Demo',
    submissionRef: 'sub_3',
    decision: 'manual_review',
    riskScore: 20,
    findings: [{ severity: 'high', title: 'Accessibility service is declared' }],
    reportUrl: 'https://meowpack.vercel.app/api/report?token=r',
  });
  assert.match(email.subject, /manual review/i);
  assert.match(email.html, /kept private/i);
});

test('layout escapes preheader/heading/body content', () => {
  const html = emailLayout({
    preheader: '<img src=x onerror=alert(1)>',
    heading: '<b>Hi</b>',
    bodyHtml: '<p>ok</p>',
  });
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x/);
  assert.match(html, /<p>ok<\/p>/);
});

test('report page escapes malicious content and drops blocked evidence keys', () => {
  const html = renderReportHtml({
    report: {
      report_ref: 'rep_1',
      decision: 'rejected',
      risk_score: 64,
      summary: 'Issues <script>alert(1)</script> found',
      token_expires_at: new Date(Date.now() + 3600_000).toISOString(),
      generated_at: new Date().toISOString(),
      ai_report: { summary: 'AI note <img onerror=1>' },
    },
    submission: {
      submission_ref: 'sub_1',
      created_at: new Date().toISOString(),
      metadata: { name: 'Demo' },
      package_name: 'com.example.demo',
    },
    scan: { created_at: new Date().toISOString(), completed_at: new Date().toISOString() },
    findings: [
      {
        finding_ref: 'SEC-TEST',
        severity: 'critical',
        category: 'hardcoded_secrets',
        title: 'Secret <b>leak</b>',
        description: 'Found <script>evil()</script>',
        confidence: 'high',
        detection_source: 'static_secret_patterns',
        component: 'APK strings',
        remediation: 'Rotate it',
        evidence: {
          masked_value: 'AKIA…ZZ',
          storage_path: 'developer/private/source.apk',
          secret: 'RAW-SECRET-VALUE',
          safe_field: 'visible evidence',
        },
      },
    ],
    guides: [
      {
        finding_ref: 'SEC-TEST',
        title: 'Fix <script>x</script>',
        severity: 'critical',
        what_detected: 'desc',
        why_it_matters: 'why',
        affected_component: 'APK strings',
        why_problematic: 'bytecode level',
        steps: ['Step <one>'],
        code_examples: [{ title: 'Example', language: 'kotlin', code: 'val x = "<script>"' }],
        best_practices: ['Practice'],
        rebuild_steps: ['Rebuild'],
        republish_steps: ['Republish'],
        resubmit_steps: ['Resubmit'],
        language: 'kotlin',
        evidence: { secret: 'RAW-GUIDE-SECRET', path: '/internal/path' },
      },
    ],
    developer: { name: 'Dev <script>', github_username: 'dev' },
    application: { name: 'Demo <script>alert(1)</script>' },
  });
  assert.doesNotMatch(html, /<script>alert/);
  assert.doesNotMatch(html, /<img onerror/);
  assert.doesNotMatch(html, /RAW-SECRET-VALUE/);
  assert.doesNotMatch(html, /RAW-GUIDE-SECRET/);
  assert.doesNotMatch(html, /developer\/private\/source\.apk/);
  assert.doesNotMatch(html, /\/internal\/path/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /Open|Resubmission instructions/);
  assert.match(html, /Risk score/);
  assert.match(html, /64 \/ 100/);
  assert.match(html, /Fix &lt;script&gt;x&lt;\/script&gt;/);
  assert.match(html, /<meta name="robots" content="noindex,nofollow,noarchive">/);
});

test('denied report page is generic and not indexable', () => {
  const html = reportAccessDeniedPage();
  assert.match(html, /unavailable/i);
  assert.match(html, /noindex/);
  assert.doesNotMatch(html, /token/i);
});
