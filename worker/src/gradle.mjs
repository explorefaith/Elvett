import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { BuildError } from './constants.mjs';
import { getEnv } from './env.mjs';
import { runProcess } from './process.mjs';

function splitArgs(value) {
  return String(value || '')
    .split(/\s+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function isInterestingGradleLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('> Task ')) return true;
  if (/^(FAILURE|BUILD FAILED|BUILD SUCCESSFUL|\* What went wrong|\* Try:)/i.test(trimmed)) return true;
  if (/\b(error|exception|failed|could not|unable to)\b/i.test(trimmed)) return true;
  if (/warning:/i.test(trimmed) && trimmed.length < 300) return true;
  return false;
}

async function findApkOutputs(androidDir) {
  const releaseDir = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'release');
  try {
    const entries = await readdir(releaseDir);
    return entries
      .filter((name) => name.toLowerCase().endsWith('.apk'))
      .map((name) => path.join(releaseDir, name));
  } catch {
    return [];
  }
}

export async function runGradleBuild({ androidDir, timeoutMs, logger, onStage }) {
  const wrapper = path.join(androidDir, 'gradlew');
  const extraArgs = splitArgs(getEnv('GRADLE_ARGS'));
  const args = [...extraArgs, ':app:assembleRelease', '--no-daemon', '--console=plain', '--stacktrace'];
  const env = {
    ...process.env,
    ANDROID_HOME: process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '',
    ANDROID_SDK_ROOT: process.env.ANDROID_SDK_ROOT || process.env.ANDROID_HOME || '',
  };

  logger('info', 'Running Gradle assembleRelease.');
  let buildStageAnnounced = false;
  const result = await runProcess(wrapper, args, {
    cwd: androidDir,
    env,
    timeoutMs,
    onLine: (line) => {
      const trimmed = line.trim();
      if (/^> Task :app:(packageRelease|assembleRelease)(?:\s|$)/.test(trimmed)) {
        if (!buildStageAnnounced) {
          buildStageAnnounced = true;
          onStage('building', 78, 'Packaging the signed-ready APK.');
        }
      } else if (
        trimmed.includes(':app:mergeReleaseResources') ||
        trimmed.includes(':app:processReleaseResources') ||
        trimmed.includes(':app:generateReleaseResources')
      ) {
        onStage('resources', 52, 'Compiling Android resources.');
      } else if (trimmed.includes(':app:compileReleaseJavaWithJavac')) {
        onStage('resources', 60, 'Compiling the WebView wrapper.');
      }
      if (isInterestingGradleLine(trimmed)) {
        logger(/error|exception|failed|could not|unable/i.test(trimmed) ? 'error' : 'info', trimmed.slice(0, 500));
      }
    },
  });

  if (result.timedOut) {
    throw new BuildError(
      `The Gradle build timed out after ${Math.round(timeoutMs / 60000)} minute${timeoutMs >= 120000 ? 's' : ''}.`,
      { stage: 'building' },
    );
  }
  if (result.code !== 0) {
    const combined = `${result.stdout}\n${result.stderr}`
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('at java.base/') && !line.startsWith('at org.gradle.'));
    const tail = combined.slice(-35).join('\n').slice(-3500);
    throw new BuildError(
      `Gradle build failed (exit ${result.code}${result.timedOut ? ', timed out' : ''}). ${tail || 'Check the build logs for details.'}`,
      { stage: 'building' },
    );
  }

  const outputs = await findApkOutputs(androidDir);
  const unsigned = outputs.find((file) => file.includes('unsigned')) ?? outputs.find((file) => file.endsWith('.apk'));
  if (!unsigned) {
    throw new BuildError('Gradle completed but no APK output was produced.', { stage: 'building' });
  }
  return { apkPath: unsigned, outputs };
}
