import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PACKAGE_NAME = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;
const VERSION_NAME = /^[0-9]+(\.[0-9]+){0,3}([-+][A-Za-z0-9.-]+)?$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const SAFE_PATH = /^[A-Za-z0-9._/-]+$/;

const UPLOAD_BUCKET = 'apk-build-uploads';
const ARTIFACT_BUCKET = 'apk-build-artifacts';
const ASSET_BUCKET = 'app-assets';

const MAX_ZIP_BYTES = 50 * 1024 * 1024;
const MAX_ICON_BYTES = 2 * 1024 * 1024;
const MAX_SPLASH_BYTES = 6 * 1024 * 1024;
const MAX_PUBLISH_ASSET_BYTES = 2.5 * 1024 * 1024;

type ApiBody = Record<string, unknown>;
export type ApiResult = { status: number; body: Record<string, unknown> };

type DeveloperRow = { id: string; user_id: string; name: string; slug: string };

type BuildJobRow = {
  id: string;
  developer_id: string;
  user_id: string;
  project_name: string;
  project_filename: string | null;
  entry_path: string | null;
  upload_path: string;
  project_size: number;
  icon_path: string | null;
  splash_path: string | null;
  config: Record<string, unknown>;
  analysis: Record<string, unknown> | null;
  status: 'uploading' | 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  stage: string;
  progress: number;
  logs: Array<Record<string, unknown>>;
  error_message: string | null;
  result: Record<string, unknown> | null;
  artifact_path: string | null;
  artifact_size: number | null;
  artifact_sha256: string | null;
  apk_package: string | null;
  apk_version_name: string | null;
  apk_version_code: number | null;
  apk_min_sdk: number | null;
  apk_target_sdk: number | null;
  apk_permissions: string[] | null;
  duration_ms: number | null;
  worker_id: string | null;
  attempts: number;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  completed_at: string | null;
};

class ApiError extends Error {
  status: number;
  errors?: string[];

  constructor(status: number, message: string, errors?: string[]) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

function fail(message: string, status = 400, errors?: string[]): never {
  throw new ApiError(status, message, errors);
}

function env(name: string): string {
  const value = process.env[name];
  if (!value) fail(`The server is missing the ${name} variable.`, 500);
  return value;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function requiredText(value: unknown, label: string, min: number, max: number): string {
  const clean = text(value);
  if (clean.length < min || clean.length > max) fail(`${label} must be between ${min} and ${max} characters.`);
  return clean;
}

function bool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return fallback;
}

function uuid(value: unknown, label: string): string {
  const clean = text(value);
  if (!UUID.test(clean)) fail(`${label} is not valid.`);
  return clean;
}

function safeRelativePath(value: unknown): string | null {
  const clean = text(value).replace(/^\.?\/+/, '');
  if (!clean) return '';
  if (clean.includes('\0') || clean.includes('\\')) return null;
  if (clean.startsWith('/') || /^[A-Za-z]:/.test(clean)) return null;
  if (!SAFE_PATH.test(clean)) return null;
  const parts = clean.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) return null;
  if (parts.length > 24) return null;
  return parts.join('/');
}

type NormalizedConfig = {
  name: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  developerName: string;
  description: string;
  themeColor: string;
  backgroundColor: string;
  orientation: 'portrait' | 'landscape' | 'auto';
  fullscreen: boolean;
  statusBarVisible: boolean;
  navBarBehavior: 'visible' | 'hidden' | 'immersive';
  internetPermission: boolean;
  keepScreenAwake: boolean;
  showSplash: boolean;
  entryPath: string;
};

function validateConfig(input: unknown): NormalizedConfig {
  const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const errors: string[] = [];

  const name = text(raw.name);
  if (name.length < 2 || name.length > 80) errors.push('Application name must be between 2 and 80 characters.');

  const packageName = text(raw.packageName);
  if (!PACKAGE_NAME.test(packageName) || packageName.length > 120) {
    errors.push('Package name must look like com.developer.app and use letters, numbers and dots.');
  } else if (packageName.toLowerCase() === 'com.elvett.app') {
    errors.push('com.elvett.app is reserved for the MeowPack app itself. Choose another package name.');
  }

  const versionName = text(raw.versionName) || '1.0.0';
  if (!VERSION_NAME.test(versionName) || versionName.length > 40) {
    errors.push('Version must be a number such as 1.0.0 (up to four dot-separated parts).');
  }

  const versionCode = Number(raw.versionCode);
  if (!Number.isInteger(versionCode) || versionCode < 1 || versionCode > 2100000000) {
    errors.push('Version code must be a whole number between 1 and 2100000000.');
  }

  const developerName = text(raw.developerName);
  if (developerName.length < 2 || developerName.length > 60) {
    errors.push('Developer name must be between 2 and 60 characters.');
  }

  const description = text(raw.description);
  if (description.length > 4000) errors.push('Description must be 4000 characters or fewer.');

  const themeColor = (text(raw.themeColor) || '#9A6B43').toUpperCase();
  if (!HEX_COLOR.test(themeColor)) errors.push('Theme color must be a #RRGGBB hex color.');
  const backgroundColor = (text(raw.backgroundColor) || '#FFFFFF').toUpperCase();
  if (!HEX_COLOR.test(backgroundColor)) errors.push('Background color must be a #RRGGBB hex color.');

  const orientation = text(raw.orientation) || 'auto';
  if (!['portrait', 'landscape', 'auto'].includes(orientation)) {
    errors.push('Screen orientation must be portrait, landscape or auto.');
  }

  const navBarBehavior = text(raw.navBarBehavior) || 'visible';
  if (!['visible', 'hidden', 'immersive'].includes(navBarBehavior)) {
    errors.push('Navigation bar behavior must be visible, hidden or immersive.');
  }

  const entryPath = safeRelativePath(raw.entryPath ?? '');
  if (entryPath === null) errors.push('Entry point path is not valid.');
  if (entryPath && !entryPath.toLowerCase().endsWith('.html')) errors.push('Entry point must be an HTML file.');

  if (errors.length) fail(errors[0], 400, errors);

  return {
    name,
    packageName,
    versionName,
    versionCode,
    developerName,
    description,
    themeColor,
    backgroundColor,
    orientation: orientation as NormalizedConfig['orientation'],
    fullscreen: bool(raw.fullscreen, false),
    statusBarVisible: bool(raw.statusBarVisible, true),
    navBarBehavior: navBarBehavior as NormalizedConfig['navBarBehavior'],
    internetPermission: bool(raw.internetPermission, false),
    keepScreenAwake: bool(raw.keepScreenAwake, false),
    showSplash: bool(raw.showSplash, false),
    entryPath: entryPath ?? '',
  };
}

function isMissingBucket(error: { message?: string } | null): boolean {
  const message = error?.message?.toLowerCase() ?? '';
  return message.includes('not found') || message.includes('does not exist');
}

async function ensureBucket(
  admin: SupabaseClient,
  id: string,
  options: { public: boolean; fileSizeLimit: number; allowedMimeTypes: string[] },
): Promise<void> {
  const { data, error } = await admin.storage.getBucket(id);
  if (data && !error) return;
  if (error && !isMissingBucket(error)) return;
  await admin.storage.createBucket(id, {
    public: options.public,
    fileSizeLimit: options.fileSizeLimit,
    allowedMimeTypes: options.allowedMimeTypes,
  });
}

async function ensureStudioBuckets(admin: SupabaseClient): Promise<void> {
  await ensureBucket(admin, UPLOAD_BUCKET, {
    public: false,
    fileSizeLimit: 60 * 1024 * 1024,
    allowedMimeTypes: ['application/zip', 'application/x-zip-compressed', 'image/png', 'image/jpeg', 'image/webp'],
  });
  await ensureBucket(admin, ARTIFACT_BUCKET, {
    public: false,
    fileSizeLimit: 100 * 1024 * 1024,
    allowedMimeTypes: ['application/vnd.android.package-archive', 'image/png'],
  });
}

type Context = { user: User; admin: SupabaseClient };

async function authenticate(authorization: string | undefined): Promise<Context> {
  if (!authorization?.startsWith('Bearer ')) fail('Sign in to open the Web-to-APK Studio.', 401);
  const token = authorization.slice(7).trim();
  if (!token) fail('Sign in to open the Web-to-APK Studio.', 401);

  const url = env('SUPABASE_URL');
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
  if (!anonKey || !serviceKey) fail('The server is missing Supabase keys.', 500);

  const authClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user) fail('Your session has ended. Sign in again.', 401);

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return { user: data.user, admin };
}

async function requireDeveloper(admin: SupabaseClient, userId: string): Promise<DeveloperRow> {
  const { data, error } = await admin
    .from('developers')
    .select('id, user_id, name, slug')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new ApiError(500, `Could not load your developer profile. ${error.message}`);
  if (!data) fail('Create your developer account before using the Web-to-APK Studio.', 403);
  return data as DeveloperRow;
}

async function getOwnedJob(admin: SupabaseClient, developer: DeveloperRow, jobIdInput: unknown): Promise<BuildJobRow> {
  const id = uuid(jobIdInput, 'Build job');
  const { data, error } = await admin.from('apk_build_jobs').select('*').eq('id', id).maybeSingle();
  if (error) throw new ApiError(500, `Could not load that build. ${error.message}`);
  if (!data) fail('That build was not found.', 404);
  const job = data as BuildJobRow;
  if (job.developer_id !== developer.id || job.user_id !== developer.user_id) {
    fail('You do not have access to that build.', 403);
  }
  return job;
}

// The security verifier reads studio APKs in place from the artifact object,
// so a build that is still being verified (or waiting for a reviewer) must keep
// it. Deleting or rebuilding it would break publication after approval.
async function assertBuildNotUnderVerification(admin: SupabaseClient, jobId: string): Promise<void> {
  const { data, error } = await admin
    .from('verification_submissions')
    .select('submission_ref')
    .eq('kind', 'build')
    .filter('pending_release->>build_id', 'eq', jobId)
    .in('status', ['pending', 'under_review', 'scan_complete', 'manual_review'])
    .limit(1)
    .maybeSingle();
  if (error) {
    throw new ApiError(500, `Could not confirm this build is not under security verification. ${error.message}`);
  }
  if (data) {
    fail(
      `This build is still under security verification (${String(data.submission_ref)}). Wait for the result before deleting or rebuilding it.`,
      409,
    );
  }
}

type StoredFileInfo = { name: string; size: number };

async function listJobFolder(admin: SupabaseClient, userId: string, jobId: string): Promise<Map<string, StoredFileInfo>> {
  const { data, error } = await admin.storage.from(UPLOAD_BUCKET).list(`${userId}/${jobId}`, { limit: 50 });
  if (error) throw new ApiError(500, `Could not inspect the uploaded files. ${error.message}`);
  const map = new Map<string, StoredFileInfo>();
  for (const entry of data ?? []) {
    const meta = (entry.metadata ?? {}) as Record<string, unknown>;
    const sizeValue = meta.size ?? meta.contentLength ?? 0;
    const size = typeof sizeValue === 'number' ? sizeValue : Number(sizeValue) || 0;
    map.set(entry.name, { name: entry.name, size });
  }
  return map;
}

function publicJob(job: BuildJobRow): Record<string, unknown> {
  return {
    id: job.id,
    projectName: job.project_name,
    projectFilename: job.project_filename,
    entryPath: job.entry_path,
    uploadSize: job.project_size,
    config: job.config,
    analysis: job.analysis,
    status: job.status,
    stage: job.stage,
    progress: job.progress,
    logs: job.logs ?? [],
    errorMessage: job.error_message,
    result: job.result,
    artifactSize: job.artifact_size,
    artifactSha256: job.artifact_sha256,
    apkPackage: job.apk_package,
    apkVersionName: job.apk_version_name,
    apkVersionCode: job.apk_version_code,
    apkMinSdk: job.apk_min_sdk,
    apkTargetSdk: job.apk_target_sdk,
    apkPermissions: job.apk_permissions ?? [],
    durationMs: job.duration_ms,
    workerId: job.worker_id,
    attempts: job.attempts,
    hasIcon: Boolean(job.icon_path),
    hasSplash: Boolean(job.splash_path),
    downloadAvailable: job.status === 'succeeded' && Boolean(job.artifact_path),
    createdAt: job.created_at,
    updatedAt: job.updated_at,
    startedAt: job.started_at,
    completedAt: job.completed_at,
  };
}

async function notifyBuildQueue(): Promise<void> {
  const token = process.env.GITHUB_WORKER_TOKEN || '';
  if (!token) return;
  const repo = process.env.GITHUB_WORKER_REPO || 'explorefaith/MeowPack';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const response = await fetch(`https://api.github.com/repos/${repo}/dispatches`, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'MeowPack-APK-Studio',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ event_type: 'apk-build-queued' }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) console.warn('APK worker dispatch returned', response.status);
  } catch (error) {
    console.warn('APK worker dispatch skipped:', error instanceof Error ? error.message : String(error));
  }
}

/* Actions ------------------------------------------------------------------ */

async function prepareBuild(ctx: Context, body: ApiBody): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  await ensureStudioBuckets(ctx.admin);

  const project = (body.project && typeof body.project === 'object' ? body.project : {}) as Record<string, unknown>;
  const filename = requiredText(project.filename, 'Project filename', 1, 180);
  const projectSize = Number(project.size);
  if (!Number.isFinite(projectSize) || projectSize <= 0) fail('The project archive is empty.');
  if (projectSize > MAX_ZIP_BYTES) fail('Project archives are limited to 50 MB.');
  if (!filename.toLowerCase().endsWith('.zip')) fail('Upload your project as a .zip archive.');

  const icon = body.icon && typeof body.icon === 'object' ? (body.icon as Record<string, unknown>) : null;
  const splash = body.splash && typeof body.splash === 'object' ? (body.splash as Record<string, unknown>) : null;
  let iconSize = 0;
  let splashSize = 0;
  if (icon) {
    iconSize = Number(icon.size);
    if (!Number.isFinite(iconSize) || iconSize <= 0) fail('The uploaded icon is empty.');
    if (iconSize > MAX_ICON_BYTES) fail('Application icons are limited to 2 MB.');
  }
  if (splash) {
    splashSize = Number(splash.size);
    if (!Number.isFinite(splashSize) || splashSize <= 0) fail('The uploaded splash screen is empty.');
    if (splashSize > MAX_SPLASH_BYTES) fail('Splash screens are limited to 6 MB.');
  }

  const jobId = randomUUID();
  const prefix = `${ctx.user.id}/${jobId}`;
  const uploadPath = `${prefix}/project.zip`;
  const iconPath = icon ? `${prefix}/icon.png` : null;
  const splashPath = splash ? `${prefix}/splash.png` : null;

  async function signedUpload(path: string): Promise<Record<string, string>> {
    const { data, error } = await ctx.admin.storage.from(UPLOAD_BUCKET).createSignedUploadUrl(path);
    if (error || !data) {
      throw new ApiError(500, `Could not prepare the secure upload. ${error?.message ?? ''}`.trim());
    }
    return {
      bucket: UPLOAD_BUCKET,
      path: data.path,
      token: data.token,
      signedUrl: data.signedUrl,
    };
  }

  const uploads: Record<string, unknown> = { project: await signedUpload(uploadPath) };
  if (iconPath) uploads.icon = await signedUpload(iconPath);
  if (splashPath) uploads.splash = await signedUpload(splashPath);

  const projectName = (filename.replace(/\.zip$/i, '').replace(/[^\w .-]+/g, '').trim() || 'web-project').slice(0, 120);
  const nowIso = new Date().toISOString();
  const insert = await ctx.admin
    .from('apk_build_jobs')
    .insert({
      id: jobId,
      developer_id: developer.id,
      user_id: ctx.user.id,
      project_name: projectName,
      project_filename: filename.slice(0, 180),
      upload_path: uploadPath,
      project_size: projectSize,
      icon_path: iconPath,
      splash_path: splashPath,
      status: 'uploading',
      stage: 'uploading',
      progress: 3,
      logs: [{ at: nowIso, level: 'info', message: 'Prepared a secure upload slot for the project.' }],
    })
    .select('*')
    .single();
  if (insert.error || !insert.data) {
    throw new ApiError(500, `Could not start a build job. ${insert.error?.message ?? ''}`.trim());
  }

  return {
    jobId,
    uploads,
    limits: {
      maxProjectBytes: MAX_ZIP_BYTES,
      maxIconBytes: MAX_ICON_BYTES,
      maxSplashBytes: MAX_SPLASH_BYTES,
    },
    job: publicJob(insert.data as BuildJobRow),
  };
}

async function startBuild(ctx: Context, body: ApiBody): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  const job = await getOwnedJob(ctx.admin, developer, body.job_id);
  if (job.status !== 'uploading' && job.status !== 'failed' && job.status !== 'cancelled') {
    fail('This build has already started.', 409);
  }

  const config = validateConfig(body.config);
  const entryRaw = body.entry_path === undefined || body.entry_path === null ? config.entryPath : body.entry_path;
  const entryPath = safeRelativePath(entryRaw);
  if (entryPath === null) fail('Entry point path is not valid.');
  if (entryPath && !entryPath.toLowerCase().endsWith('.html')) fail('Entry point must be an HTML file.');

  const files = await listJobFolder(ctx.admin, ctx.user.id, job.id);
  const zip = files.get('project.zip');
  if (!zip) fail('The project archive has not finished uploading. Try uploading again.', 409);
  if (zip.size > MAX_ZIP_BYTES) fail('The project archive is larger than the 50 MB limit.');
  if (job.icon_path && !files.get('icon.png')) fail('The application icon has not finished uploading.', 409);
  if (job.splash_path && !files.get('splash.png')) fail('The splash screen has not finished uploading.', 409);
  const zipSize = zip.size > 0 ? zip.size : job.project_size;

  const nowIso = new Date().toISOString();
  const logs = Array.isArray(job.logs) ? job.logs : [];
  const update = await ctx.admin
    .from('apk_build_jobs')
    .update({
      project_name: (job.project_name || config.name).slice(0, 120),
      project_size: zipSize,
      entry_path: entryPath || null,
      config: { ...config, entryPath },
      status: 'queued',
      stage: 'queued',
      progress: 5,
      error_message: null,
      logs: [
        ...logs.slice(-20),
        {
          at: nowIso,
          level: 'info',
          message: 'Project uploaded. Waiting for an Android build worker.',
          stage: 'queued',
        },
      ],
    })
    .eq('id', job.id)
    .select('*')
    .single();
  if (update.error || !update.data) {
    throw new ApiError(500, `Could not queue the build. ${update.error?.message ?? ''}`.trim());
  }
  await notifyBuildQueue();
  return { job: publicJob(update.data as BuildJobRow) };
}

async function getBuild(ctx: Context, body: ApiBody): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  const job = await getOwnedJob(ctx.admin, developer, body.job_id);
  let iconPreviewUrl: string | null = null;
  if (job.icon_path) {
    try {
      const { data } = await ctx.admin.storage.from(UPLOAD_BUCKET).createSignedUrl(job.icon_path, 3600);
      iconPreviewUrl = data?.signedUrl ?? null;
    } catch {
      iconPreviewUrl = null;
    }
  }
  return { job: publicJob(job), iconPreviewUrl };
}

async function listBuilds(ctx: Context): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  const { data, error } = await ctx.admin
    .from('apk_build_jobs')
    .select(
      'id, project_name, project_filename, status, stage, progress, error_message, config, result, artifact_size, apk_package, apk_version_name, apk_version_code, duration_ms, created_at, updated_at, completed_at, icon_path, artifact_path',
    )
    .eq('developer_id', developer.id)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new ApiError(500, `Could not load build history. ${error.message}`);
  const builds = (data ?? []).map((row) => {
    const job = row as unknown as BuildJobRow;
    const config = (job.config ?? {}) as Record<string, unknown>;
    return {
      id: job.id,
      projectName: job.project_name,
      appName: text(config.name) || job.project_name,
      packageName: job.apk_package || text(config.packageName),
      versionName: job.apk_version_name || text(config.versionName),
      versionCode: job.apk_version_code ?? Number(config.versionCode ?? 0),
      status: job.status,
      stage: job.stage,
      progress: job.progress,
      errorMessage: job.error_message,
      artifactSize: job.artifact_size,
      durationMs: job.duration_ms,
      hasIcon: Boolean(job.icon_path),
      downloadAvailable: job.status === 'succeeded' && Boolean(job.artifact_path),
      createdAt: job.created_at,
      updatedAt: job.updated_at,
      completedAt: job.completed_at,
      result: job.result,
    };
  });
  return { builds };
}

async function retryBuild(ctx: Context, body: ApiBody): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  const job = await getOwnedJob(ctx.admin, developer, body.job_id);
  if (['uploading', 'queued', 'running'].includes(job.status)) {
    fail('This build is already in progress.', 409);
  }
  await assertBuildNotUnderVerification(ctx.admin, job.id);
  const files = await listJobFolder(ctx.admin, ctx.user.id, job.id);
  if (!files.get('project.zip')) {
    fail('The uploaded project is no longer stored. Start a new build instead.', 410);
  }
  if (job.artifact_path) {
    await ctx.admin.storage.from(ARTIFACT_BUCKET).remove([job.artifact_path]).catch(() => undefined);
  }
  const nowIso = new Date().toISOString();
  const update = await ctx.admin
    .from('apk_build_jobs')
    .update({
      status: 'queued',
      stage: 'queued',
      progress: 5,
      error_message: null,
      result: null,
      artifact_path: null,
      artifact_size: null,
      artifact_sha256: null,
      apk_package: null,
      apk_version_name: null,
      apk_version_code: null,
      apk_min_sdk: null,
      apk_target_sdk: null,
      apk_permissions: [],
      duration_ms: null,
      analysis: null,
      started_at: null,
      completed_at: null,
      logs: [
        {
          at: nowIso,
          level: 'info',
          message: 'Rebuild requested. Waiting for an Android build worker.',
          stage: 'queued',
        },
      ],
    })
    .eq('id', job.id)
    .select('*')
    .single();
  if (update.error || !update.data) {
    throw new ApiError(500, `Could not rebuild this project. ${update.error?.message ?? ''}`.trim());
  }
  await notifyBuildQueue();
  return { job: publicJob(update.data as BuildJobRow) };
}

async function deleteBuild(ctx: Context, body: ApiBody): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  const job = await getOwnedJob(ctx.admin, developer, body.job_id);
  if (job.status === 'running') fail('Wait for the running build to finish before deleting it.', 409);
  await assertBuildNotUnderVerification(ctx.admin, job.id);

  try {
    if (job.artifact_path) {
      await ctx.admin.storage.from(ARTIFACT_BUCKET).remove([job.artifact_path]);
    }
    const files = await listJobFolder(ctx.admin, ctx.user.id, job.id);
    if (files.size) {
      await ctx.admin.storage
        .from(UPLOAD_BUCKET)
        .remove([...files.keys()].map((name) => `${ctx.user.id}/${job.id}/${name}`));
    }
  } catch (error) {
    console.warn('Build artifact cleanup skipped:', error instanceof Error ? error.message : String(error));
  }

  const deletion = await ctx.admin.from('apk_build_jobs').delete().eq('id', job.id);
  if (deletion.error) throw new ApiError(500, `Could not delete that build. ${deletion.error.message}`);
  return { message: `${job.project_name} build deleted.` };
}

async function getDownloadUrl(ctx: Context, body: ApiBody): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  const job = await getOwnedJob(ctx.admin, developer, body.job_id);
  if (job.status !== 'succeeded' || !job.artifact_path) {
    fail('This build does not have a downloadable APK yet.', 409);
  }
  const config = (job.config ?? {}) as Record<string, unknown>;
  const filename = `${text(config.packageName) || 'app'}-${text(config.versionName) || '1.0'}.apk`;
  const { data, error } = await ctx.admin.storage
    .from(ARTIFACT_BUCKET)
    .createSignedUrl(job.artifact_path, 300, { download: filename });
  if (error || !data?.signedUrl) {
    throw new ApiError(500, `Could not create a secure download link. ${error?.message ?? ''}`.trim());
  }
  return {
    url: data.signedUrl,
    filename,
    sha256: job.artifact_sha256,
    size: job.artifact_size,
    expiresIn: 300,
  };
}

function sniffImage(buffer: Buffer): { contentType: string; extension: string; mime: string } | null {
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { contentType: 'image/png', extension: 'png', mime: 'png' };
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { contentType: 'image/jpeg', extension: 'jpg', mime: 'jpeg' };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { contentType: 'image/webp', extension: 'webp', mime: 'webp' };
  }
  return null;
}

async function uploadPublishAsset(ctx: Context, body: ApiBody): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  const kind = text(body.kind);
  if (!['screenshot', 'feature_graphic', 'icon'].includes(kind)) {
    fail('Choose a screenshot, feature graphic or icon to upload.');
  }
  const dataUrl = text(body.data_url);
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i.exec(dataUrl);
  if (!match) fail('Upload a PNG, JPEG or WebP image.');
  let buffer: Buffer;
  try {
    buffer = Buffer.from(match[2], 'base64');
  } catch {
    fail('That image could not be read.');
  }
  if (!buffer.length) fail('The uploaded image is empty.');
  const limit = kind === 'icon' ? MAX_ICON_BYTES : MAX_PUBLISH_ASSET_BYTES;
  if (buffer.length > limit) {
    fail(`Images for ${kind === 'icon' ? 'the app icon' : kind === 'screenshot' ? 'screenshots' : 'the feature graphic'} must be ${Math.round(limit / 1048576)} MB or smaller.`);
  }
  const sniffed = sniffImage(buffer);
  if (!sniffed) fail('That file is not a valid PNG, JPEG or WebP image.');

  await ensureBucket(ctx.admin, ASSET_BUCKET, {
    public: true,
    fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
  });

  const path = `${developer.id}/publish-${kind}-${Date.now()}-${randomUUID().slice(0, 8)}.${sniffed.extension}`;
  const upload = await ctx.admin.storage.from(ASSET_BUCKET).upload(path, buffer, {
    contentType: sniffed.contentType,
    cacheControl: '31536000',
    upsert: false,
  });
  if (upload.error) throw new ApiError(500, `Could not store the image. ${upload.error.message}`);
  const url = ctx.admin.storage.from(ASSET_BUCKET).getPublicUrl(path).data.publicUrl;
  return { url, kind, size: buffer.length, contentType: sniffed.contentType };
}

/* Dispatcher --------------------------------------------------------------- */

export async function handleStudioRequest(input: {
  authorization?: string;
  body: unknown;
}): Promise<ApiResult> {
  try {
    if (!input.body || typeof input.body !== 'object' || Array.isArray(input.body)) {
      fail('Send a JSON request body.');
    }
    const body = input.body as ApiBody;
    const action = text(body.action);
    const ctx = await authenticate(input.authorization);

    switch (action) {
      case 'prepare-build':
        return { status: 200, body: await prepareBuild(ctx, body) };
      case 'start-build':
        return { status: 200, body: await startBuild(ctx, body) };
      case 'get-build':
        return { status: 200, body: await getBuild(ctx, body) };
      case 'list-builds':
        return { status: 200, body: await listBuilds(ctx) };
      case 'retry-build':
        return { status: 200, body: await retryBuild(ctx, body) };
      case 'delete-build':
        return { status: 200, body: await deleteBuild(ctx, body) };
      case 'download-url':
        return { status: 200, body: await getDownloadUrl(ctx, body) };
      case 'upload-asset':
        return { status: 200, body: await uploadPublishAsset(ctx, body) };
      default:
        fail('Unknown Web-to-APK Studio action.', 404);
    }
  } catch (error) {
    if (error instanceof ApiError) {
      return { status: error.status, body: { error: error.message, errors: error.errors ?? [error.message] } };
    }
    const message = error instanceof Error ? error.message : 'Unexpected server error.';
    console.error('Web-to-APK Studio error:', message);
    return { status: 500, body: { error: 'The studio service hit an unexpected error. Try again in a moment.' } };
  }
}

/* Vercel function entry ---------------------------------------------------- */

type NodeRequest = IncomingMessage & { body?: unknown };

export const config = { maxDuration: 60 };

async function readBody(req: NodeRequest): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
    return req.body;
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 6 * 1024 * 1024) throw new Error('Request body too large.');
    chunks.push(buffer);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function send(res: ServerResponse, status: number, body: Record<string, unknown>) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default async function handler(req: NodeRequest, res: ServerResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    send(res, 405, { error: 'Use POST for Web-to-APK Studio requests.' });
    return;
  }

  let body: unknown;
  try {
    body = await readBody(req);
  } catch {
    send(res, 400, { error: 'Send a valid JSON request.' });
    return;
  }

  const result = await handleStudioRequest({
    authorization: req.headers.authorization,
    body,
  });
  send(res, result.status, result.body);
}
