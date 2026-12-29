import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import yauzl from 'yauzl';
import { BuildError, LIMITS } from './constants.mjs';
import { getEnv } from './env.mjs';
import { runProcess } from './process.mjs';

async function sha256File(filePath) {
  const hash = createHash('sha256');
  await new Promise((resolve, reject) => {
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', resolve);
    stream.on('error', reject);
  });
  return hash.digest('hex');
}

function listZipEntries(zipPath) {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true, decodeStrings: true }, (error, zip) => {
      if (error || !zip) {
        reject(new BuildError('The generated APK is not a readable ZIP archive.', { stage: 'validating' }));
        return;
      }
      const names = [];
      zip.on('entry', (entry) => {
        names.push(entry.fileName);
        zip.readEntry();
      });
      zip.on('end', () => resolve(names));
      zip.on('error', () => reject(new BuildError('The generated APK archive is damaged.', { stage: 'validating' })));
      zip.readEntry();
    });
  });
}

function parseBadging(output) {
  const packageMatch = /package:\s+name='([^']*)'\s+versionCode='([^']*)'\s+versionName='([^']*)'/.exec(output);
  const sdkMatch = /(?:minSdkVersion|sdkVersion):'([^']*)'/.exec(output);
  const targetSdkMatch = /targetSdkVersion:'([^']*)'/.exec(output);
  const labelMatch = /application-label:'([^']*)'/.exec(output);
  const launchMatch = /launchable-activity:\s+name='([^']*)'/.exec(output);
  const permissions = [...output.matchAll(/uses-permission:\s+name='([^']*)'/g)].map((match) => match[1]);
  return {
    packageName: packageMatch?.[1] ?? '',
    versionCode: Number(packageMatch?.[2] ?? 0),
    versionName: packageMatch?.[3] ?? '',
    minSdk: Number(sdkMatch?.[1] ?? 0),
    targetSdk: Number(targetSdkMatch?.[1] ?? 0),
    label: labelMatch?.[1] ?? '',
    launchableActivity: launchMatch?.[1] ?? '',
    permissions: [...new Set(permissions)].sort(),
  };
}

export async function validateApk({ apkPath, buildTools, config, entryPath, certificateSha256 }) {
  const info = await stat(apkPath);
  const maxBytes = Number(getEnv('MAX_APK_MB', '100')) * 1024 * 1024;
  if (!info.size) throw new BuildError('The generated APK is empty.', { stage: 'validating' });
  if (info.size > maxBytes) {
    throw new BuildError(`The APK is ${(info.size / 1048576).toFixed(1)} MB, above the ${maxBytes / 1048576} MB limit.`, {
      stage: 'validating',
    });
  }

  const badgingArgs = buildTools.aaptKind === 'aapt2' ? ['dump', 'badging', apkPath] : ['dump', 'badging', apkPath];
  const badging = await runProcess(buildTools.aapt, badgingArgs, { timeoutMs: 120000 });
  if (badging.code !== 0) {
    throw new BuildError('The generated APK could not be inspected by the Android build tools.', { stage: 'validating' });
  }
  const metadata = parseBadging(badging.stdout);

  if (metadata.packageName !== config.packageName) {
    throw new BuildError(
      `APK package mismatch: expected ${config.packageName}, found ${metadata.packageName || 'nothing'}.`,
      { stage: 'validating' },
    );
  }
  if (metadata.versionName !== config.versionName) {
    throw new BuildError(
      `APK version mismatch: expected ${config.versionName}, found ${metadata.versionName || 'nothing'}.`,
      { stage: 'validating' },
    );
  }
  if (metadata.versionCode !== config.versionCode) {
    throw new BuildError(
      `APK version code mismatch: expected ${config.versionCode}, found ${metadata.versionCode || 0}.`,
      { stage: 'validating' },
    );
  }
  if (!metadata.minSdk || metadata.minSdk < 21 || metadata.minSdk > 100) {
    throw new BuildError('The generated APK reports an invalid minimum Android version.', { stage: 'validating' });
  }
  if (!metadata.launchableActivity) {
    throw new BuildError('The generated APK has no launchable activity.', { stage: 'validating' });
  }
  const hasInternet = metadata.permissions.includes('android.permission.INTERNET');
  if (config.internetPermission && !hasInternet) {
    throw new BuildError('Internet permission was requested but is missing from the APK manifest.', { stage: 'validating' });
  }
  if (!config.internetPermission && hasInternet) {
    throw new BuildError('Internet permission was not requested but appears in the APK manifest.', { stage: 'validating' });
  }

  const entries = await listZipEntries(apkPath);
  if (!entries.includes('AndroidManifest.xml') || !entries.includes('classes.dex')) {
    throw new BuildError('The generated APK is missing its manifest or compiled code.', { stage: 'validating' });
  }
  const expectedAsset = `assets/www/${entryPath}`;
  if (!entries.includes(expectedAsset)) {
    throw new BuildError(`The entry point ${entryPath} is missing from the packaged assets.`, { stage: 'validating' });
  }
  if (
    !certificateSha256 &&
    !entries.some((name) => name.startsWith('META-INF/') && /\.(RSA|EC|DSA|SF)$/i.test(name))
  ) {
    throw new BuildError('The generated APK is not signed.', { stage: 'validating' });
  }

  const sha256 = await sha256File(apkPath);

  return {
    packageName: metadata.packageName,
    versionName: metadata.versionName,
    versionCode: metadata.versionCode,
    minSdk: metadata.minSdk,
    targetSdk: metadata.targetSdk || null,
    label: metadata.label,
    permissions: metadata.permissions,
    launchableActivity: metadata.launchableActivity,
    architectures: [],
    entryPath,
    sha256,
    size: info.size,
    certificateSha256: certificateSha256 ?? null,
  };
}
