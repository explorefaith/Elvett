import { chmod, copyFile, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BuildError, LIMITS } from './constants.mjs';
import { requireValidConfig } from './config-validation.mjs';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function xmlEscape(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function isLightColor(hex) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6;
}

function validatePng(buffer, label, maxBytes) {
  if (!buffer || buffer.length < 33) throw new BuildError(`${label} is empty or unreadable.`, { stage: 'preparing' });
  if (buffer.length > maxBytes) {
    throw new BuildError(`${label} is larger than ${Math.round(maxBytes / 1048576)} MB.`, { stage: 'preparing' });
  }
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new BuildError(`${label} must be a PNG image. Re-upload the image so the studio can convert it.`, {
      stage: 'preparing',
    });
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (!width || !height || width > 4096 || height > 4096) {
    throw new BuildError(`${label} dimensions are invalid. Use an image up to 4096x4096.`, { stage: 'preparing' });
  }
  return { width, height, bytes: buffer.length };
}

async function replaceTokens(filePath, replacements) {
  let content = await readFile(filePath, 'utf8');
  for (const [token, value] of Object.entries(replacements)) {
    content = content.split(token).join(value);
  }
  if (content.includes('__') && /__[A-Z][A-Z0-9_]*__/.test(content)) {
    const leftover = content.match(/__[A-Z][A-Z0-9_]*__/)?.[0];
    throw new BuildError(`Android template token ${leftover} was not replaced.`, { stage: 'preparing' });
  }
  await writeFile(filePath, content, 'utf8');
}

async function copyProjectFiles(sourceDir, files, destinationDir) {
  await mkdir(destinationDir, { recursive: true, mode: 0o700 });
  let index = 0;
  const workerCount = Math.min(8, Math.max(1, files.length));
  async function copyNext() {
    while (index < files.length) {
      const file = files[index];
      index += 1;
      const target = path.resolve(destinationDir, file.path);
      if (!target.startsWith(`${path.resolve(destinationDir)}${path.sep}`)) {
        throw new BuildError('A project file tried to escape the app assets folder.', { stage: 'preparing' });
      }
      await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
      await copyFile(path.join(sourceDir, file.path), target);
    }
  }
  await Promise.all(Array.from({ length: workerCount }, () => copyNext()));
}

export async function prepareAndroidProject({
  workspace,
  sourceDir,
  files,
  config: rawConfig,
  iconPath = null,
  splashPath = null,
  templateDir,
  logger = () => {},
  entryPath = 'index.html',
}) {
  const config = requireValidConfig(rawConfig);
  const androidDir = path.join(workspace, 'android');
  const appDir = path.join(androidDir, 'app', 'src', 'main');
  const wwwDir = path.join(appDir, 'assets', 'www');

  logger('info', 'Copying the Android WebView wrapper template.');
  await cp(templateDir, androidDir, { recursive: true });
  await chmod(path.join(androidDir, 'gradlew'), 0o755).catch(() => undefined);

  logger('info', `Packaging ${files.length} project files into the app assets.`);
  await copyProjectFiles(sourceDir, files, wwwDir);

  const resDir = path.join(appDir, 'res');
  let iconInfo = null;
  if (iconPath) {
    const buffer = await readFile(iconPath);
    iconInfo = validatePng(buffer, 'Application icon', LIMITS.MAX_ICON_BYTES);
    for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
      await rm(path.join(resDir, `mipmap-${density}`, 'ic_launcher.png'), { force: true });
    }
    await mkdir(path.join(resDir, 'mipmap-xxxhdpi'), { recursive: true });
    await writeFile(path.join(resDir, 'mipmap-xxxhdpi', 'ic_launcher.png'), buffer);
    logger('info', `Applied custom launcher icon (${iconInfo.width}x${iconInfo.height}).`);
  } else {
    logger('info', 'Using the default MeowPack launcher icon.');
  }

  let splashInfo = null;
  let showSplash = false;
  if (splashPath && config.showSplash) {
    const buffer = await readFile(splashPath);
    splashInfo = validatePng(buffer, 'Splash screen', LIMITS.MAX_SPLASH_BYTES);
    await mkdir(path.join(resDir, 'drawable'), { recursive: true });
    await writeFile(path.join(resDir, 'drawable', 'splash_image.png'), buffer);
    showSplash = true;
    logger('info', `Applied splash screen (${splashInfo.width}x${splashInfo.height}).`);
  }

  const orientation =
    config.orientation === 'portrait'
      ? 'portrait'
      : config.orientation === 'landscape'
        ? 'landscape'
        : 'unspecified';

  const replacements = {
    '__APPLICATION_ID__': config.packageName,
    '__VERSION_NAME__': config.versionName,
    '__VERSION_CODE__': String(config.versionCode),
    '__INTERNET_PERMISSION__': config.internetPermission
      ? '<uses-permission android:name="android.permission.INTERNET" />'
      : '',
    '__SCREEN_ORIENTATION__': orientation,
    '__BACKGROUND_COLOR__': config.backgroundColor,
    '__THEME_COLOR__': config.themeColor,
    '__APP_NAME__': xmlEscape(config.name),
    '__NAV_BAR_BEHAVIOR__': config.navBarBehavior,
    '__ENTRY_PATH__': xmlEscape(entryPath || 'index.html'),
    '__FULLSCREEN__': String(config.fullscreen),
    '__STATUS_BAR_VISIBLE__': String(config.statusBarVisible),
    '__KEEP_SCREEN_AWAKE__': String(config.keepScreenAwake),
    '__SHOW_SPLASH__': String(showSplash),
    '__LIGHT_STATUS__': String(isLightColor(config.themeColor)),
  };

  // Fixed numeric SDK values (kept as explicit tokens so the template stays readable).
  replacements.__COMPILE_SDK__ = '35';
  replacements.__MIN_SDK__ = '24';
  replacements.__TARGET_SDK__ = '34';

  await replaceTokens(path.join(androidDir, 'app', 'build.gradle.kts'), {
    __APPLICATION_ID__: replacements.__APPLICATION_ID__,
    __VERSION_NAME__: replacements.__VERSION_NAME__,
    __VERSION_CODE__: replacements.__VERSION_CODE__,
    __COMPILE_SDK__: replacements.__COMPILE_SDK__,
    __MIN_SDK__: replacements.__MIN_SDK__,
    __TARGET_SDK__: replacements.__TARGET_SDK__,
  });
  await replaceTokens(path.join(appDir, 'AndroidManifest.xml'), {
    __INTERNET_PERMISSION__: replacements.__INTERNET_PERMISSION__,
    __SCREEN_ORIENTATION__: replacements.__SCREEN_ORIENTATION__,
  });
  await replaceTokens(path.join(resDir, 'values', 'colors.xml'), {
    __BACKGROUND_COLOR__: replacements.__BACKGROUND_COLOR__,
    __THEME_COLOR__: replacements.__THEME_COLOR__,
  });
  await replaceTokens(path.join(resDir, 'values', 'strings.xml'), {
    __APP_NAME__: replacements.__APP_NAME__,
    __NAV_BAR_BEHAVIOR__: replacements.__NAV_BAR_BEHAVIOR__,
    __ENTRY_PATH__: replacements.__ENTRY_PATH__,
  });
  await replaceTokens(path.join(resDir, 'values', 'config.xml'), {
    __SHOW_SPLASH__: replacements.__SHOW_SPLASH__,
    __FULLSCREEN__: replacements.__FULLSCREEN__,
    __STATUS_BAR_VISIBLE__: replacements.__STATUS_BAR_VISIBLE__,
    __KEEP_SCREEN_AWAKE__: replacements.__KEEP_SCREEN_AWAKE__,
  });
  await replaceTokens(path.join(resDir, 'values', 'styles.xml'), {
    __LIGHT_STATUS__: replacements.__LIGHT_STATUS__,
  });

  const sdkDir = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '';
  if (sdkDir) {
    const escaped = sdkDir.replace(/\\/g, '\\\\');
    await writeFile(path.join(androidDir, 'local.properties'), `sdk.dir=${escaped}\n`, 'utf8');
  }

  return {
    androidDir,
    wwwDir,
    icon: iconInfo,
    splash: splashInfo,
    config,
  };
}
