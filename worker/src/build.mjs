import path from 'node:path';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { BuildError, LIMITS } from './constants.mjs';
import { analyzeProject } from './analyze.mjs';
import { extractArchive, inspectArchive } from './archive.mjs';
import { prepareAndroidProject } from './android.mjs';
import { runGradleBuild } from './gradle.mjs';
import { signApk } from './signing.mjs';
import { resolveAndroidSdk, resolveBuildTools } from './toolchain.mjs';
import { validateApk } from './validate-apk.mjs';
import { getEnv, workerRootDir } from './env.mjs';

export async function createWorkspace(rootOverride = '') {
  const root = rootOverride || getEnv('BUILD_WORKSPACE_ROOT', '/tmp/meowpack-builds');
  await mkdir(root, { recursive: true, mode: 0o700 });
  return mkdtemp(path.join(root, 'job-'));
}

export async function removeWorkspace(workspace) {
  if (!workspace) return;
  await rm(workspace, { recursive: true, force: true }).catch(() => undefined);
}

function formatBytes(bytes) {
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

/**
 * Full upload-to-APK pipeline used by both the queue worker and the local CLI.
 * The workspace is left in place for the caller to upload/read the APK; the
 * caller is responsible for cleanup.
 */
export async function buildProject({
  workspace,
  zipPath,
  iconPath = null,
  splashPath = null,
  config,
  entryPath = '',
  templateDir = path.join(workerRootDir(), 'template', 'android'),
  logger = () => {},
  onStage = () => {},
  onAnalysis = () => {},
  timeoutMs = Number(getEnv('BUILD_TIMEOUT_MS', String(10 * 60 * 1000))),
}) {
  if (!workspace) throw new BuildError('A build workspace is required.', { stage: 'preparing' });

  onStage('extracting', 8, 'Validating and extracting the uploaded project archive.');
  const archive = await inspectArchive(zipPath);
  if (!archive.files.length) {
    throw new BuildError('The ZIP archive contains no project files. Add index.html and your assets, then upload again.', {
      stage: 'extracting',
    });
  }
  logger(
    'info',
    `Archive approved: ${archive.files.length} files, ${formatBytes(archive.totalBytes)} uncompressed.`,
  );
  if (archive.rootPrefix) {
    logger('info', `Detected a wrapper folder (${archive.rootPrefix.replace(/\/$/, '')}) and normalized the project root.`);
  }

  const sourceDir = path.join(workspace, 'source');
  await extractArchive(zipPath, sourceDir, {
    rootPrefix: archive.rootPrefix,
    onProgress: ({ processed, writtenBytes }) => {
      if (processed % 100 === 0) {
        logger('info', `Extracted ${processed} files (${formatBytes(writtenBytes)}).`);
      }
    },
  });
  logger('info', `Extracted ${archive.files.length} project files into the isolated workspace.`);

  onStage('analyzing', 18, 'Analyzing HTML, CSS, JavaScript and assets.');
  const analysis = await analyzeProject({
    projectDir: sourceDir,
    files: archive.files,
    entryPath: entryPath || config?.entryPath || '',
  });

  // Make the Internet permission recommendation concrete once we know the config.
  if (analysis.internetRecommended && !config?.internetPermission) {
    const existing = analysis.issues.find((issue) => issue.code === 'requires_internet');
    if (existing) {
      existing.severity = 'warning';
      existing.title = 'Internet permission is off but external resources were found';
      existing.detail =
        'The project references external URLs while Internet permission is disabled. Those resources will not load. Enable Internet permission or remove the external references.';
    }
  }
  if (config?.internetPermission && !analysis.internetRecommended) {
    analysis.issues.push({
      severity: 'info',
      code: 'internet_unused',
      title: 'Internet permission is enabled',
      detail: 'No external URLs were detected in the project. The app will still request network access.',
    });
  }
  onAnalysis(analysis);
  logger('info', `Main entry point: ${analysis.selectedEntry}.`);
  if (analysis.entryPoints.length > 1) {
    logger('info', `${analysis.entryPoints.length} HTML files found; the studio will open ${analysis.selectedEntry}.`);
  }
  if (analysis.missingResources.length) {
    logger('warning', `${analysis.missingResources.length} referenced local resources are missing from the archive.`);
  }
  if (analysis.externalDomains.length) {
    logger('info', `External domains: ${analysis.externalDomains.slice(0, 8).join(', ')}.`);
  }

  onStage('preparing', 30, 'Preparing the Android WebView wrapper project.');
  const sdkDir = await resolveAndroidSdk();
  process.env.ANDROID_HOME = process.env.ANDROID_HOME || sdkDir;
  process.env.ANDROID_SDK_ROOT = process.env.ANDROID_SDK_ROOT || sdkDir;
  const buildTools = await resolveBuildTools(sdkDir);
  logger('info', `Android SDK: ${sdkDir} (build-tools ${buildTools.version}).`);

  const android = await prepareAndroidProject({
    workspace,
    sourceDir,
    files: archive.files,
    config,
    iconPath,
    splashPath,
    templateDir,
    logger,
    entryPath: analysis.selectedEntry,
  });

  onStage('resources', 46, 'Compiling Android resources and the WebView wrapper.');
  const gradle = await runGradleBuild({
    androidDir: android.androidDir,
    timeoutMs,
    logger,
    onStage: (stage, progress, message) => onStage(stage, progress, message),
  });

  onStage('signing', 88, 'Signing the release APK.');
  const signed = await signApk({
    apkPath: gradle.apkPath,
    workspace,
    buildTools,
    logger,
  });

  onStage('validating', 94, 'Validating the signed APK manifest, contents and checksum.');
  const metadata = await validateApk({
    apkPath: signed.apkPath,
    buildTools,
    config: android.config,
    entryPath: analysis.selectedEntry,
    certificateSha256: signed.certificateSha256,
  });
  logger(
    'info',
    `APK verified: ${metadata.packageName} ${metadata.versionName} (code ${metadata.versionCode}), ${formatBytes(metadata.size)}, SHA-256 ${metadata.sha256.slice(0, 16)}…`,
  );

  return {
    workspace,
    apkPath: signed.apkPath,
    metadata,
    analysis,
    config: android.config,
    limits: LIMITS,
  };
}
