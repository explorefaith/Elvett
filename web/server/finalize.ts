import { randomBytes, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { maxApkBytes, VERIFICATION_BUCKET } from './config.js';
import { notifyDecision } from './email.js';
import { ApiError, fail } from './errors.js';
import { fetchReleaseMetadata } from './github.js';
import { computeRiskScore, decideSubmission, type Decision, type FindingLike, type RiskPolicy } from './risk.js';
import { constantTimeEqualHex, downloadGithubAsset, sha256Hex } from './security.js';
import { GITHUB_ARTIFACT_BUCKET, loadActivePolicy } from './submissions.js';

type Row = Record<string, any>;

export type FinalizeInput = {
  admin: SupabaseClient;
  submissionId: string;
  decidedBy?: string;
  overrideDecision?: Decision;
  overrideReason?: string;
};

export type FinalizeResult = {
  submissionId: string;
  submissionRef: string;
  decision: Decision | null;
  riskScore: number | null;
  status: string;
  applicationId: string | null;
  published: boolean;
  reportRef: string | null;
  alreadyFinalized?: boolean;
};

function generateReportToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: sha256Hex(token) };
}

function summarize(decision: Decision, riskScore: number, findings: Row[], reasons: string[]): string {
  const counts = findings.reduce<Record<string, number>>((acc, finding) => {
    if (!finding.resolved) acc[String(finding.severity)] = (acc[String(finding.severity)] ?? 0) + 1;
    return acc;
  }, {});
  const parts = Object.entries(counts)
    .map(([severity, count]) => `${count} ${severity}`)
    .join(', ');
  const base =
    decision === 'approved'
      ? 'Automated verification found no blocking security issues.'
      : decision === 'rejected'
        ? 'Automated verification found blocking issues that must be fixed before publication.'
        : 'Automated verification could not approve this release automatically.';
  return `${base} Risk score: ${riskScore}/100.${parts ? ` Findings: ${parts}.` : ''}${reasons.length ? ` ${reasons.join(' ')}` : ''}`;
}

async function ensurePublicReleasesBucket(admin: SupabaseClient): Promise<void> {
  const { data, error } = await admin.storage.getBucket('app-releases');
  if (data && !error) return;
  if (error && !/not found|does not exist/i.test(error.message ?? '')) return;
  await admin.storage.createBucket('app-releases', {
    public: true,
    fileSizeLimit: 100 * 1024 * 1024,
    allowedMimeTypes: ['application/vnd.android.package-archive'],
  });
}

async function verifyArtifactIntegrity(
  admin: SupabaseClient,
  submission: Row,
  scan: Row,
  artifact: Row | null,
): Promise<{ ok: boolean; reason?: string; buffer?: Buffer }> {
  if (!artifact) return { ok: false, reason: 'The submitted APK artifact is missing.' };
  if (artifact.deleted_at) return { ok: false, reason: 'The submitted APK artifact was removed by retention policy.' };
  const expected = String(submission.apk_sha256 ?? '').toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(expected)) return { ok: false, reason: 'The submission has no valid APK checksum.' };
  if (String(artifact.sha256 ?? '').toLowerCase() !== expected) {
    return { ok: false, reason: 'The stored artifact checksum does not match the submission.' };
  }
  if (String(scan.apk_sha256 ?? '').toLowerCase() !== expected) {
    return { ok: false, reason: 'The scanned APK checksum does not match the submission.' };
  }
  const fetched = await readArtifactBytes(admin, artifact);
  if (fetched.error || !fetched.buffer) {
    return { ok: false, reason: fetched.error ?? 'The stored APK artifact could not be read.' };
  }
  const buffer = fetched.buffer;
  if (!buffer.length) return { ok: false, reason: 'The stored APK artifact is empty.' };
  if (typeof artifact.size_bytes === 'number' && artifact.size_bytes !== buffer.length) {
    return { ok: false, reason: 'The stored APK artifact size changed after scanning.' };
  }
  const actual = sha256Hex(buffer);
  if (!constantTimeEqualHex(actual, expected)) {
    return { ok: false, reason: 'The stored APK hash changed after scanning.' };
  }
  return { ok: true, buffer };
}

/**
 * Reads the APK bytes that were scanned, wherever they live. GitHub releases
 * are not stored in Supabase Storage: they are fetched again from the verified
 * asset URL (SSRF-guarded, size-capped) so the hash can be re-checked. Studio
 * builds are read from the private object the build worker uploaded.
 */
async function readArtifactBytes(admin: SupabaseClient, artifact: Row): Promise<{ buffer: Buffer | null; error: string | null }> {
  const bucket = String(artifact.storage_bucket ?? VERIFICATION_BUCKET);
  const path = artifact.storage_path == null ? '' : String(artifact.storage_path);
  if (bucket !== GITHUB_ARTIFACT_BUCKET && path) {
    const { data, error } = await admin.storage.from(bucket).download(path);
    if (error || !data) return { buffer: null, error: 'The stored APK artifact could not be read.' };
    return { buffer: Buffer.from(await data.arrayBuffer()), error: null };
  }
  const sourceUrl = String(artifact.source_url ?? '');
  try {
    const bytes = await downloadGithubAsset(sourceUrl, maxApkBytes());
    return { buffer: bytes, error: null };
  } catch (error) {
    return {
      buffer: null,
      error: `The GitHub release APK could not be re-downloaded for verification. ${error instanceof Error ? error.message : 'Download failed.'}`.trim(),
    };
  }
}

async function verifyReleaseUnchanged(submission: Row, artifact: Row | null): Promise<{ ok: boolean; reason?: string }> {
  if (submission.kind === 'build') {
    return { ok: true };
  }
  if (!artifact) return { ok: false, reason: 'The GitHub release artifact record is missing.' };
  const repo = String(submission.github_repo_full_name ?? '');
  const releaseId = Number(submission.github_release_id);
  const assetId = Number(artifact.github_asset_id);
  if (!repo || !Number.isFinite(releaseId) || !Number.isFinite(assetId)) {
    return { ok: false, reason: 'The submission is missing GitHub release metadata.' };
  }
  try {
    const fresh = await fetchReleaseMetadata(repo, releaseId, assetId);
    if (fresh.releaseId !== releaseId) return { ok: false, reason: 'The GitHub release changed after submission.' };
    if (fresh.assetId !== assetId) return { ok: false, reason: 'The GitHub release APK asset changed after submission.' };
    if (artifact.github_asset_name && fresh.assetName !== artifact.github_asset_name) {
      return { ok: false, reason: 'The GitHub release APK asset name changed after submission.' };
    }
    if (typeof artifact.size_bytes === 'number' && fresh.assetSize !== artifact.size_bytes) {
      return { ok: false, reason: 'The GitHub release APK size changed after submission.' };
    }
    const expectedDigest = `sha256:${String(submission.apk_sha256).toLowerCase()}`;
    if (fresh.assetDigest) {
      const normalized = fresh.assetDigest.toLowerCase();
      if (normalized !== expectedDigest) {
        return { ok: false, reason: 'The GitHub release asset digest no longer matches the scanned APK.' };
      }
    } else if (artifact.github_asset_digest) {
      const normalized = String(artifact.github_asset_digest).toLowerCase();
      if (normalized !== expectedDigest) {
        return { ok: false, reason: 'The GitHub release asset digest no longer matches the scanned APK.' };
      }
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : 'The GitHub release could not be re-verified.',
    };
  }
}

type PublicationContext = {
  admin: SupabaseClient;
  submission: Row;
  application: Row;
  developer: Row;
  scan: Row;
  artifact: Row;
  buffer: Buffer;
  decision: DecisionResultLike;
  policy: RiskPolicy;
  pendingRelease: Row;
  findings: Row[];
};

type DecisionResultLike = { decision: Decision; riskScore: number; reasons: string[]; blockingFindingRefs: string[] };

function scanApkInfo(scan: Row): Row {
  const info = (scan.apk_info ?? {}) as Row;
  return info && typeof info === 'object' ? info : {};
}

async function applyPublication(ctx: PublicationContext): Promise<{ published: boolean; publicDownloadUrl?: string }> {
  const { admin, submission, application, developer, scan, artifact, buffer, pendingRelease } = ctx;
  const info = scanApkInfo(scan);
  const nowIso = new Date().toISOString();
  const sha256 = String(submission.apk_sha256).toLowerCase();
  const packageName = String(info.package_name ?? submission.package_name ?? application.package_name);
  const versionName = String(info.version_name ?? submission.version_name ?? application.version_name);
  const versionCode = Number(info.version_code ?? submission.version_code ?? application.version_code);
  const minSdk = Number(info.min_sdk ?? application.min_sdk ?? 26);
  const targetSdkRaw = Number(info.target_sdk ?? application.target_sdk ?? 0);
  const targetSdk = Number.isInteger(targetSdkRaw) && targetSdkRaw >= minSdk && targetSdkRaw <= 100 ? targetSdkRaw : null;
  const permissions: string[] = Array.isArray(info.permissions) ? info.permissions.map(String).slice(0, 120) : [];
  const architectures: string[] = Array.isArray(info.architectures) ? info.architectures.map(String).slice(0, 20) : [];
  const size = buffer.length;

  let publicArtifactPath: string | null = null;
  let publicDownloadUrl: string | undefined;
  if (submission.kind === 'build') {
    await ensurePublicReleasesBucket(admin);
    const safeVersion = versionName.replace(/[^A-Za-z0-9._-]/g, '_');
    publicArtifactPath = `${developer.id}/${packageName}/${Date.now()}-${safeVersion}.apk`;
    const upload = await admin.storage.from('app-releases').upload(publicArtifactPath, buffer, {
      contentType: 'application/vnd.android.package-archive',
      cacheControl: '31536000',
      upsert: false,
    });
    if (upload.error) {
      throw new ApiError(500, `Could not store the public APK download. ${upload.error.message}`);
    }
    publicDownloadUrl = admin.storage.from('app-releases').getPublicUrl(publicArtifactPath).data.publicUrl;
  }

  const cleanupPublic = async () => {
    if (publicArtifactPath) {
      try {
        await admin.storage.from('app-releases').remove([publicArtifactPath]);
      } catch {
        // Best effort.
      }
    }
  };

  try {
    if (submission.kind === 'new_listing' || submission.kind === 'build') {
      if (application.status === 'published' && application.sha256 === sha256) {
        return { published: true, publicDownloadUrl };
      }
      const update: Row = {
        status: 'published',
        published_at: application.published_at ?? nowIso,
        version_name: versionName,
        version_code: versionCode,
        min_sdk: minSdk,
        target_sdk: targetSdk,
        supported_architectures: architectures.length ? architectures : application.supported_architectures,
        permissions: permissions.length ? permissions : application.permissions,
        download_size: size,
        sha256,
        last_updated_at: nowIso,
      };
      if (submission.kind === 'new_listing') {
        update.release_date = application.release_date ?? nowIso;
        update.release_notes = application.release_notes ?? pendingRelease.release_notes ?? null;
      }
      if (submission.kind === 'build') {
        const releaseNotes = typeof pendingRelease.release_notes === 'string' ? pendingRelease.release_notes : null;
        update.release_notes = releaseNotes ?? application.release_notes;
        update.release_date = nowIso;
        update.last_updated_at = nowIso;
      }
      // Bring the existing pending version row in line with verified scanner facts.
      const versions = await admin
        .from('application_versions')
        .select('id, version_code, sha256')
        .eq('application_id', application.id)
        .order('version_code', { ascending: false });
      if (versions.error) throw new ApiError(500, `Could not inspect release versions. ${versions.error.message}`);
      const matching = (versions.data ?? []).find((row: Row) => Number(row.version_code) === versionCode) ?? (versions.data ?? [])[0] ?? null;

      if (matching) {
        const versionUpdate: Row = {
          version_name: versionName,
          version_code: versionCode,
          min_sdk: minSdk,
          target_sdk: targetSdk,
          architectures: architectures.length ? architectures : undefined,
          permissions: permissions.length ? permissions : undefined,
          download_size: size,
          sha256,
          is_current: true,
        };
        if (submission.kind === 'build' && publicDownloadUrl) {
          versionUpdate.apk_download_url = publicDownloadUrl;
          versionUpdate.apk_asset_name = artifact.file_name ?? `${packageName}-${versionName}.apk`;
        }
        const versionUpdateResult = await admin.from('application_versions').update(versionUpdate).eq('id', matching.id);
        if (versionUpdateResult.error) throw new ApiError(500, `Could not update the verified release. ${versionUpdateResult.error.message}`);
      } else {
        const versionInsert = await admin.from('application_versions').insert({
          application_id: application.id,
          version_name: versionName,
          version_code: versionCode,
          release_notes: String(update.release_notes ?? ''),
          release_date: nowIso,
          min_sdk: minSdk,
          target_sdk: targetSdk,
          architectures,
          permissions,
          download_size: size,
          sha256,
          apk_asset_name: artifact.file_name ?? `${packageName}-${versionName}.apk`,
          apk_download_url: publicDownloadUrl ?? null,
          is_current: true,
        });
        if (versionInsert.error) throw new ApiError(500, `Could not save the verified release. ${versionInsert.error.message}`);
      }
      // Publish the listing only after the release row and public artifact are ready.
      const appUpdate = await admin.from('applications').update(update).eq('id', application.id);
      if (appUpdate.error) throw new ApiError(500, `Could not publish the listing. ${appUpdate.error.message}`);
      return { published: true, publicDownloadUrl };
    }

    // new_release: apply a pending update to an existing listing (and publish it if it was hidden).
    const versionInsert = await admin.from('application_versions').insert({
      application_id: application.id,
      version_name: versionName,
      version_code: versionCode,
      release_notes: String(pendingRelease.release_notes ?? ''),
      release_date: String(pendingRelease.release_date ?? nowIso),
      min_sdk: minSdk,
      target_sdk: targetSdk,
      architectures: architectures.length ? architectures : (Array.isArray(pendingRelease.architectures) ? pendingRelease.architectures : []),
      permissions: permissions.length ? permissions : (Array.isArray(pendingRelease.permissions) ? pendingRelease.permissions : []),
      download_size: size,
      sha256,
      github_release_url: pendingRelease.github_release_url ?? submission.github_release_url,
      github_tag: pendingRelease.github_tag ?? submission.github_tag,
      apk_asset_name: pendingRelease.apk_asset_name ?? submission.apk_asset_name,
      apk_download_url: pendingRelease.apk_download_url ?? null,
      is_current: true,
    }).select('id').single();
    if (versionInsert.error) {
      if (versionInsert.error.code === '23505') {
        throw new ApiError(409, `Version code ${versionCode} is already in this app's release history.`);
      }
      throw new ApiError(500, `Could not save the new release. ${versionInsert.error.message}`);
    }

    const appUpdate = await admin
      .from('applications')
      .update({
        status: 'published',
        published_at: application.published_at ?? nowIso,
        version_name: versionName,
        version_code: versionCode,
        min_sdk: minSdk,
        target_sdk: targetSdk,
        supported_architectures: architectures.length ? architectures : (Array.isArray(pendingRelease.architectures) ? pendingRelease.architectures : application.supported_architectures),
        permissions: permissions.length ? permissions : (Array.isArray(pendingRelease.permissions) ? pendingRelease.permissions : application.permissions),
        download_size: size,
        sha256,
        release_notes: pendingRelease.release_notes ?? application.release_notes,
        release_date: pendingRelease.release_date ?? nowIso,
        last_updated_at: pendingRelease.release_date ?? nowIso,
        github_release_url: pendingRelease.github_release_url ?? submission.github_release_url,
        github_release_id: pendingRelease.github_release_id ?? submission.github_release_id,
        github_tag: pendingRelease.github_tag ?? submission.github_tag,
        icon_url: pendingRelease.icon_url ?? application.icon_url,
      })
      .eq('id', application.id);
    if (appUpdate.error) {
      if (versionInsert.data?.id) await admin.from('application_versions').delete().eq('id', versionInsert.data.id);
      throw new ApiError(500, `Could not update the listing. ${appUpdate.error.message}`);
    }

    await admin
      .from('github_repositories')
      .update({ last_synced_at: nowIso })
      .eq('developer_id', developer.id)
      .eq('full_name', submission.github_repo_full_name ?? '');

    try {
      const { data: savedRows } = await admin.from('wishlists').select('user_id').eq('application_id', application.id);
      if (savedRows?.length) {
        const notifications = savedRows.map((row: Row) => ({
          user_id: row.user_id,
          title: `New release: ${application.name}`,
          body: `Version ${versionName} is ready to download.`,
          type: 'update',
          application_id: application.id,
        }));
        const notifyResult = await admin.from('notifications').insert(notifications);
        if (notifyResult.error) console.warn('Release notifications skipped:', notifyResult.error.message);
      }
    } catch (error) {
      console.warn('Release notifications skipped:', error instanceof Error ? error.message : String(error));
    }
    return { published: true, publicDownloadUrl };
  } catch (error) {
    await cleanupPublic();
    throw error;
  }
}

export async function finalizeSubmission(input: FinalizeInput): Promise<FinalizeResult> {
  const { admin, submissionId } = input;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(submissionId)) {
    fail('Submission id is not valid.', 400);
  }

  const { data: submissionData, error: submissionError } = await admin
    .from('verification_submissions')
    .select('*')
    .eq('id', submissionId)
    .maybeSingle();
  if (submissionError) throw new ApiError(500, `Could not load the submission. ${submissionError.message}`);
  if (!submissionData) fail('That verification submission was not found.', 404);
  const submission = submissionData as Row;

  const finalStatuses = new Set(['approved', 'rejected', 'manual_review']);
  if (!input.overrideDecision && finalStatuses.has(String(submission.status))) {
    return {
      submissionId,
      submissionRef: String(submission.submission_ref),
      decision: (submission.decision as Decision | null) ?? null,
      riskScore: submission.risk_score ?? null,
      status: String(submission.status),
      applicationId: submission.application_id ? String(submission.application_id) : null,
      published: Boolean(submission.published_at),
      reportRef: null,
      alreadyFinalized: true,
    };
  }
  if (input.overrideDecision && !['manual_review', 'scan_complete'].includes(String(submission.status))) {
    fail('Only a submission waiting for manual review can be overridden.', 409);
  }

  const [applicationRes, developerRes, scanRes, findingsRes, reportRes, artifactRes] = await Promise.all([
    submission.application_id
      ? admin.from('applications').select('*').eq('id', submission.application_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    admin.from('developers').select('*').eq('id', submission.developer_id).maybeSingle(),
    admin.from('security_scans').select('*').eq('submission_id', submissionId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    admin.from('security_findings').select('*').eq('submission_id', submissionId).order('created_at', { ascending: true }),
    admin.from('security_reports').select('*').eq('submission_id', submissionId).maybeSingle(),
    admin.from('app_release_artifacts').select('*').eq('submission_id', submissionId).maybeSingle(),
  ]);
  // Fail closed: a database read error must never be interpreted as "no findings".
  if (findingsRes.error) throw new ApiError(500, `Could not load security findings. ${findingsRes.error.message}`);
  if (scanRes.error) throw new ApiError(500, `Could not load the security scan. ${scanRes.error.message}`);
  if (applicationRes.error) throw new ApiError(500, `Could not load the listing. ${applicationRes.error.message}`);
  if (developerRes.error) throw new ApiError(500, `Could not load the developer. ${developerRes.error.message}`);
  if (artifactRes.error) throw new ApiError(500, `Could not load the release artifact. ${artifactRes.error.message}`);
  if (reportRes.error) throw new ApiError(500, `Could not load the security report. ${reportRes.error.message}`);

  const application = (applicationRes.data as Row | null) ?? null;
  const developer = (developerRes.data as Row | null) ?? null;
  const scan = (scanRes.data as Row | null) ?? null;
  const findings = (findingsRes.data ?? []) as Row[];
  const artifact = (artifactRes.data as Row | null) ?? null;
  const reportData = reportRes.data as Row | null;
  if (!application || !developer) fail('The listing or developer for this submission no longer exists.', 409);
  if (!scan) fail('The security scan has not produced a result yet.', 409);

  const policy = await loadActivePolicy(admin);
  const findingLikes: FindingLike[] = findings.map((finding) => ({
    finding_ref: String(finding.finding_ref),
    severity: String(finding.severity),
    confidence: String(finding.confidence),
    resolved: Boolean(finding.resolved),
    title: String(finding.title ?? ''),
  }));
  const summary = (scan.summary ?? {}) as Row;
  let computation = decideSubmission({
    findings: findingLikes,
    scan: {
      status: String(scan.status),
      static_status: String(scan.static_status),
      dynamic_status: String(scan.dynamic_status),
    },
    policy,
    signaturePresent: typeof summary.signature_present === 'boolean' ? summary.signature_present : Boolean(scan.apk_info?.signature_present),
  });
  let riskScore = computation.riskScore;

  if (input.overrideDecision) {
    computation = {
      decision: input.overrideDecision,
      riskScore,
      reasons: [input.overrideReason?.trim() || `Administrator decision (${input.decidedBy ?? 'admin'}).`],
      blockingFindingRefs: input.overrideDecision === 'approved' ? [] : computation.blockingFindingRefs,
    };
    riskScore = computeRiskScore(findingLikes, policy);
  }

  const decidedBy = input.decidedBy ?? 'system';
  let artifactBuffer: Buffer | null = null;
  const pendingRelease = (submission.pending_release ?? {}) as Row;

  // AI reviews suspicious code snippets and may hold an otherwise-approved app
  // for manual review. AI never overrides a deterministic rejection/manual
  // decision and never publishes by itself.
  const aiReport = reportData && reportData.ai_report && typeof reportData.ai_report === 'object'
    ? (reportData.ai_report as Row)
    : null;
  if (
    !input.overrideDecision &&
    computation.decision === 'approved' &&
    String(reportData?.ai_report_status ?? '') === 'validated' &&
    aiReport &&
    ['suspicious', 'malicious'].includes(String(aiReport.risk_assessment ?? ''))
  ) {
    const assessment = String(aiReport.risk_assessment);
    computation = {
      decision: 'manual_review',
      riskScore,
      reasons: [
        `AI suspicious-code review flagged this release as ${assessment}. A human reviewer must confirm the behaviour before publication.`,
      ],
      blockingFindingRefs: [],
    };
  }

  // An approval is only applied after the artifact and release are re-verified.
  if (computation.decision === 'approved') {
    const integrity = await verifyArtifactIntegrity(admin, submission, scan, artifact);
    if (!integrity.ok || !integrity.buffer) {
      computation = {
        decision: 'manual_review',
        riskScore,
        reasons: [`Publication was held: ${integrity.reason ?? 'artifact verification failed'}`],
        blockingFindingRefs: [],
      };
    } else {
      artifactBuffer = integrity.buffer;
      const releaseCheck = await verifyReleaseUnchanged(submission, artifact);
      if (!releaseCheck.ok) {
        computation = {
          decision: 'manual_review',
          riskScore,
          reasons: [`Publication was held: ${releaseCheck.reason ?? 'release metadata changed'}`],
          blockingFindingRefs: [],
        };
        artifactBuffer = null;
      }
    }
    if (computation.decision === 'approved' && submission.kind === 'build') {
      const buildId = String(pendingRelease.build_id ?? '');
      if (!buildId) {
        computation = {
          decision: 'manual_review',
          riskScore,
          reasons: ['Publication was held: the build record is missing.'],
          blockingFindingRefs: [],
        };
      } else {
        const { data: build } = await admin
          .from('apk_build_jobs')
          .select('id, status, artifact_sha256, developer_id, user_id')
          .eq('id', buildId)
          .maybeSingle();
        if (
          !build ||
          build.status !== 'succeeded' ||
          String(build.artifact_sha256 ?? '').toLowerCase() !== String(submission.apk_sha256).toLowerCase() ||
          build.developer_id !== submission.developer_id
        ) {
          computation = {
            decision: 'manual_review',
            riskScore,
            reasons: ['Publication was held: the build record no longer matches the scanned APK.'],
            blockingFindingRefs: [],
          };
        }
      }
    }
  }

  const decision = computation.decision;
  const nowIso = new Date().toISOString();
  const summaryText = summarize(decision, riskScore, findings, computation.reasons);
  const reportRef = reportData?.report_ref ? String(reportData.report_ref) : `rep_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
  let reportId = reportData?.id ? String(reportData.id) : null;

  if (!reportId) {
    const created = await admin
      .from('security_reports')
      .insert({
        submission_id: submissionId,
        scan_id: scan.id,
        report_ref: reportRef,
        status: 'draft',
        risk_score: riskScore,
        decision,
        summary: summaryText,
        deterministic_report: {
          status: scan.status,
          static_status: scan.static_status,
          dynamic_status: scan.dynamic_status,
          apk_info: scan.apk_info ?? {},
          summary,
        },
      })
      .select('id')
      .single();
    if (created.error || !created.data) throw new ApiError(500, `Could not create the security report. ${created.error?.message ?? ''}`.trim());
    reportId = String(created.data.id);
  }

  let applied = false;
  let failureReason: string | null = null;
  let publicDownloadUrl: string | undefined;

  if (decision === 'approved') {
    try {
      const publication = await applyPublication({
        admin,
        submission,
        application,
        developer,
        scan,
        artifact: artifact as Row,
        buffer: artifactBuffer as Buffer,
        decision: computation,
        policy,
        pendingRelease,
        findings,
      });
      applied = publication.published;
      publicDownloadUrl = publication.publicDownloadUrl;
    } catch (error) {
      failureReason = error instanceof Error ? error.message : 'Publication failed.';
    }
  } else {
    applied = true;
  }

  const decisionInsert = await admin.from('publishing_decisions').insert({
    submission_id: submissionId,
    application_id: application.id,
    decision,
    risk_score: riskScore,
    policy_version: policy.version,
    policy_snapshot: policy as unknown as Record<string, unknown>,
    reasons: computation.reasons,
    blocking_finding_refs: computation.blockingFindingRefs,
    decided_by: decidedBy,
    applied,
    applied_at: applied ? nowIso : null,
    failure_reason: failureReason,
  });
  if (decisionInsert.error) console.warn('Publishing decision insert failed:', decisionInsert.error.message);

  if (decision === 'approved' && !applied) {
    const message = failureReason ?? 'Publication could not be applied.';
    await admin
      .from('verification_submissions')
      .update({
        status: 'failed',
        decision: 'manual_review',
        decision_reason: message.slice(0, 1000),
        risk_score: riskScore,
        policy_version: policy.version,
        completed_at: nowIso,
      })
      .eq('id', submissionId);
    await admin
      .from('publishing_jobs')
      .update({
        status: 'failed',
        error_message: message.slice(0, 1000),
        validation_details: { stage: 'publish_failed', submission_ref: submission.submission_ref, decision, risk_score: riskScore },
        completed_at: nowIso,
      })
      .eq('submission_id', submissionId);
    throw new ApiError(500, `Security verification passed, but publication failed: ${message}`);
  }

  const finalStatus = decision === 'approved' ? 'approved' : decision === 'rejected' ? 'rejected' : 'manual_review';
  const submissionUpdate: Row = {
    status: finalStatus,
    decision,
    decision_reason: computation.reasons.join(' ').slice(0, 1000),
    risk_score: riskScore,
    policy_version: policy.version,
    completed_at: decision === 'manual_review' ? null : nowIso,
  };
  if (decision === 'approved') submissionUpdate.published_at = nowIso;
  await admin.from('verification_submissions').update(submissionUpdate).eq('id', submissionId);
  try {
    await admin
      .from('security_scans')
      .update({ decision, risk_score: riskScore, policy_version: policy.version })
      .eq('id', scan.id);
  } catch {
    // The submission decision is authoritative; scan mirror update is best effort.
  }

  if (decision === 'approved') {
    await admin
      .from('publishing_jobs')
      .update({
        status: 'published',
        error_message: null,
        validation_details: {
          stage: 'published',
          submission_ref: submission.submission_ref,
          verification_kind: submission.kind,
          decision,
          risk_score: riskScore,
          package_name: submission.package_name,
          version_name: submission.version_name,
          version_code: submission.version_code,
          sha256: submission.apk_sha256,
          size: submission.apk_size,
          public_download_url: publicDownloadUrl ?? null,
        },
        completed_at: nowIso,
      })
      .eq('submission_id', submissionId);
  } else if (decision === 'rejected') {
    await admin
      .from('publishing_jobs')
      .update({
        status: 'failed',
        error_message: summaryText.slice(0, 1000),
        validation_details: {
          stage: 'verification_rejected',
          submission_ref: submission.submission_ref,
          decision,
          risk_score: riskScore,
          blocking_findings: computation.blockingFindingRefs,
        },
        completed_at: nowIso,
      })
      .eq('submission_id', submissionId);
  } else {
    await admin
      .from('publishing_jobs')
      .update({
        status: 'processing',
        error_message: null,
        validation_details: {
          stage: 'manual_review',
          submission_ref: submission.submission_ref,
          decision,
          risk_score: riskScore,
        },
      })
      .eq('submission_id', submissionId);
  }

  if (decision !== 'approved' && ['new_listing', 'build'].includes(String(submission.kind))) {
    const appStatus = decision === 'rejected' ? 'rejected' : 'pending_review';
    if (application.status === 'pending_review' || application.status === 'draft') {
      await admin.from('applications').update({ status: appStatus, published_at: null }).eq('id', application.id);
    }
  } else if (decision !== 'approved' && submission.kind === 'new_release') {
    if (application.status === 'pending_review') {
      await admin.from('applications').update({ status: decision === 'rejected' ? 'rejected' : 'pending_review' }).eq('id', application.id);
    }
  }

  // Finalise the report and mint a fresh private report token (stored hashed only).
  const token = generateReportToken();
  const ttlHours = policy.report.token_ttl_hours;
  const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString();
  const reportUpdate = await admin
    .from('security_reports')
    .update({
      status: 'final',
      decision,
      risk_score: riskScore,
      summary: summaryText,
      token_hash: token.hash,
      token_expires_at: expiresAt,
      token_revoked_at: null,
      generated_at: nowIso,
    })
    .eq('id', reportId);
  if (reportUpdate.error) console.warn('Security report finalisation failed:', reportUpdate.error.message);

  await notifyDecision(admin, {
    submissionId,
    submissionRef: String(submission.submission_ref),
    applicationId: application.id,
    developerId: String(submission.developer_id),
    recipient: submission.developer_email ?? null,
    appName: String(application.name ?? (submission.metadata?.name as string | undefined) ?? 'Application'),
    decision,
    riskScore,
    findings: findings.map((finding) => ({
      severity: String(finding.severity),
      title: String(finding.title ?? ''),
      component: finding.component ? String(finding.component) : null,
    })),
    reportToken: token.token,
    reason: computation.reasons.join(' '),
  });

  return {
    submissionId,
    submissionRef: String(submission.submission_ref),
    decision,
    riskScore,
    status: finalStatus,
    applicationId: String(application.id),
    published: decision === 'approved' && applied,
    reportRef: String(reportRef),
  };
}

export async function revokeReportToken(admin: SupabaseClient, reportRef: string): Promise<boolean> {
  const { data, error } = await admin
    .from('security_reports')
    .update({ token_revoked_at: new Date().toISOString() })
    .eq('report_ref', reportRef)
    .select('id')
    .maybeSingle();
  if (error) throw new ApiError(500, `Could not revoke the report token. ${error.message}`);
  return Boolean(data);
}
