export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type Confidence = 'high' | 'medium' | 'low';
export type Decision = 'approved' | 'rejected' | 'manual_review';

export type FindingLike = {
  finding_ref: string;
  severity: Severity | string;
  confidence: Confidence | string;
  resolved?: boolean | null;
  title?: string;
};

export type ScanState = {
  status: string;
  static_status: string;
  dynamic_status: string;
  risk_score?: number | null;
};

export type RiskPolicy = {
  version: number;
  max_apk_size_mb: number;
  risk_score: {
    approved_max: number;
    reject_min: number;
    weights: Record<Severity, number>;
    confidence_multipliers: Record<Confidence, number>;
  };
  decision: {
    reject_on_critical: boolean;
    reject_score_at_or_above: number;
    manual_review_on_high: boolean;
    require_dynamic_analysis: boolean;
    require_signature: boolean;
    require_static_complete: boolean;
    allow_failed_scan_publication: boolean;
  };
  blocked_domains: string[];
  report: {
    token_ttl_hours: number;
    rate_limit_per_hour: number;
  };
};

export const DEFAULT_POLICY: RiskPolicy = {
  version: 1,
  max_apk_size_mb: 80,
  risk_score: {
    approved_max: 24,
    reject_min: 60,
    weights: { critical: 40, high: 20, medium: 8, low: 2, info: 0 },
    confidence_multipliers: { high: 1.0, medium: 0.7, low: 0.4 },
  },
  decision: {
    reject_on_critical: true,
    reject_score_at_or_above: 60,
    manual_review_on_high: true,
    require_dynamic_analysis: true,
    require_signature: true,
    require_static_complete: true,
    allow_failed_scan_publication: false,
  },
  blocked_domains: [],
  report: {
    token_ttl_hours: 168,
    rate_limit_per_hour: 60,
  },
};

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function normalizePolicy(raw: unknown): RiskPolicy {
  const input = isObject(raw) ? raw : {};
  const risk = isObject(input.risk_score) ? input.risk_score : {};
  const weights = isObject(risk.weights) ? risk.weights : {};
  const multipliers = isObject(risk.confidence_multipliers) ? risk.confidence_multipliers : {};
  const decision = isObject(input.decision) ? input.decision : {};
  const report = isObject(input.report) ? input.report : {};

  return {
    version: Math.max(1, Math.floor(numberOr(input.version, DEFAULT_POLICY.version))),
    max_apk_size_mb: Math.min(200, Math.max(1, numberOr(input.max_apk_size_mb, DEFAULT_POLICY.max_apk_size_mb))),
    risk_score: {
      approved_max: Math.min(100, Math.max(0, numberOr(risk.approved_max, DEFAULT_POLICY.risk_score.approved_max))),
      reject_min: Math.min(100, Math.max(0, numberOr(risk.reject_min, DEFAULT_POLICY.risk_score.reject_min))),
      weights: {
        critical: numberOr(weights.critical, DEFAULT_POLICY.risk_score.weights.critical),
        high: numberOr(weights.high, DEFAULT_POLICY.risk_score.weights.high),
        medium: numberOr(weights.medium, DEFAULT_POLICY.risk_score.weights.medium),
        low: numberOr(weights.low, DEFAULT_POLICY.risk_score.weights.low),
        info: numberOr(weights.info, DEFAULT_POLICY.risk_score.weights.info),
      },
      confidence_multipliers: {
        high: numberOr(multipliers.high, DEFAULT_POLICY.risk_score.confidence_multipliers.high),
        medium: numberOr(multipliers.medium, DEFAULT_POLICY.risk_score.confidence_multipliers.medium),
        low: numberOr(multipliers.low, DEFAULT_POLICY.risk_score.confidence_multipliers.low),
      },
    },
    decision: {
      reject_on_critical: boolOr(decision.reject_on_critical, DEFAULT_POLICY.decision.reject_on_critical),
      reject_score_at_or_above: Math.min(
        100,
        Math.max(0, numberOr(decision.reject_score_at_or_above, DEFAULT_POLICY.decision.reject_score_at_or_above)),
      ),
      manual_review_on_high: boolOr(decision.manual_review_on_high, DEFAULT_POLICY.decision.manual_review_on_high),
      require_dynamic_analysis: boolOr(decision.require_dynamic_analysis, DEFAULT_POLICY.decision.require_dynamic_analysis),
      require_signature: boolOr(decision.require_signature, DEFAULT_POLICY.decision.require_signature),
      require_static_complete: boolOr(decision.require_static_complete, DEFAULT_POLICY.decision.require_static_complete),
      allow_failed_scan_publication: boolOr(
        decision.allow_failed_scan_publication,
        DEFAULT_POLICY.decision.allow_failed_scan_publication,
      ),
    },
    blocked_domains: Array.isArray(input.blocked_domains)
      ? input.blocked_domains.filter((item): item is string => typeof item === 'string').map((item) => item.toLowerCase()).slice(0, 200)
      : [],
    report: {
      token_ttl_hours: Math.min(720, Math.max(1, numberOr(report.token_ttl_hours, DEFAULT_POLICY.report.token_ttl_hours))),
      rate_limit_per_hour: Math.min(1000, Math.max(1, numberOr(report.rate_limit_per_hour, DEFAULT_POLICY.report.rate_limit_per_hour))),
    },
  };
}

export function computeRiskScore(findings: FindingLike[], policy: RiskPolicy): number {
  let total = 0;
  for (const finding of findings) {
    if (finding.resolved) continue;
    const severity = finding.severity as Severity;
    const confidence = finding.confidence as Confidence;
    const weight = policy.risk_score.weights[severity] ?? 0;
    const multiplier = policy.risk_score.confidence_multipliers[confidence] ?? 1;
    total += weight * multiplier;
  }
  return Math.min(100, Math.max(0, Math.floor(total + 0.5)));
}

export type DecisionResult = {
  decision: Decision;
  riskScore: number;
  reasons: string[];
  blockingFindingRefs: string[];
};

export function decideSubmission(params: {
  findings: FindingLike[];
  scan: ScanState;
  policy: RiskPolicy;
  signaturePresent?: boolean | null;
}): DecisionResult {
  const { findings, scan, policy } = params;
  const riskScore = computeRiskScore(findings, policy);
  const reasons: string[] = [];
  const blockingFindingRefs: string[] = [];
  const unresolved = findings.filter((finding) => !finding.resolved);

  // Verified critical findings reject even when dynamic analysis is unavailable:
  // an inconclusive runtime check must never downgrade a confirmed blocker.
  const critical = unresolved.filter((finding) => finding.severity === 'critical');
  if (critical.length) {
    blockingFindingRefs.push(...critical.map((finding) => finding.finding_ref));
    if (policy.decision.reject_on_critical) {
      reasons.push(`Blocking critical findings: ${critical.map((finding) => finding.finding_ref).join(', ')}.`);
      return { decision: 'rejected', riskScore, reasons, blockingFindingRefs };
    }
    reasons.push('Critical findings require human review.');
    return { decision: 'manual_review', riskScore, reasons, blockingFindingRefs };
  }

  if (riskScore >= policy.decision.reject_score_at_or_above) {
    reasons.push(`Risk score ${riskScore} meets or exceeds the rejection threshold.`);
    return { decision: 'rejected', riskScore, reasons, blockingFindingRefs };
  }

  // A failed or incomplete scan never approves automatically.
  if (scan.status === 'failed' || scan.static_status === 'failed') {
    reasons.push('The security scan did not complete successfully.');
    return { decision: 'manual_review', riskScore, reasons, blockingFindingRefs };
  }
  if (policy.decision.require_static_complete && scan.static_status !== 'completed') {
    reasons.push('Static analysis did not complete in full.');
    return { decision: 'manual_review', riskScore, reasons, blockingFindingRefs };
  }
  if (policy.decision.require_dynamic_analysis && scan.dynamic_status !== 'completed') {
    reasons.push('Dynamic analysis was inconclusive or unavailable.');
    return { decision: 'manual_review', riskScore, reasons, blockingFindingRefs };
  }
  if (scan.status !== 'completed') {
    reasons.push('The verification result was incomplete.');
    return { decision: 'manual_review', riskScore, reasons, blockingFindingRefs };
  }

  const high = unresolved.filter((finding) => finding.severity === 'high');
  if (high.length && policy.decision.manual_review_on_high) {
    reasons.push(`High-severity findings require human review: ${high.map((finding) => finding.finding_ref).join(', ')}.`);
    return { decision: 'manual_review', riskScore, reasons, blockingFindingRefs };
  }

  if (policy.decision.require_signature && !params.signaturePresent) {
    reasons.push('The policy requires a verifiable APK signature.');
    return { decision: 'manual_review', riskScore, reasons, blockingFindingRefs };
  }

  if (riskScore > policy.risk_score.approved_max) {
    reasons.push(`Risk score ${riskScore} is above the automatic approval ceiling.`);
    return { decision: 'manual_review', riskScore, reasons, blockingFindingRefs };
  }

  reasons.push('No blocking findings; all required verification checks passed.');
  return { decision: 'approved', riskScore, reasons, blockingFindingRefs };
}
