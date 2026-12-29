#!/usr/bin/env node
/**
 * MeowPack Web-to-APK build worker.
 *
 * Polls public.apk_build_jobs for queued work, builds each project in a fresh
 * isolated workspace, uploads the signed APK to private storage and records
 * real stage progress, logs and validation metadata back on the job row.
 */
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { loadEnvFile, getEnv, requireEnv } from './env.mjs';
import { BUILD_BUCKETS, BuildError, LIMITS } from './constants.mjs';
import { buildProject, createWorkspace, removeWorkspace } from './build.mjs';
import { startHealthServer } from './health.mjs';

loadEnvFile();

const SUPABASE_URL = requireEnv('SUPABASE_URL');
const SUPABASE_SERVICE_ROLE_KEY = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
const WORKER_ID = getEnv('WORKER_ID', `meowpack-worker-${randomUUID().slice(0, 8)}`);
const POLL_MS = Math.max(250, Number(getEnv('WORKER_POLL_MS', '1500')) || 1500);
const CONCURRENCY = Math.max(1, Math.min(8, Number(getEnv('WORKER_CONCURRENCY', '1')) || 1));
const STALE_MINUTES = Math.max(5, Number(getEnv('WORKER_STALE_MINUTES', '20')) || 20);
const BUILD_TIMEOUT_MS = Math.max(60000, Number(getEnv('BUILD_TIMEOUT_MS', String(10 * 60 * 1000))) || 600000);
const DRAIN = /^(1|true|yes)$/i.test(getEnv('WORKER_DRAIN', ''));

const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class JobReporter {
  constructor(job) {
    this.job = job;
    this.logs = Array.isArray(job.logs) ? [...job.logs] : [];
    this.stage = job.stage || 'extracting';
    this.progress = Number.isFinite(job.progress) ? job.progress : 8;
    this.analysis = job.analysis ?? null;
    this.chain = Promise.resolve();
    this.timer = null;
    this.closed = false;
  }

  pushLog(level, message, stage = null) {
    const entry = {
      at: new Date().toISOString(),
      level: ['info', 'warning', 'error', 'success'].includes(level) ? level : 'info',
      message: String(message ?? '').slice(0, LIMITS.MAX_LOG_MESSAGE_LENGTH),
    };
    if (stage) entry.stage = stage;
    this.logs.push(entry);
    if (this.logs.length > LIMITS.MAX_LOG_ENTRIES) {
      this.logs = this.logs.slice(-LIMITS.MAX_LOG_ENTRIES);
    }
  }

  logger(level, message) {
    if (this.closed) return;
    this.pushLog(level, message, this.stage);
    this.scheduleFlush();
  }

  scheduleFlush() {
    if (this.timer || this.closed) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.queueUpdate({
        stage: this.stage,
        progress: this.progress,
        logs: this.logs,
        ...(this.analysis ? { analysis: this.analysis } : {}),
      });
    }, 450);
    if (typeof this.timer.unref === 'function') this.timer.unref();
  }

  stageChange(stage, progress, message = null) {
    if (this.closed) return;
    this.stage = stage;
    this.progress = Math.max(0, Math.min(100, Math.round(progress)));
    if (message) this.pushLog('info', message, stage);
    this.flushNow();
  }

  setAnalysis(analysis) {
    this.analysis = analysis;
    this.scheduleFlush();
  }

  queueUpdate(patch) {
    const snapshot = {
      ...patch,
      logs: patch.logs ? [...patch.logs] : undefined,
      updated_at: new Date().toISOString(),
    };
    this.chain = this.chain.then(async () => {
      const { error } = await admin.from('apk_build_jobs').update(snapshot).eq('id', this.job.id);
      if (error) console.error(`[${this.job.id}] Job update failed:`, error.message);
    });
    return this.chain;
  }

  flushNow(extra = {}) {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.closed) return this.chain;
    return this.queueUpdate({
      stage: this.stage,
      progress: this.progress,
      logs: this.logs,
      ...(this.analysis ? { analysis: this.analysis } : {}),
      ...extra,
    });
  }

  async close(extra = {}) {
    if (this.closed) return this.chain;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const finalUpdate = this.queueUpdate({
      stage: this.stage,
      progress: this.progress,
      logs: this.logs,
      ...(this.analysis ? { analysis: this.analysis } : {}),
      ...extra,
    });
    this.closed = true;
    return finalUpdate;
  }
}

async function downloadUpload(storagePath, destination, maxBytes, label) {
  const { data, error } = await admin.storage.from(BUILD_BUCKETS.uploads).download(storagePath);
  if (error || !data) {
    throw new BuildError(`Could not download the uploaded ${label} from storage. ${error?.message ?? ''}`.trim(), {
      stage: 'extracting',
    });
  }
  const buffer = Buffer.from(await data.arrayBuffer());
  if (!buffer.length) throw new BuildError(`The uploaded ${label} is empty.`, { stage: 'extracting' });
  if (maxBytes && buffer.length > maxBytes) {
    throw new BuildError(`The uploaded ${label} is too large for the build pipeline.`, { stage: 'extracting' });
  }
  await writeFile(destination, buffer, { mode: 0o600 });
  return buffer.length;
}

async function processJob(job) {
  const startedAt = Date.now();
  const reporter = new JobReporter(job);
  let workspace = '';

  try {
    const expectedPrefix = `${job.user_id}/${job.id}/`;
    if (!job.upload_path || !String(job.upload_path).startsWith(expectedPrefix)) {
      throw new BuildError('The build job has an invalid upload reference.', { stage: 'extracting' });
    }

    reporter.stageChange('extracting', 8, 'Build worker started. Downloading the uploaded project.');
    workspace = await createWorkspace();
    const zipPath = path.join(workspace, 'project.zip');
    const zipSize = await downloadUpload(
      job.upload_path,
      zipPath,
      LIMITS.MAX_PROJECT_ZIP_BYTES,
      'project archive',
    );
    reporter.logger('info', `Downloaded project archive (${(zipSize / 1024).toFixed(0)} KB).`);

    let iconPath = null;
    if (job.icon_path) {
      if (!String(job.icon_path).startsWith(expectedPrefix)) {
        throw new BuildError('The build job has an invalid icon reference.', { stage: 'extracting' });
      }
      iconPath = path.join(workspace, 'icon.png');
      await downloadUpload(job.icon_path, iconPath, LIMITS.MAX_ICON_BYTES, 'application icon');
      reporter.logger('info', 'Downloaded the custom application icon.');
    }

    let splashPath = null;
    if (job.splash_path) {
      if (!String(job.splash_path).startsWith(expectedPrefix)) {
        throw new BuildError('The build job has an invalid splash reference.', { stage: 'extracting' });
      }
      splashPath = path.join(workspace, 'splash.png');
      await downloadUpload(job.splash_path, splashPath, LIMITS.MAX_SPLASH_BYTES, 'splash screen');
      reporter.logger('info', 'Downloaded the custom splash screen.');
    }

    const result = await buildProject({
      workspace,
      zipPath,
      iconPath,
      splashPath,
      config: job.config || {},
      entryPath: job.entry_path || job.config?.entryPath || '',
      logger: (level, message) => reporter.logger(level, message),
      onStage: (stage, progress, message) => reporter.stageChange(stage, progress, message),
      onAnalysis: (analysis) => reporter.setAnalysis(analysis),
      timeoutMs: BUILD_TIMEOUT_MS,
    });

    // Respect a cancellation requested while the build was running.
    const { data: current } = await admin.from('apk_build_jobs').select('status').eq('id', job.id).maybeSingle();
    if (!current || current.status === 'cancelled') {
      reporter.pushLog('warning', 'Build was cancelled by the developer before completion.', reporter.stage);
      if (current) await reporter.close({ status: 'cancelled', completed_at: new Date().toISOString() });
      return;
    }

    reporter.stageChange('validating', 97, 'Uploading the signed APK to secure artifact storage.');
    const artifactPath = `${job.user_id}/${job.id}/app.apk`;
    const apkBuffer = await readFile(result.apkPath);
    const uploadResult = await admin.storage
      .from(BUILD_BUCKETS.artifacts)
      .upload(artifactPath, apkBuffer, {
        contentType: 'application/vnd.android.package-archive',
        cacheControl: 'private, max-age=0',
        upsert: true,
      });
    if (uploadResult.error) {
      throw new BuildError(`Could not store the built APK. ${uploadResult.error.message}`, { stage: 'validating' });
    }
    reporter.logger('success', `Stored signed APK artifact (${(result.metadata.size / 1048576).toFixed(2)} MB).`);

    const durationMs = Date.now() - startedAt;
    reporter.stageChange('completed', 100, 'Build completed.');
    await reporter.close({
      status: 'succeeded',
      stage: 'completed',
      progress: 100,
      error_message: null,
      artifact_path: artifactPath,
      artifact_size: result.metadata.size,
      artifact_sha256: result.metadata.sha256,
      apk_package: result.metadata.packageName,
      apk_version_name: result.metadata.versionName,
      apk_version_code: result.metadata.versionCode,
      apk_min_sdk: result.metadata.minSdk,
      apk_target_sdk: result.metadata.targetSdk,
      apk_permissions: result.metadata.permissions,
      duration_ms: durationMs,
      completed_at: new Date().toISOString(),
      result: {
        packageName: result.metadata.packageName,
        versionName: result.metadata.versionName,
        versionCode: result.metadata.versionCode,
        minSdk: result.metadata.minSdk,
        targetSdk: result.metadata.targetSdk,
        permissions: result.metadata.permissions,
        architectures: result.metadata.architectures,
        label: result.metadata.label,
        launchableActivity: result.metadata.launchableActivity,
        entryPath: result.metadata.entryPath,
        sha256: result.metadata.sha256,
        size: result.metadata.size,
        certificateSha256: result.metadata.certificateSha256,
        durationMs,
        builtAt: new Date().toISOString(),
        workerId: WORKER_ID,
        signing: { scheme: 'v1/v2/v3 (apksigner)', certificateSha256: result.metadata.certificateSha256 },
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!(error instanceof BuildError)) console.error(`[${job.id}] Unexpected build error:`, error);
    reporter.pushLog('error', message, reporter.stage);
    await reporter.close({
      status: 'failed',
      error_message: message.slice(0, 1500),
      duration_ms: Date.now() - startedAt,
      completed_at: new Date().toISOString(),
    });
  } finally {
    await removeWorkspace(workspace);
  }
}

async function recoverStaleJobs() {
  try {
    const { data, error } = await admin.rpc('recover_stale_apk_build_jobs', { p_timeout_minutes: STALE_MINUTES });
    if (error) {
      console.warn('Stale build recovery skipped:', error.message);
    } else if (Number(data) > 0) {
      console.log(`Recovered ${data} stale build job${Number(data) === 1 ? '' : 's'}.`);
    }
  } catch (error) {
    console.warn('Stale build recovery failed:', error?.message ?? error);
  }
}

let stopping = false;
const active = new Set();

async function claimNext() {
  const { data, error } = await admin.rpc('claim_apk_build_job', { p_worker_id: WORKER_ID });
  if (error) {
    console.error('Could not claim a build job:', error.message);
    return null;
  }
  if (Array.isArray(data)) return data[0] ?? null;
  return data ?? null;
}

function startJob(job) {
  console.log(`[${job.id}] Claimed build for ${job.config?.name || job.project_name || 'project'}.`);
  const promise = processJob(job)
    .catch((error) => console.error(`[${job.id}] Worker loop error:`, error))
    .finally(() => {
      active.delete(promise);
      console.log(`[${job.id}] Finished.`);
    });
  active.add(promise);
}

async function main() {
  console.log(`MeowPack APK worker ${WORKER_ID} started (concurrency ${CONCURRENCY}, poll ${POLL_MS}ms${DRAIN ? ', drain mode' : ''}).`);
  const portValue = Number(getEnv('PORT', '0'));
  const healthServer = Number.isInteger(portValue) && portValue > 0
    ? startHealthServer({ port: portValue, workerId: WORKER_ID, isStopping: () => stopping })
    : null;
  if (healthServer) console.log(`Health endpoint listening on 0.0.0.0:${portValue}.`);
  await recoverStaleJobs();
  const recoveryTimer = setInterval(recoverStaleJobs, 5 * 60 * 1000);
  if (typeof recoveryTimer.unref === 'function') recoveryTimer.unref();

  while (!stopping || active.size > 0) {
    if (!stopping && active.size < CONCURRENCY) {
      const job = await claimNext();
      if (job) {
        startJob(job);
        continue;
      }
      if (DRAIN && active.size === 0) break;
    }
    await sleep(POLL_MS);
  }
  clearInterval(recoveryTimer);
  await Promise.allSettled([...active]);
  if (healthServer) await new Promise((resolve) => healthServer.close(resolve));
  console.log('Worker stopped.');
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (!stopping) console.log(`Received ${signal}; finishing active builds before stopping.`);
    stopping = true;
  });
}

main().catch((error) => {
  console.error('Worker crashed:', error);
  process.exit(1);
});
