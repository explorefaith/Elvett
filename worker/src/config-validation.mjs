import { BuildError, LIMITS } from './constants.mjs';

const PACKAGE_NAME = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;
const VERSION_NAME = /^[0-9]+(\.[0-9]+){0,3}([-+][A-Za-z0-9.-]+)?$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const ORIENTATIONS = new Set(['portrait', 'landscape', 'auto']);
const NAV_BEHAVIORS = new Set(['visible', 'hidden', 'immersive']);

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function bool(value, fallback) {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return fallback;
}

export function safeRelativePath(value) {
  const clean = text(value).replace(/^\.?\/+/, '');
  if (!clean) return '';
  if (clean.includes('\0') || clean.includes('\\')) return null;
  if (clean.startsWith('/') || /^[A-Za-z]:/.test(clean)) return null;
  const parts = clean.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) return null;
  if (parts.length > LIMITS.MAX_PATH_DEPTH) return null;
  return parts.join('/');
}

export function validateBuildConfig(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const errors = [];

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

  const themeColor = text(raw.themeColor || '#9A6B43').toUpperCase();
  if (!HEX_COLOR.test(themeColor)) errors.push('Theme color must be a #RRGGBB hex color.');
  const backgroundColor = text(raw.backgroundColor || '#FFFFFF').toUpperCase();
  if (!HEX_COLOR.test(backgroundColor)) errors.push('Background color must be a #RRGGBB hex color.');

  const orientation = text(raw.orientation) || 'auto';
  if (!ORIENTATIONS.has(orientation)) errors.push('Screen orientation must be portrait, landscape or auto.');

  const navBarBehavior = text(raw.navBarBehavior) || 'visible';
  if (!NAV_BEHAVIORS.has(navBarBehavior)) errors.push('Navigation bar behavior must be visible, hidden or immersive.');

  const entryPathRaw = raw.entryPath === undefined || raw.entryPath === null ? '' : safeRelativePath(raw.entryPath);
  if (entryPathRaw === null) errors.push('Entry point path is not valid.');
  if (entryPathRaw && !entryPathRaw.toLowerCase().endsWith('.html')) {
    errors.push('Entry point must be an HTML file.');
  }

  const showSplash = bool(raw.showSplash, false);

  const config = {
    name,
    packageName,
    versionName,
    versionCode,
    developerName,
    description,
    themeColor,
    backgroundColor,
    orientation,
    fullscreen: bool(raw.fullscreen, false),
    statusBarVisible: bool(raw.statusBarVisible, true),
    navBarBehavior,
    internetPermission: bool(raw.internetPermission, false),
    keepScreenAwake: bool(raw.keepScreenAwake, false),
    showSplash,
    entryPath: entryPathRaw ?? '',
  };

  return { ok: errors.length === 0, errors, config };
}

export function requireValidConfig(input) {
  const result = validateBuildConfig(input);
  if (!result.ok) {
    throw new BuildError(result.errors.join(' '), { stage: 'validating' });
  }
  return result.config;
}

export function validatePng(filePath, maxBytes, label) {
  // Imported lazily by callers that have already read the file header.
  if (!filePath) return null;
  return { filePath, maxBytes, label };
}
