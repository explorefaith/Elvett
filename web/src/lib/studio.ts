import JSZip from 'jszip';
import { supabase } from './supabase';

export const STUDIO_STAGES = [
  { key: 'uploading', label: 'Uploading project', progress: 5 },
  { key: 'extracting', label: 'Extracting files', progress: 12 },
  { key: 'analyzing', label: 'Analyzing project', progress: 22 },
  { key: 'preparing', label: 'Preparing Android environment', progress: 34 },
  { key: 'resources', label: 'Compiling resources', progress: 50 },
  { key: 'building', label: 'Building APK', progress: 74 },
  { key: 'signing', label: 'Signing APK', progress: 88 },
  { key: 'validating', label: 'Validating APK', progress: 95 },
  { key: 'completed', label: 'Build completed', progress: 100 },
] as const;

export type StudioStageKey = (typeof STUDIO_STAGES)[number]['key'];

export const MAX_PROJECT_BYTES = 50 * 1024 * 1024;
export const MAX_ICON_BYTES = 2 * 1024 * 1024;
export const MAX_SPLASH_BYTES = 6 * 1024 * 1024;

export type StudioAnalysisIssue = {
  severity: 'info' | 'warning' | 'error';
  code: string;
  title: string;
  detail: string;
  file?: string;
};

export type StudioAnalysis = {
  ok: boolean;
  analysisVersion: number;
  selectedEntry: string;
  recommendedEntry: string;
  entryPoints: string[];
  counts: {
    files: number;
    bytes: number;
    html: number;
    css: number;
    js: number;
    images: number;
    fonts: number;
    audio: number;
    video: number;
    data: number;
    other: number;
  };
  totalFiles: number;
  totalBytes: number;
  files: Array<{ path: string; size: number }>;
  filesTruncated: boolean;
  externalResources: Array<{ url: string; domain: string; file: string | null; kind: string }>;
  externalDomains: string[];
  externalDependencies: Array<{ url: string; domain: string; file: string | null; kind: string }>;
  missingResources: Array<{ file: string; reference: string; resolved: string }>;
  unsupportedApis: Array<{ code: string; label: string; detail: string }>;
  offlineReady: boolean;
  internetRecommended: boolean;
  issues: StudioAnalysisIssue[];
};

export type StudioConfig = {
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

export type StudioLog = {
  at: string;
  level: 'info' | 'warning' | 'error' | 'success';
  message: string;
  stage?: string;
};

export type StudioBuildResult = {
  packageName: string;
  versionName: string;
  versionCode: number;
  minSdk: number;
  targetSdk: number | null;
  permissions: string[];
  architectures: string[];
  label: string;
  launchableActivity: string;
  entryPath: string;
  sha256: string;
  size: number;
  certificateSha256: string | null;
  durationMs: number;
  builtAt: string;
  workerId?: string;
  signing?: { scheme: string; certificateSha256: string | null };
};

export type StudioBuildJob = {
  id: string;
  projectName: string;
  projectFilename: string | null;
  entryPath: string | null;
  uploadSize: number;
  config: StudioConfig & Record<string, unknown>;
  analysis: StudioAnalysis | null;
  status: 'uploading' | 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  stage: string;
  progress: number;
  logs: StudioLog[];
  errorMessage: string | null;
  result: StudioBuildResult | null;
  artifactSize: number | null;
  artifactSha256: string | null;
  apkPackage: string | null;
  apkVersionName: string | null;
  apkVersionCode: number | null;
  apkMinSdk: number | null;
  apkTargetSdk: number | null;
  apkPermissions: string[];
  durationMs: number | null;
  workerId: string | null;
  attempts: number;
  hasIcon: boolean;
  hasSplash: boolean;
  downloadAvailable: boolean;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  completedAt: string | null;
};

export type StudioBuildSummary = {
  id: string;
  projectName: string;
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  status: StudioBuildJob['status'];
  stage: string;
  progress: number;
  errorMessage: string | null;
  artifactSize: number | null;
  durationMs: number | null;
  hasIcon: boolean;
  downloadAvailable: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  result: StudioBuildResult | null;
};

export type StudioUploadTarget = {
  bucket: string;
  path: string;
  token: string;
  signedUrl: string;
};

export type StudioBuildDetail = {
  job: StudioBuildJob;
  iconPreviewUrl: string | null;
};

export type StudioDownloadInfo = {
  url: string;
  filename: string;
  sha256: string | null;
  size: number | null;
  expiresIn: number;
};

export type StudioPrepareResponse = {
  jobId: string;
  uploads: {
    project: StudioUploadTarget;
    icon?: StudioUploadTarget;
    splash?: StudioUploadTarget;
  };
  limits: { maxProjectBytes: number; maxIconBytes: number; maxSplashBytes: number };
  job: StudioBuildJob;
};

/* API ---------------------------------------------------------------------- */

export async function studioApi<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error('Could not read your session. Sign in again.');
  const token = sessionData.session?.access_token;
  if (!token) throw new Error('Sign in again to use the Web-to-APK Studio.');

  let response: Response;
  try {
    response = await fetch('/api/studio', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, ...payload }),
    });
  } catch {
    throw new Error('Could not reach the Web-to-APK Studio service. Check your connection and try again.');
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  if (!response.ok) {
    const message = typeof body.error === 'string' ? body.error : '';
    if (!message && response.status === 404) {
      throw new Error('The Web-to-APK Studio service is not available on this deployment yet.');
    }
    throw new Error(message || 'The Web-to-APK Studio request failed.');
  }

  return body as T;
}

export async function uploadToSignedTarget(
  target: StudioUploadTarget,
  body: Blob | ArrayBuffer | File,
  contentType: string,
): Promise<void> {
  const { error } = await supabase.storage
    .from(target.bucket)
    .uploadToSignedUrl(target.path, target.token, body, { contentType, upsert: false, cacheControl: '0' });
  if (error) {
    throw new Error(`Upload failed: ${error.message || 'try again'}`);
  }
}

/* Formatting --------------------------------------------------------------- */

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '—';
  const mb = bytes / 1048576;
  if (mb >= 1) return `${mb.toFixed(mb >= 10 ? 1 : 2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (!ms || ms < 0) return '—';
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes}m ${rest}s`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function stageIndex(stage: string): number {
  const index = STUDIO_STAGES.findIndex((item) => item.key === stage);
  return index >= 0 ? index : 0;
}

/* Config validation -------------------------------------------------------- */

const PACKAGE_NAME = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;
const VERSION_NAME = /^[0-9]+(\.[0-9]+){0,3}([-+][A-Za-z0-9.-]+)?$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function validateStudioConfig(config: StudioConfig): string[] {
  const errors: string[] = [];
  const name = config.name.trim();
  if (name.length < 2 || name.length > 80) errors.push('Application name must be between 2 and 80 characters.');
  const packageName = config.packageName.trim();
  if (!PACKAGE_NAME.test(packageName) || packageName.length > 120) {
    errors.push('Package name must look like com.developer.app and use letters, numbers and dots.');
  } else if (packageName.toLowerCase() === 'com.elvett.app') {
    errors.push('com.elvett.app is reserved for the MeowPack app itself. Choose another package name.');
  }
  if (!VERSION_NAME.test(config.versionName.trim()) || config.versionName.trim().length > 40) {
    errors.push('Version must be a number such as 1.0.0 (up to four dot-separated parts).');
  }
  if (!Number.isInteger(config.versionCode) || config.versionCode < 1 || config.versionCode > 2100000000) {
    errors.push('Version code must be a whole number between 1 and 2100000000.');
  }
  if (config.developerName.trim().length < 2 || config.developerName.trim().length > 60) {
    errors.push('Developer name must be between 2 and 60 characters.');
  }
  if (config.description.trim().length > 4000) errors.push('Description must be 4000 characters or fewer.');
  if (!HEX_COLOR.test(config.themeColor)) errors.push('Theme color must be a #RRGGBB hex color.');
  if (!HEX_COLOR.test(config.backgroundColor)) errors.push('Background color must be a #RRGGBB hex color.');
  return errors;
}

/* Client-side image preparation -------------------------------------------- */

async function loadBitmap(file: Blob): Promise<{ width: number; height: number; draw: CanvasImageSource; close?: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return { width: bitmap.width, height: bitmap.height, draw: bitmap, close: () => bitmap.close() };
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('That image could not be opened.'));
      element.src = url;
    });
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
      draw: image,
      close: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not process that image.'))),
      type,
      quality,
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Could not read that image.'));
    reader.readAsDataURL(blob);
  });
}

function checkImageFile(file: File) {
  if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) {
    throw new Error('Choose a PNG, JPEG or WebP image.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('That image is larger than 15 MB. Choose a smaller file.');
  }
}

export type PreparedPng = { blob: Blob; dataUrl: string; width: number; height: number };

export async function preparePngUpload(
  file: File,
  options: { maxDimension: number; maxBytes: number; label: string },
): Promise<PreparedPng> {
  checkImageFile(file);
  const source = await loadBitmap(file);
  try {
    const scales = [1, 0.75, 0.55];
    for (const scale of scales) {
      const limit = Math.round(options.maxDimension * scale);
      const ratio = Math.min(1, limit / Math.max(source.width, source.height));
      const width = Math.max(1, Math.round(source.width * ratio));
      const height = Math.max(1, Math.round(source.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('This browser cannot process images.');
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(source.draw, 0, 0, width, height);
      const blob = await canvasToBlob(canvas, 'image/png');
      if (blob.size <= options.maxBytes) {
        return { blob, dataUrl: await blobToDataUrl(blob), width, height };
      }
    }
    throw new Error(`${options.label} is too large even after resizing. Use a simpler image under ${Math.round(options.maxBytes / 1048576)} MB.`);
  } finally {
    source.close?.();
  }
}

export async function prepareImageDataUrl(
  file: File,
  options: { maxDimension: number; maxBytes: number; format: 'png' | 'jpeg'; label: string },
): Promise<{ dataUrl: string; size: number; width: number; height: number }> {
  checkImageFile(file);
  const source = await loadBitmap(file);
  try {
    const qualities = options.format === 'png' ? [undefined] : [0.88, 0.78, 0.68, 0.58];
    const dimensions = [options.maxDimension, Math.round(options.maxDimension * 0.75), Math.round(options.maxDimension * 0.55)];
    for (const dimension of dimensions) {
      const ratio = Math.min(1, dimension / Math.max(source.width, source.height));
      const width = Math.max(1, Math.round(source.width * ratio));
      const height = Math.max(1, Math.round(source.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('This browser cannot process images.');
      if (options.format === 'jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(source.draw, 0, 0, width, height);
      for (const quality of qualities) {
        const blob = await canvasToBlob(canvas, `image/${options.format}`, quality);
        if (blob.size <= options.maxBytes) {
          return { dataUrl: await blobToDataUrl(blob), size: blob.size, width, height };
        }
      }
    }
    throw new Error(`${options.label} is too large. Use an image under ${(options.maxBytes / 1048576).toFixed(1)} MB.`);
  } finally {
    source.close?.();
  }
}

/* Client-side ZIP inspection & analysis ------------------------------------ */

const TEXT_EXTENSIONS = new Set([
  'html', 'htm', 'css', 'js', 'mjs', 'cjs', 'json', 'svg', 'xml', 'txt', 'csv', 'map', 'webmanifest',
]);
const MAX_TEXT_FILE_BYTES = 512 * 1024;
const MAX_TOTAL_TEXT_BYTES = 10 * 1024 * 1024;
const MAX_ZIP_FILES = 5000;
const MAX_UNCOMPRESSED = 250 * 1024 * 1024;
const MAX_SINGLE_FILE = 25 * 1024 * 1024;
const MAX_RATIO = 200;

const IGNORED_URL_PREFIXES = [
  'http://www.w3.org/',
  'https://www.w3.org/',
  'http://schemas.android.com/',
  'http://ns.adobe.com/',
  'http://www.apple.com/',
  'http://purl.org/',
];

const UNSUPPORTED_APIS: Array<{ code: string; label: string; pattern: RegExp; detail: string }> = [
  {
    code: 'geolocation',
    label: 'Geolocation',
    pattern: /navigator\.geolocation/,
    detail: 'GPS and location services are not granted to packaged WebView apps. Location features were left in place but will be denied at runtime.',
  },
  {
    code: 'camera_microphone',
    label: 'Camera and microphone',
    pattern: /getUserMedia|navigator\.mediaDevices/,
    detail: 'This wrapper does not request camera or microphone permission, so getUserMedia calls are rejected. Your code is unchanged.',
  },
  {
    code: 'webusb',
    label: 'WebUSB',
    pattern: /navigator\.usb\b/,
    detail: 'WebUSB is not available in Android WebView. USB features will not connect.',
  },
  {
    code: 'webbluetooth',
    label: 'Web Bluetooth',
    pattern: /navigator\.bluetooth\b/,
    detail: 'Web Bluetooth is not available in Android WebView. Bluetooth features will not connect.',
  },
  {
    code: 'webserial',
    label: 'Web Serial',
    pattern: /navigator\.serial\b/,
    detail: 'Web Serial is not available in Android WebView. Serial device features will not connect.',
  },
  {
    code: 'webhid',
    label: 'WebHID',
    pattern: /navigator\.hid\b/,
    detail: 'WebHID is not available in Android WebView. HID device features will not connect.',
  },
  {
    code: 'webnfc',
    label: 'Web NFC',
    pattern: /NDEFReader|navigator\.nfc\b/,
    detail: 'Web NFC is not available in Android WebView. NFC features will not scan tags.',
  },
  {
    code: 'webxr',
    label: 'WebXR',
    pattern: /navigator\.xr\b/,
    detail: 'WebXR is not available in this WebView wrapper. VR/AR features will not start.',
  },
  {
    code: 'notifications',
    label: 'Web Notifications',
    pattern: /Notification\.requestPermission|new\s+Notification\s*\(/,
    detail: 'Browser push notifications are not wired to Android notifications. The code runs but permission requests and notifications are unavailable.',
  },
  {
    code: 'payment_request',
    label: 'Payment Request API',
    pattern: /new\s+PaymentRequest\s*\(/,
    detail: 'Payment Request is not available in this WebView wrapper. Checkout flows based on it will not open.',
  },
  {
    code: 'shared_array_buffer',
    label: 'SharedArrayBuffer / cross-origin isolation',
    pattern: /SharedArrayBuffer/,
    detail: 'Cross-origin isolation is not enabled, so SharedArrayBuffer may be unavailable. Threaded WASM that depends on it may fail.',
  },
];

function extensionOf(value: string): string {
  const lower = value.toLowerCase();
  const dot = lower.lastIndexOf('.');
  return dot >= 0 ? lower.slice(dot + 1) : '';
}

function categoryOf(path: string): keyof StudioAnalysis['counts'] {
  const ext = extensionOf(path);
  if (ext === 'html' || ext === 'htm') return 'html';
  if (ext === 'css') return 'css';
  if (['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx'].includes(ext)) return 'js';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'bmp', 'avif'].includes(ext)) return 'images';
  if (['woff', 'woff2', 'ttf', 'otf', 'eot'].includes(ext)) return 'fonts';
  if (['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus'].includes(ext)) return 'audio';
  if (['mp4', 'webm', 'ogv', 'mov', 'm4v'].includes(ext)) return 'video';
  if (['json', 'xml', 'txt', 'csv', 'map', 'wasm', 'glb', 'gltf', 'webmanifest'].includes(ext)) return 'data';
  return 'other';
}

function safeZipPath(raw: string): string | null {
  if (!raw || raw.includes('\0') || raw.includes('\\')) return null;
  if (raw.startsWith('/') || /^[A-Za-z]:/.test(raw)) return null;
  const parts = raw.split('/').filter(Boolean);
  if (!parts.length || parts.some((part) => part === '..' || part === '.')) return null;
  if (parts.length > 24) return null;
  return parts.join('/');
}

function isJunkZipPath(name: string): boolean {
  if (name.startsWith('__MACOSX/')) return true;
  const base = name.split('/').pop() ?? '';
  return base === '.DS_Store' || base === 'Thumbs.db';
}

function isIgnoredUrl(url: string): boolean {
  return IGNORED_URL_PREFIXES.some((prefix) => url.startsWith(prefix));
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function normalizeRelative(fromFile: string, reference: string): string {
  const pathPart = reference.split('#')[0].split('?')[0].trim();
  const clean = pathPart.replace(/^\.\/+/, '');
  if (!clean) return '';
  const segments = clean.startsWith('/') ? [] : fromFile.split('/').slice(0, -1);
  const parts = clean.startsWith('/') ? clean.replace(/^\/+/, '').split('/') : [...segments, ...clean.split('/')];
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!out.length) return '';
      out.pop();
      continue;
    }
    out.push(part);
  }
  return out.join('/');
}

type RawReference = { file: string; reference: string; resolved: string };

export async function analyzeZipFile(file: File, preferredEntry?: string): Promise<StudioAnalysis> {
  if (!file.name.toLowerCase().endsWith('.zip')) {
    throw new Error('Upload your project as a .zip archive.');
  }
  if (!file.size) throw new Error('The selected ZIP file is empty.');
  if (file.size > MAX_PROJECT_BYTES) throw new Error('Project archives are limited to 50 MB.');

  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    throw new Error('Could not read that file. Try selecting it again.');
  }
  const head = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
  if (head.length < 4 || head[0] !== 0x50 || head[1] !== 0x4b) {
    throw new Error('That file is not a valid ZIP archive.');
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch (error) {
    if (error instanceof Error && /encrypted/i.test(error.message)) {
      throw new Error('Encrypted ZIP archives are not supported. Remove the password and upload again.');
    }
    throw new Error('The uploaded file is not a readable ZIP archive.');
  }

  const allEntries = Object.values(zip.files);
  if (allEntries.length > MAX_ZIP_FILES) {
    throw new Error(`The archive has ${allEntries.length} entries. The limit is ${MAX_ZIP_FILES}.`);
  }

  type EntryInfo = { raw: string; path: string; size: number; zipObject: JSZip.JSZipObject };
  const entries: EntryInfo[] = [];
  let declaredTotal = 0;

  for (const zipObject of allEntries) {
    if (zipObject.dir) {
      const safeDir = safeZipPath(zipObject.name.replace(/\/+$/, ''));
      if (safeDir === null) throw new Error('The archive contains an unsafe path.');
      continue;
    }
    const rawName = zipObject.name;
    if (isJunkZipPath(rawName)) continue;
    const safe = safeZipPath(rawName);
    if (!safe) throw new Error(`The archive contains an unsafe path (${rawName.slice(0, 80)}).`);
    const internal = (zipObject as unknown as { _data?: { uncompressedSize?: number; compressedSize?: number } })._data;
    const size = typeof internal?.uncompressedSize === 'number' ? internal.uncompressedSize : 0;
    const compressed = typeof internal?.compressedSize === 'number' ? internal.compressedSize : 0;
    if (size > MAX_SINGLE_FILE) {
      throw new Error(`${safe} is larger than the 25 MB single-file limit.`);
    }
    if (size > 1024 * 1024 && compressed > 0 && size / compressed > MAX_RATIO) {
      throw new Error(`${safe} has an unsafe compression ratio. Repackage the project without extreme compression.`);
    }
    declaredTotal += size;
    if (declaredTotal > MAX_UNCOMPRESSED) {
      throw new Error('The archive expands beyond the allowed 250 MB size limit (zip bomb protection).');
    }
    entries.push({ raw: rawName, path: safe, size, zipObject });
  }

  if (!entries.length) throw new Error('The ZIP archive contains no project files.');

  const firstSegments = new Set(entries.map((entry) => entry.path.split('/')[0]));
  const rootPrefix = firstSegments.size === 1 && entries.every((entry) => entry.path.startsWith(`${[...firstSegments][0]}/`))
    ? `${[...firstSegments][0]}/`
    : '';

  const files: Array<{ path: string; size: number }> = [];
  const fileMap = new Map<string, EntryInfo>();
  for (const entry of entries) {
    const stripped = rootPrefix ? entry.path.slice(rootPrefix.length) : entry.path;
    if (!stripped) continue;
    files.push({ path: stripped, size: entry.size });
    fileMap.set(stripped, { ...entry, path: stripped });
  }
  if (!files.length) throw new Error('The ZIP archive contains no project files.');
  const fileSet = new Set(fileMap.keys());

  const htmlFiles = files
    .filter((entry) => ['html', 'htm'].includes(extensionOf(entry.path)))
    .map((entry) => entry.path)
    .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  if (!htmlFiles.length) {
    throw new Error('No HTML entry point was found. Add an index.html to the ZIP before building.');
  }

  const rootIndex = htmlFiles.find((path) => path.toLowerCase() === 'index.html');
  const anyIndex = htmlFiles.find((path) => (path.split('/').pop() ?? '').toLowerCase() === 'index.html');
  const recommendedEntry = rootIndex ?? anyIndex ?? htmlFiles[0];
  const selectedEntry = preferredEntry && htmlFiles.includes(preferredEntry) ? preferredEntry : recommendedEntry;

  const counts: StudioAnalysis['counts'] = {
    files: files.length,
    bytes: 0,
    html: 0,
    css: 0,
    js: 0,
    images: 0,
    fonts: 0,
    audio: 0,
    video: 0,
    data: 0,
    other: 0,
  };
  for (const entry of files) {
    const key = categoryOf(entry.path);
    if (key !== 'files' && key !== 'bytes') counts[key] += 1;
    counts.bytes += entry.size;
  }

  const textCache = new Map<string, string | null>();
  let totalTextBytes = 0;
  async function readText(path: string, maxBytes = MAX_TEXT_FILE_BYTES): Promise<string | null> {
    if (!TEXT_EXTENSIONS.has(extensionOf(path))) return null;
    if (textCache.has(path)) return textCache.get(path) ?? null;
    if (totalTextBytes > MAX_TOTAL_TEXT_BYTES) return null;
    const info = fileMap.get(path);
    if (!info) return null;
    try {
      const raw = await info.zipObject.async('string');
      const slice = raw.length > maxBytes ? raw.slice(0, maxBytes) : raw;
      totalTextBytes += slice.length;
      textCache.set(path, slice);
      return slice;
    } catch {
      textCache.set(path, null);
      return null;
    }
  }

  const references: RawReference[] = [];
  const externalMap = new Map<string, { url: string; domain: string; file: string | null; kind: string }>();
  const apiHits = new Map<string, { code: string; label: string; detail: string }>();
  const issues: StudioAnalysisIssue[] = [];

  function addExternal(rawUrl: string, fromFile: string, kind: string) {
    const url = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
    if (isIgnoredUrl(url) || url.includes('www.w3.org')) return;
    const clean = url.slice(0, 300);
    let domain = '';
    try {
      domain = new URL(clean).hostname.toLowerCase();
    } catch {
      domain = '';
    }
    if (!externalMap.has(clean)) {
      externalMap.set(clean, { url: clean, domain, file: fromFile || null, kind });
    }
  }
  function addReference(reference: string, fromFile: string) {
    if (/^https?:\/\//i.test(reference) || reference.startsWith('//') || reference.startsWith('#')) return;
    if (/^(?:data:|blob:|mailto:|tel:|sms:|javascript:|about:|intent:)/i.test(reference)) return;
    const decoded = safeDecode(reference).trim();
    if (!decoded) return;
    if (decoded.startsWith('file:')) {
      issues.push({
        severity: 'warning',
        code: 'file_urls',
        title: 'file:// references were found',
        detail: `Replace ${decoded.slice(0, 80)} with a relative path so it loads from the packaged app.`,
        file: fromFile,
      });
      return;
    }
    const resolved = normalizeRelative(fromFile, decoded);
    if (!resolved) return;
    references.push({ file: fromFile, reference: decoded, resolved });
  }
  function scanCss(content: string, fromFile: string) {
    for (const match of content.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"]+))\s*\)/gi)) {
      const value = (match[1] ?? match[2] ?? match[3] ?? '').trim();
      if (!value || value.startsWith('{{') || value.includes('${') || value.includes('<%')) continue;
      if (/^https?:\/\//i.test(value) || value.startsWith('//')) addExternal(value, fromFile, 'asset');
      else if (!/^(?:data:|blob:|about:|javascript:)/i.test(value)) addReference(value, fromFile);
    }
    for (const match of content.matchAll(/@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^'")\s;]+))/gi)) {
      const value = (match[1] ?? match[2] ?? match[3] ?? '').trim();
      if (!value) continue;
      if (/^https?:\/\//i.test(value) || value.startsWith('//')) addExternal(value, fromFile, 'asset');
      else if (!/^(?:data:|blob:)/i.test(value)) addReference(value, fromFile);
    }
    for (const match of content.matchAll(/https?:\/\/[^\s"'`)<>\\)]+/g)) {
      addExternal(match[0], fromFile, 'asset');
    }
  }
  function scanScript(content: string, fromFile: string) {
    for (const api of UNSUPPORTED_APIS) {
      if (api.pattern.test(content)) {
        if (!apiHits.has(api.code)) {
          apiHits.set(api.code, { code: api.code, label: api.label, detail: api.detail });
          issues.push({
            severity: 'warning',
            code: `unsupported_api:${api.code}`,
            title: `${api.label} is not available in the packaged WebView`,
            detail: api.detail,
            file: fromFile,
          });
        }
      }
    }
    if (/navigator\.serviceWorker|serviceWorker\.register\s*\(/.test(content)) {
      issues.push({
        severity: 'warning',
        code: 'service_worker',
        title: 'Service Worker code was found',
        detail: 'Android WebView may not keep a service worker running, and the project is already packaged locally for offline use. The registration code is left unchanged; it may fail or do nothing.',
        file: fromFile,
      });
    }
    if (/\brequire\s*\(\s*['"][^'"]+['"]\s*\)|\bmodule\.exports\b|\b__dirname\b|\b__filename\b|\bprocess\.(?:env|argv|version|platform)\b/.test(content)) {
      issues.push({
        severity: 'warning',
        code: 'node_apis',
        title: 'Node.js / CommonJS APIs were found',
        detail: 'require(), module.exports and process only work in a bundler, not in a browser WebView. Make sure the project is bundled into browser-ready JavaScript before building.',
        file: fromFile,
      });
    }
    const bareImports = [...content.matchAll(/^\s*import\s+[^'"]*from\s*['"]([^./'"][^'"]*)['"]/gm)].map((match) => match[1]);
    if (bareImports.length) {
      issues.push({
        severity: 'error',
        code: 'bare_imports',
        title: 'Unbundled ES module imports were found',
        detail: `The browser cannot resolve bare module names (${[...new Set(bareImports)].slice(0, 5).join(', ')}). Bundle the project with Vite, esbuild, Rollup or a similar tool before uploading.`,
        file: fromFile,
      });
    }
    if (/file:\/\//.test(content)) {
      issues.push({
        severity: 'warning',
        code: 'file_urls',
        title: 'file:// URLs were found in scripts',
        detail: 'Packaged files are served from a private app origin, not file://. Replace file:// references with relative paths.',
        file: fromFile,
      });
    }
    for (const match of content.matchAll(/https?:\/\/[^\s"'`)<>\\)]+/g)) {
      addExternal(match[0], fromFile, 'request');
    }
  }

  for (const htmlPath of htmlFiles.slice(0, 30)) {
    const content = await readText(htmlPath);
    if (!content) continue;
    const tagRegex = /<(script|link|img|source|video|audio|iframe|embed|input|track|a|object)\b([^>]*?)>/gi;
    let match: RegExpExecArray | null;
    while ((match = tagRegex.exec(content)) !== null) {
      const tag = match[1].toLowerCase();
      const attrs = match[2] ?? '';
      const attrRegex = /\b(src|href|poster|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
      let attrMatch: RegExpExecArray | null;
      while ((attrMatch = attrRegex.exec(attrs)) !== null) {
        const attr = attrMatch[1].toLowerCase();
        const value = (attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '').trim();
        if (!value || value.startsWith('{{') || value.includes('${') || value.includes('<%')) continue;
        if (attr === 'data' && tag !== 'object') continue;
        if (/^https?:\/\//i.test(value) || value.startsWith('//')) {
          if (!isIgnoredUrl(value)) addExternal(value, htmlPath, tag === 'script' ? 'script' : tag === 'link' ? 'stylesheet' : tag === 'img' ? 'image' : 'other');
          continue;
        }
        if (tag === 'a' && (value.startsWith('#') || /^(?:mailto:|tel:)/i.test(value))) continue;
        addReference(value, htmlPath);
      }
      const styleMatch = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
      if (styleMatch) scanCss(styleMatch[1] ?? styleMatch[2] ?? '', htmlPath);
    }
    for (const styleMatch of content.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
      scanCss(styleMatch[1] ?? '', htmlPath);
    }
    for (const externalMatch of content.matchAll(/https?:\/\/[^\s"'`)<>\\)]+/g)) {
      addExternal(externalMatch[0], htmlPath, 'other');
    }
    for (const scriptMatch of content.matchAll(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)) {
      scanScript(scriptMatch[1] ?? '', htmlPath);
    }
  }

  for (const entry of files) {
    const ext = extensionOf(entry.path);
    if (ext === 'css') {
      const content = await readText(entry.path);
      if (content) scanCss(content, entry.path);
    } else if (['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx'].includes(ext)) {
      const content = await readText(entry.path);
      if (content) scanScript(content, entry.path);
    }
  }

  const missingMap = new Map<string, { file: string; reference: string; resolved: string }>();
  for (const ref of references) {
    if (fileSet.has(ref.resolved) || fileSet.has(`${ref.resolved}/index.html`)) continue;
    const key = `${ref.file}::${ref.reference}`;
    if (!missingMap.has(key)) missingMap.set(key, { file: ref.file, reference: ref.reference, resolved: ref.resolved });
  }
  const missingResources = [...missingMap.values()].slice(0, 80);
  if (missingResources.length) {
    issues.push({
      severity: 'warning',
      code: 'missing_resources',
      title: `${missingResources.length} local resource${missingResources.length === 1 ? '' : 's'} could not be found`,
      detail: `Some files referenced by your HTML or CSS are missing from the ZIP (for example ${missingResources[0].reference} in ${missingResources[0].file}). They will fail to load at runtime. Check paths and letter case.`,
    });
  }

  const externalResources = [...externalMap.values()].slice(0, 80);
  const externalDomains = [...new Set(externalResources.map((item) => item.domain).filter(Boolean))].sort();
  if (externalResources.length) {
    issues.push({
      severity: 'info',
      code: 'external_resources',
      title: `${externalResources.length} external resource${externalResources.length === 1 ? '' : 's'} detected`,
      detail: `Requests to ${externalDomains.slice(0, 6).join(', ')}${externalDomains.length > 6 ? ' and others' : ''} need Internet permission and a network connection. The project is not fully offline.`,
    });
  }
  const cleartext = externalResources.filter((item) => item.url.startsWith('http://'));
  if (cleartext.length) {
    issues.push({
      severity: 'warning',
      code: 'cleartext_http',
      title: 'Insecure http:// URLs were found',
      detail: `Cleartext HTTP is blocked for security. Switch ${cleartext[0].url} to https:// or bundle the file inside the project.`,
    });
  }
  const tsFiles = files.filter((entry) => ['ts', 'tsx'].includes(extensionOf(entry.path))).map((entry) => entry.path);
  if (tsFiles.length) {
    issues.push({
      severity: 'warning',
      code: 'typescript_sources',
      title: 'TypeScript files were detected',
      detail: `Browsers cannot run TypeScript directly (${tsFiles.slice(0, 3).join(', ')}). Upload compiled JavaScript output instead.`,
      file: tsFiles[0],
    });
  }
  if (counts.bytes > 60 * 1024 * 1024) {
    issues.push({
      severity: 'info',
      code: 'large_project',
      title: 'Large project archive',
      detail: `The extracted project is ${(counts.bytes / 1048576).toFixed(1)} MB. Large assets increase APK size and install time.`,
    });
  }

  const rank: Record<StudioAnalysisIssue['severity'], number> = { error: 3, warning: 2, info: 1 };
  issues.sort((a, b) => rank[b.severity] - rank[a.severity]);

  return {
    ok: !issues.some((issue) => issue.severity === 'error'),
    analysisVersion: 1,
    selectedEntry,
    recommendedEntry,
    entryPoints: htmlFiles,
    counts,
    totalFiles: files.length,
    totalBytes: counts.bytes,
    files: [...files].sort((a, b) => a.path.localeCompare(b.path)).slice(0, 800),
    filesTruncated: files.length > 800,
    externalResources,
    externalDomains,
    externalDependencies: externalResources.filter((item) => ['script', 'stylesheet', 'image'].includes(item.kind)),
    missingResources,
    unsupportedApis: [...apiHits.values()],
    offlineReady: externalResources.length === 0,
    internetRecommended: externalResources.length > 0,
    issues,
  };
}
