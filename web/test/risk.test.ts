import test from 'node:test';
import assert from 'node:assert/strict';
import { computeRiskScore, decideSubmission, DEFAULT_POLICY, normalizePolicy } from '../server/risk.ts';

const completed = { status: 'completed', static_status: 'completed', dynamic_status: 'completed' };

test('default policy requires a verified signature and dynamic analysis', () => {
  assert.equal(DEFAULT_POLICY.decision.require_signature, true);
  assert.equal(DEFAULT_POLICY.decision.require_dynamic_analysis, true);
  const normalized = normalizePolicy(null);
  assert.deepEqual(normalized, DEFAULT_POLICY);
});

test('risk score matches the deterministic weights and confidence multipliers', () => {
  const findings = [
    { finding_ref: 'a', severity: 'critical', confidence: 'medium' },
    { finding_ref: 'b', severity: 'high', confidence: 'low' },
    { finding_ref: 'c', severity: 'medium', confidence: 'medium' },
    { finding_ref: 'd', severity: 'low', confidence: 'high' },
    { finding_ref: 'e', severity: 'info', confidence: 'high' },
  ];
  // 40*0.7 + 20*0.4 + 8*0.7 + 2*1.0 = 43.6 -> 44
  assert.equal(computeRiskScore(findings, DEFAULT_POLICY), 44);
  assert.equal(computeRiskScore([], DEFAULT_POLICY), 0);
});

test('resolved findings and info findings do not add risk', () => {
  const findings = [
    { finding_ref: 'a', severity: 'critical', confidence: 'high', resolved: true },
    { finding_ref: 'b', severity: 'info', confidence: 'high' },
  ];
  assert.equal(computeRiskScore(findings, DEFAULT_POLICY), 0);
});

test('critical findings reject and are recorded as blocking', () => {
  const result = decideSubmission({
    findings: [{ finding_ref: 'SEC-CRIT', severity: 'critical', confidence: 'high' }],
    scan: completed,
    policy: { ...DEFAULT_POLICY, decision: { ...DEFAULT_POLICY.decision, require_dynamic_analysis: false } },
  });
  assert.equal(result.decision, 'rejected');
  assert.deepEqual(result.blockingFindingRefs, ['SEC-CRIT']);
  assert.match(result.reasons.join(' '), /critical/i);
});

test('critical findings reject even when dynamic analysis is inconclusive', () => {
  const result = decideSubmission({
    findings: [{ finding_ref: 'SEC-CRIT', severity: 'critical', confidence: 'high' }],
    scan: { status: 'inconclusive', static_status: 'completed', dynamic_status: 'inconclusive' },
    policy: DEFAULT_POLICY,
  });
  assert.equal(result.decision, 'rejected');
  assert.deepEqual(result.blockingFindingRefs, ['SEC-CRIT']);
});

test('high findings and elevated scores go to manual review, not rejection', () => {
  const policy = { ...DEFAULT_POLICY, decision: { ...DEFAULT_POLICY.decision, require_dynamic_analysis: false } };
  const high = decideSubmission({
    findings: [{ finding_ref: 'SEC-HIGH', severity: 'high', confidence: 'medium' }],
    scan: completed,
    policy,
  });
  assert.equal(high.decision, 'manual_review');
  const many = decideSubmission({
    findings: Array.from({ length: 4 }, (_, index) => ({ finding_ref: `SEC-M${index}`, severity: 'medium', confidence: 'high' })),
    scan: completed,
    policy,
  });
  assert.ok(many.riskScore >= 32);
  assert.equal(many.decision, 'manual_review');
});

test('failed, partial and inconclusive scans never approve', () => {
  const policy = { ...DEFAULT_POLICY, decision: { ...DEFAULT_POLICY.decision, require_dynamic_analysis: false } };
  for (const scan of [
    { status: 'failed', static_status: 'failed', dynamic_status: 'skipped' },
    { status: 'partial', static_status: 'partial', dynamic_status: 'completed' },
    { status: 'inconclusive', static_status: 'completed', dynamic_status: 'inconclusive' },
  ]) {
    const result = decideSubmission({ findings: [], scan, policy });
    assert.equal(result.decision, 'manual_review');
  }
});

test('inconclusive dynamic analysis blocks auto-approval when required', () => {
  const result = decideSubmission({
    findings: [],
    scan: { status: 'inconclusive', static_status: 'completed', dynamic_status: 'inconclusive' },
    policy: DEFAULT_POLICY,
  });
  assert.equal(result.decision, 'manual_review');
  assert.match(result.reasons.join(' '), /dynamic/i);
});

test('low-risk findings approve only when all checks pass and policy allows signature/skip dynamic', () => {
  const policy = normalizePolicy({ decision: { require_dynamic_analysis: false, require_signature: false } });
  const result = decideSubmission({
    findings: [{ finding_ref: 'SEC-LOW', severity: 'low', confidence: 'low' }],
    scan: { status: 'completed', static_status: 'completed', dynamic_status: 'skipped' },
    policy,
    signaturePresent: false,
  });
  assert.equal(result.decision, 'approved');
  assert.equal(result.riskScore, 1);
});

test('policy signature requirement sends unsigned builds to manual review', () => {
  const policy = normalizePolicy({ decision: { require_dynamic_analysis: false, require_signature: true } });
  const result = decideSubmission({
    findings: [],
    scan: { status: 'completed', static_status: 'completed', dynamic_status: 'skipped' },
    policy,
    signaturePresent: false,
  });
  assert.equal(result.decision, 'manual_review');
  assert.match(result.reasons.join(' '), /signature/i);
});

test('policy normalization clamps values and tolerates malformed input', () => {
  const policy = normalizePolicy({
    version: -5,
    max_apk_size_mb: 9999,
    risk_score: { approved_max: -10, reject_min: 500, weights: { critical: 'bad' } },
    decision: { reject_on_critical: 'no' },
    blocked_domains: ['Evil.example', 42, 'bad.com'],
  });
  assert.equal(policy.version, 1);
  assert.equal(policy.max_apk_size_mb, 200);
  assert.equal(policy.risk_score.approved_max, 0);
  assert.equal(policy.risk_score.reject_min, 100);
  assert.equal(policy.risk_score.weights.critical, 40);
  assert.equal(policy.decision.reject_on_critical, true);
  assert.deepEqual(policy.blocked_domains, ['evil.example', 'bad.com']);
});
