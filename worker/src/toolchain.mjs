import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { BuildError } from './constants.mjs';

function firstExisting(candidates) {
  return candidates.find((candidate) => candidate && existsSync(candidate)) ?? '';
}

export function resolveJavaHome() {
  if (process.env.JAVA_HOME && existsSync(process.env.JAVA_HOME)) return process.env.JAVA_HOME;
  if (process.env.JAVA_HOME && existsSync(path.join(process.env.JAVA_HOME, 'bin', 'java'))) {
    return process.env.JAVA_HOME;
  }
  return '';
}

export function javaTool(name) {
  const javaHome = resolveJavaHome();
  if (javaHome) {
    const candidate = path.join(javaHome, 'bin', name);
    if (existsSync(candidate)) return candidate;
  }
  return name;
}

export async function resolveAndroidSdk() {
  const home = os.homedir();
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    '/opt/android-sdk',
    '/usr/lib/android-sdk',
    '/opt/android',
    path.join(home, 'Android', 'Sdk'),
    path.join(home, 'Library', 'Android', 'sdk'),
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (existsSync(path.join(candidate, 'platforms')) || existsSync(path.join(candidate, 'build-tools'))) {
      return candidate;
    }
  }
  throw new BuildError(
    'Android SDK was not found on the build worker. Set ANDROID_HOME to an installed Android SDK (platforms + build-tools).',
    { stage: 'preparing' },
  );
}

function compareBuildTools(a, b) {
  const parse = (value) => value.split(/[^0-9]+/).filter(Boolean).map(Number);
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export async function resolveBuildTools(sdkDir) {
  const root = path.join(sdkDir, 'build-tools');
  let entries = [];
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch {
    throw new BuildError('Android SDK build-tools are missing. Install build-tools with sdkmanager.', { stage: 'preparing' });
  }
  const versions = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort(compareBuildTools)
    .reverse();

  for (const version of versions) {
    const dir = path.join(root, version);
    const apksigner = firstExisting([
      path.join(dir, 'apksigner'),
      path.join(dir, 'apksigner.bat'),
    ]);
    const zipalign = firstExisting([
      path.join(dir, 'zipalign'),
      path.join(dir, 'zipalign.exe'),
    ]);
    const aapt = firstExisting([
      path.join(dir, 'aapt2'),
      path.join(dir, 'aapt2.exe'),
      path.join(dir, 'aapt'),
      path.join(dir, 'aapt.exe'),
    ]);
    if (apksigner && zipalign && aapt) {
      return { dir, version, apksigner, zipalign, aapt, aaptKind: aapt.includes('aapt2') ? 'aapt2' : 'aapt' };
    }
  }
  throw new BuildError(
    'Android build-tools with apksigner, zipalign and aapt were not found. Install a modern build-tools package.',
    { stage: 'preparing' },
  );
}
