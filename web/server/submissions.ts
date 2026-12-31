import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { VERIFICATION_BUCKET } from './config.js';
import { fail } from './errors.js';

/**
 * Marker for artifacts that are not stored in Supabase Storage at all. The
 * worker and the publishing engine download them straight from the verified
 * GitHub asset URL and check the SHA-256 before trusting the bytes.
 */
export const GITHUB_ARTIFACT_BUCKET = 'github';
export const BUILD_ARTIFACT_BUCKET = 'apk-build-artifacts';
import { normalizePolicy, type RiskPolicy } from './risk.js';
import { sha256Hex } from './security.js';

function isMissingBucket(error: { message?: string } | null): boolean {
  const message = error?.message?.toLowerCase() ?? '';
  return message.includes('not found') || message.includes('does not exist');
}

export async function ensureVerificationBucket(admin: SupabaseClient): Promise<void> {
  const { data, error } = await admin.storage.getBucket(VERIFICATION_BUCKET);
  if (data && !error) return;
  if (error && !isMissingBucket(error)) return;
  await admin.storage.createBucket(VERIFICATION_BUCKET, {
    public: false,
    fileSizeLimit: 100 * 1024 * 1024,
    allowedMimeTypes: ['application/vnd.android.package-archive'],
  });
}

export async function loadActivePolicy(admin: SupabaseClient): Promise<RiskPolicy> {
  const { data, error } = await admin
    .from('security_policy_config')
    .select('policy, version')
    .eq('active', true)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    // Fail closed to the strict default policy if configuration cannot be read.
    console.warn('Security policy lookup failed, using strict defaults:', error.message);
    return normalizePolicy(null);
  }
  const policy = normalizePolicy(data?.policy ?? null);
  if (data && typeof data.version === 'number') policy.version = data.version;
  return policy;
}

export type QueueVerificationInput = {
  admin: SupabaseClient;
  developerId: string;
  userId: string | null;
  developerEmail: string | null;
  applicationId: string;
  kind: 'new_listing' | 'new_release' | 'build';
  releaseUrl: string | null;
  repoFullName?: string | null;
  tag?: string | null;
  releaseId?: number | null;
  assetName?: string | null;
  assetUrl?: string | null;
  assetId?: number | null;
  assetUpdatedAt?: string | null;
  assetDigest?: string | null;
  packageName: string;
  versionName: string;
  versionCode: number;
  apkSha256: string;
  apkSize: number;
  metadata: Record<string, unknown>;
  pendingRelease: Record<string, unknown>;
  artifactBuffer: Buffer;
  artifactKind: 'github_apk' | 'web_build_apk';
  /**
   * Existing private object to verify in place (studio builds live in
   * apk-build-artifacts already). When set, no second copy is uploaded.
   */
  artifactBucket?: string | null;
  artifactPath?: string | null;
  publishingJobId: string;
};

export type QueueVerificationResult = {
  submissionId: string;
  submissionRef: string;
  verificationJobId: string;
  correlationId: string;
  /** Supabase Storage path, or null when the artifact is fetched from GitHub. */
  storagePath: string | null;
};

async function notifyVerificationQueue(correlationId: string): Promise<void> {
  const token = process.env.GITHUB_WORKER_TOKEN || '';
  if (!token) return;
  const repo = process.env.GITHUB_WORKER_REPO || 'explorefaith/MeowPack';
  try {
    const response = await fetch(`https://api.github.com/repos/${repo}/dispatches`, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'MeowPack-Verification-Queue',
      },
      body: JSON.stringify({
        event_type: 'security-scan-queued',
        client_payload: { correlation_id: correlationId },
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) console.warn('Security scanner dispatch returned', response.status);
  } catch (error) {
    console.warn('Security scanner dispatch skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function queueVerification(input: QueueVerificationInput): Promise<QueueVerificationResult> {
  const { admin } = input;
  const normalizedSha = input.apkSha256.toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalizedSha)) fail('The APK checksum is invalid.', 500);

  // Duplicate APK detection across listings (same bytes already published/submitted elsewhere).
  const { data: duplicateVersion } = await admin
    .from('application_versions')
    .select('application_id')
    .eq('sha256', normalizedSha)
    .neq('application_id', input.applicationId)
    .limit(1)
    .maybeSingle();
  if (duplicateVersion) {
    fail('This exact APK file is already listed under another application. Publish your own build.', 409);
  }
  const { data: duplicateArtifact } = await admin
    .from('app_release_artifacts')
    .select('application_id')
    .eq('sha256', normalizedSha)
    .neq('application_id', input.applicationId)
    .is('deleted_at', null)
    .limit(1)
    .maybeSingle();
  if (duplicateArtifact) {
    fail('This exact APK file is already pending verification for another application.', 409);
  }

  const { data: active } = await admin
    .from('verification_submissions')
    .select('submission_ref, status')
    .eq('application_id', input.applicationId)
    .in('status', ['pending', 'under_review', 'scan_complete', 'manual_review'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (active) {
    fail(
      `A security verification is already in progress for this listing (${active.submission_ref}). Wait for its result before submitting another release.`,
      409,
    );
  }

  const submissionId = randomUUID();
  const submissionRef = `sub_${submissionId.replace(/-/g, '').slice(0, 20)}`;
  const correlationId = `ver_${randomUUID()}`;
  const idempotencyKey = sha256Hex(
    `${input.kind}:${input.applicationId}:${normalizedSha}:${input.releaseId ?? 'build'}`,
  );

  // Artifact location. GitHub releases are never copied into Supabase Storage
  // (the free-tier upload cap rejects large APKs): the worker and the
  // publishing engine download the asset from GitHub and verify its SHA-256.
  // Studio builds are verified in place from the private object the build
  // worker already uploaded. Only a build without a reusable object falls back
  // to a stored copy, which this function then owns and cleans up.
  let storageBucket: string = GITHUB_ARTIFACT_BUCKET;
  let storagePath: string | null = null;
  let uploadedByUs = false;
  if (input.artifactKind === 'github_apk') {
    if (!input.assetUrl) fail('The GitHub release asset URL is missing. Re-submit the release.', 500);
  } else if (input.artifactBucket && input.artifactPath) {
    storageBucket = input.artifactBucket;
    storagePath = input.artifactPath;
  } else {
    storageBucket = VERIFICATION_BUCKET;
    storagePath = `${input.developerId}/${submissionRef}/source.apk`;
    await ensureVerificationBucket(admin);
    const upload = await admin.storage.from(VERIFICATION_BUCKET).upload(storagePath, input.artifactBuffer, {
      contentType: 'application/vnd.android.package-archive',
      cacheControl: '0',
      upsert: false,
    });
    if (upload.error) {
      const uploadMessage = upload.error.message ?? '';
      const uploadStatus = (upload.error as { statusCode?: number }).statusCode;
      if (uploadMessage.toLowerCase().includes('already exists')) {
        fail('This release has already been submitted for verification.', 409);
      }
      if (uploadStatus === 413 || /payload too large|entity too large|exceeded the maximum allowed size/i.test(uploadMessage)) {
        fail(
          'The APK is larger than the storage upload limit configured for this deployment. Reduce the APK size or raise the private bucket / project storage limit.',
          413,
        );
      }
      throw new Error(`Could not store the APK for verification. ${uploadMessage}`);
    }
    uploadedByUs = true;
  }

  try {
    const submissionInsert = await admin
      .from('verification_submissions')
      .insert({
        id: submissionId,
        submission_ref: submissionRef,
        application_id: input.applicationId,
        developer_id: input.developerId,
        user_id: input.userId,
        developer_email: input.developerEmail,
        kind: input.kind,
        github_release_url: input.releaseUrl,
        github_repo_full_name: input.repoFullName ?? null,
        github_tag: input.tag ?? null,
        github_release_id: input.releaseId ?? null,
        apk_asset_name: input.assetName ?? null,
        apk_asset_url: input.assetUrl ?? null,
        apk_sha256: normalizedSha,
        apk_size: input.apkSize,
        package_name: input.packageName,
        version_name: input.versionName,
        version_code: input.versionCode,
        status: 'pending',
        metadata: input.metadata,
        pending_release: input.pendingRelease,
        idempotency_key: idempotencyKey,
        correlation_id: correlationId,
      })
      .select('id')
      .single();
    if (submissionInsert.error || !submissionInsert.data) {
      if (submissionInsert.error?.code === '23505') {
        fail('This release has already been submitted for verification.', 409);
      }
      throw new Error(`Could not create the verification submission. ${submissionInsert.error?.message ?? ''}`.trim());
    }

    const artifactInsert = await admin.from('app_release_artifacts').insert({
      submission_id: submissionId,
      application_id: input.applicationId,
      developer_id: input.developerId,
      kind: input.artifactKind,
      source_url: input.assetUrl ?? input.releaseUrl,
      storage_bucket: storageBucket,
      storage_path: storagePath,
      file_name: input.assetName ?? `${input.packageName}-${input.versionName}.apk`,
      size_bytes: input.apkSize,
      sha256: normalizedSha,
      github_release_id: input.releaseId ?? null,
      github_asset_id: input.assetId ?? null,
      github_asset_name: input.assetName ?? null,
      github_asset_updated_at: input.assetUpdatedAt ?? null,
      github_asset_digest: input.assetDigest ?? null,
    });
    if (artifactInsert.error) {
      throw new Error(`Could not record the release artifact. ${artifactInsert.error.message}`);
    }

    const verificationJob = await admin
      .from('verification_jobs')
      .insert({
        submission_id: submissionId,
        status: 'queued',
        priority: input.kind === 'new_release' ? 1 : 0,
        max_attempts: 3,
        correlation_id: correlationId,
      })
      .select('id')
      .single();
    if (verificationJob.error || !verificationJob.data) {
      throw new Error(`Could not queue security verification. ${verificationJob.error?.message ?? ''}`.trim());
    }

    await admin
      .from('publishing_jobs')
      .update({
        submission_id: submissionId,
        status: 'processing',
        error_message: null,
        validation_details: {
          stage: 'verification_queued',
          submission_ref: submissionRef,
          verification_kind: input.kind,
          package_name: input.packageName,
          version_name: input.versionName,
          version_code: input.versionCode,
          sha256: normalizedSha,
          size: input.apkSize,
        },
      })
      .eq('id', input.publishingJobId);

    void notifyVerificationQueue(correlationId);

    return {
      submissionId,
      submissionRef,
      verificationJobId: String(verificationJob.data.id),
      correlationId,
      storagePath,
    };
  } catch (error) {
    try {
      if (uploadedByUs && storagePath) {
        await admin.storage.from(VERIFICATION_BUCKET).remove([storagePath]);
      }
      await admin.from('verification_jobs').delete().eq('submission_id', submissionId);
      await admin.from('app_release_artifacts').delete().eq('submission_id', submissionId);
      await admin.from('verification_submissions').delete().eq('id', submissionId);
    } catch {
      // Best-effort cleanup.
    }
    throw error;
  }
}
