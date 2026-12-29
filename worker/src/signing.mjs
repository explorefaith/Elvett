import { randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BuildError } from './constants.mjs';
import { getEnv, workerRootDir } from './env.mjs';
import { javaTool } from './toolchain.mjs';
import { runProcess } from './process.mjs';

function sanitizeSecretOutput(text) {
  return String(text ?? '')
    .replace(/password[^\n]*/gi, 'password [redacted]')
    .slice(-800);
}

async function resolveDevKeystore(logger) {
  const configuredDir = getEnv('WORKER_KEY_DIR', '.keys');
  const keyDir = path.isAbsolute(configuredDir) ? configuredDir : path.join(workerRootDir(), configuredDir);
  const keystorePath = path.join(keyDir, 'elvett-dev-release.jks');
  const passPath = path.join(keyDir, 'elvett-dev-release.pass');
  const alias = getEnv('ELVETT_APK_KEY_ALIAS', 'elvett');

  await mkdir(keyDir, { recursive: true, mode: 0o700 });
  await chmod(keyDir, 0o700).catch(() => undefined);

  let password = '';
  try {
    password = (await readFile(passPath, 'utf8')).trim();
  } catch {
    password = '';
  }

  let keystoreExists = false;
  try {
    keystoreExists = (await stat(keystorePath)).size > 0;
  } catch {
    keystoreExists = false;
  }

  if (!keystoreExists) {
    if (!password) password = randomBytes(24).toString('base64url');
    logger('info', 'Creating the worker development signing keystore (set ELVETT_APK_KEYSTORE_BASE64 for production keys).');
    const result = await runProcess(
      javaTool('keytool'),
      [
        '-genkeypair',
        '-v',
        '-keystore', keystorePath,
        '-alias', alias,
        '-keyalg', 'RSA',
        '-keysize', '2048',
        '-validity', '10000',
        '-storepass', password,
        '-keypass', password,
        '-dname', 'CN=MeowPack Web Studio, OU=Web-to-APK, O=MeowPack, C=US',
        '-noprompt',
      ],
      { timeoutMs: 60000 },
    );
    if (result.code !== 0) {
      throw new BuildError(
        `Could not create a signing keystore. ${sanitizeSecretOutput(result.stderr || result.stdout)}`,
        { stage: 'signing' },
      );
    }
    await writeFile(passPath, `${password}\n`, { mode: 0o600 });
    await chmod(passPath, 0o600).catch(() => undefined);
    await chmod(keystorePath, 0o600).catch(() => undefined);
  } else if (!password) {
    throw new BuildError(
      'The development keystore password file is missing. Delete the worker .keys directory to regenerate it.',
      { stage: 'signing' },
    );
  }

  return { keystorePath, alias, storePassword: password, keyPassword: password, source: 'worker-dev' };
}

async function resolveKeystore(workspace, logger) {
  const base64 = getEnv('ELVETT_APK_KEYSTORE_BASE64');
  const configuredPath = getEnv('ELVETT_APK_KEYSTORE_PATH');
  const alias = getEnv('ELVETT_APK_KEY_ALIAS', 'elvett');
  const storePassword = getEnv('ELVETT_APK_KEYSTORE_PASSWORD');
  const keyPassword = getEnv('ELVETT_APK_KEY_PASSWORD', storePassword);

  if (base64) {
    if (!storePassword) {
      throw new BuildError('ELVETT_APK_KEYSTORE_PASSWORD is required with ELVETT_APK_KEYSTORE_BASE64.', { stage: 'signing' });
    }
    const dir = path.join(workspace, '.signing');
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const keystorePath = path.join(dir, 'release.keystore');
    await writeFile(keystorePath, Buffer.from(base64, 'base64'), { mode: 0o600 });
    await chmod(keystorePath, 0o600).catch(() => undefined);
    return { keystorePath, alias, storePassword, keyPassword: keyPassword || storePassword, source: 'env-base64' };
  }

  if (configuredPath) {
    if (!storePassword) {
      throw new BuildError('ELVETT_APK_KEYSTORE_PASSWORD is required with ELVETT_APK_KEYSTORE_PATH.', { stage: 'signing' });
    }
    try {
      await stat(configuredPath);
    } catch {
      throw new BuildError('ELVETT_APK_KEYSTORE_PATH does not point to an existing keystore file.', { stage: 'signing' });
    }
    return { keystorePath: configuredPath, alias, storePassword, keyPassword: keyPassword || storePassword, source: 'env-path' };
  }

  return resolveDevKeystore(logger);
}

export async function signApk({ apkPath, workspace, buildTools, logger = () => {} }) {
  const keystore = await resolveKeystore(workspace, logger);
  const alignedPath = path.join(workspace, 'aligned.apk');
  const signedPath = path.join(workspace, 'signed.apk');

  logger('info', 'Aligning the APK on 4-byte boundaries.');
  const align = await runProcess(buildTools.zipalign, ['-p', '-f', '4', apkPath, alignedPath], {
    timeoutMs: 120000,
  });
  if (align.code !== 0) {
    throw new BuildError(`APK alignment failed. ${(align.stderr || align.stdout).slice(-500)}`, { stage: 'signing' });
  }

  logger('info', `Signing the APK with a ${keystore.source} release key.`);
  const signEnv = {
    ...process.env,
    ELVETT_SIGN_STORE_PASS: keystore.storePassword,
    ELVETT_SIGN_KEY_PASS: keystore.keyPassword,
  };
  const sign = await runProcess(
    buildTools.apksigner,
    [
      'sign',
      '--ks', keystore.keystorePath,
      '--ks-key-alias', keystore.alias,
      '--ks-pass', 'env:ELVETT_SIGN_STORE_PASS',
      '--key-pass', 'env:ELVETT_SIGN_KEY_PASS',
      '--out', signedPath,
      alignedPath,
    ],
    { timeoutMs: 180000, env: signEnv },
  );
  if (sign.code !== 0) {
    throw new BuildError(`APK signing failed. ${sanitizeSecretOutput(sign.stderr || sign.stdout)}`, { stage: 'signing' });
  }

  const verify = await runProcess(buildTools.apksigner, ['verify', '--verbose', '--print-certs', signedPath], {
    timeoutMs: 120000,
  });
  if (verify.code !== 0) {
    throw new BuildError('The signed APK failed signature verification.', { stage: 'validating' });
  }
  const certMatch = /certificate SHA-256 digest:\s*([0-9a-f]{64})/i.exec(verify.stdout);
  logger('info', 'APK signature verified.');
  return {
    apkPath: signedPath,
    certificateSha256: certMatch ? certMatch[1].toLowerCase() : null,
  };
}
