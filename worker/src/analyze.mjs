import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { BuildError } from './constants.mjs';

const TEXT_EXTENSIONS = new Set([
  'html', 'htm', 'css', 'js', 'mjs', 'cjs', 'json', 'svg', 'xml', 'txt', 'csv', 'map', 'webmanifest',
]);
const MAX_TEXT_FILE_BYTES = 512 * 1024;
const MAX_TOTAL_TEXT_BYTES = 12 * 1024 * 1024;
const MAX_FILES_IN_REPORT = 600;
const MAX_EXTERNAL_RESOURCES = 80;

const IGNORED_URL_PREFIXES = [
  'http://www.w3.org/',
  'https://www.w3.org/',
  'http://schemas.android.com/',
  'http://ns.adobe.com/',
  'http://www.apple.com/',
  'http://purl.org/',
];

const UNSUPPORTED_APIS = [
  {
    code: 'geolocation',
    label: 'Geolocation',
    pattern: /navigator\.geolocation/g,
    detail: 'GPS and location services are not granted to packaged WebView apps. Location features were left in place but will be denied at runtime.',
  },
  {
    code: 'camera_microphone',
    label: 'Camera and microphone',
    pattern: /getUserMedia|navigator\.mediaDevices/g,
    detail: 'This wrapper does not request camera or microphone permission, so getUserMedia calls are rejected. Your code is unchanged.',
  },
  {
    code: 'webusb',
    label: 'WebUSB',
    pattern: /navigator\.usb\b/g,
    detail: 'WebUSB is not available in Android WebView. USB features will not connect.',
  },
  {
    code: 'webbluetooth',
    label: 'Web Bluetooth',
    pattern: /navigator\.bluetooth\b/g,
    detail: 'Web Bluetooth is not available in Android WebView. Bluetooth features will not connect.',
  },
  {
    code: 'webserial',
    label: 'Web Serial',
    pattern: /navigator\.serial\b/g,
    detail: 'Web Serial is not available in Android WebView. Serial device features will not connect.',
  },
  {
    code: 'webhid',
    label: 'WebHID',
    pattern: /navigator\.hid\b/g,
    detail: 'WebHID is not available in Android WebView. HID device features will not connect.',
  },
  {
    code: 'webnfc',
    label: 'Web NFC',
    pattern: /NDEFReader|navigator\.nfc\b/g,
    detail: 'Web NFC is not available in Android WebView. NFC features will not scan tags.',
  },
  {
    code: 'webxr',
    label: 'WebXR',
    pattern: /navigator\.xr\b/g,
    detail: 'WebXR is not available in this WebView wrapper. VR/AR features will not start.',
  },
  {
    code: 'notifications',
    label: 'Web Notifications',
    pattern: /Notification\.requestPermission|new\s+Notification\s*\(/g,
    detail: 'Browser push notifications are not wired to Android notifications. The code runs but permission requests and notifications are unavailable.',
  },
  {
    code: 'payment_request',
    label: 'Payment Request API',
    pattern: /new\s+PaymentRequest\s*\(/g,
    detail: 'Payment Request is not available in this WebView wrapper. Checkout flows based on it will not open.',
  },
  {
    code: 'shared_array_buffer',
    label: 'SharedArrayBuffer / cross-origin isolation',
    pattern: /SharedArrayBuffer/g,
    detail: 'Cross-origin isolation is not enabled, so SharedArrayBuffer may be unavailable. Threaded WASM that depends on it may fail.',
  },
];

function extensionOf(filePath) {
  const base = filePath.toLowerCase();
  const dot = base.lastIndexOf('.');
  return dot >= 0 ? base.slice(dot + 1) : '';
}

function categoryOf(filePath) {
  const ext = extensionOf(filePath);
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

function isTextFile(filePath) {
  return TEXT_EXTENSIONS.has(extensionOf(filePath));
}

function isExternalUrl(url) {
  return /^https?:\/\//i.test(url) || url.startsWith('//');
}

function isIgnoredUrl(url) {
  return IGNORED_URL_PREFIXES.some((prefix) => url.startsWith(prefix));
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function normalizeRelative(fromFile, reference) {
  const pathPart = reference.split('#')[0].split('?')[0].trim();
  const clean = pathPart.replace(/^\.\/+/, '');
  if (!clean) return '';
  const base = path.posix.dirname(fromFile);
  const joined = clean.startsWith('/') ? clean.replace(/^\/+/, '') : path.posix.join(base === '.' ? '' : base, clean);
  const normalized = path.posix.normalize(joined);
  if (normalized.startsWith('..') || normalized === '.') return '';
  return normalized;
}

function collectHtmlReferences(content, file, addReference, addExternal) {
  const tagRegex =
    /<(script|link|img|source|video|audio|iframe|embed|input|track|a|object)\b([^>]*?)>/gi;
  let match;
  while ((match = tagRegex.exec(content)) !== null) {
    const tag = match[1].toLowerCase();
    const attrs = match[2] ?? '';
    const attrRegex = /\b(src|href|poster|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
    let attrMatch;
    while ((attrMatch = attrRegex.exec(attrs)) !== null) {
      const attr = attrMatch[1].toLowerCase();
      const rawValue = (attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '').trim();
      if (!rawValue) continue;
      if (rawValue.startsWith('{{') || rawValue.includes('<%') || rawValue.includes('${')) continue;
      if (/^https?:\/\//i.test(rawValue) || rawValue.startsWith('//')) {
        if (isIgnoredUrl(rawValue)) continue;
        const kind = tag === 'script' ? 'script' : tag === 'link' ? 'stylesheet' : tag === 'img' ? 'image' : 'other';
        addExternal(rawValue, file, kind);
        continue;
      }
      if (tag === 'a' && (rawValue.startsWith('#') || rawValue.startsWith('mailto:') || rawValue.startsWith('tel:'))) continue;
      if (/^(?:mailto:|tel:|sms:|javascript:|data:|blob:|about:|intent:)/i.test(rawValue)) continue;
      if (attr === 'data' && tag !== 'object') continue;
      addReference(rawValue, file, tag);
    }
    // Inline style attributes can point at local assets too.
    const styleMatch = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    if (styleMatch) {
      const style = styleMatch[1] ?? styleMatch[2] ?? '';
      scanCss(style, file, addReference, addExternal);
    }
  }
  const styleBlock = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  while ((match = styleBlock.exec(content)) !== null) {
    scanCss(match[1] ?? '', file, addReference, addExternal);
  }
}

function scanCss(content, file, addReference, addExternal) {
  const urlRegex = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"]+))\s*\)/gi;
  let match;
  while ((match = urlRegex.exec(content)) !== null) {
    handleCssReference((match[1] ?? match[2] ?? match[3] ?? '').trim(), file, addReference, addExternal);
  }
  const importRegex = /@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^'")\s;]+))/gi;
  while ((match = importRegex.exec(content)) !== null) {
    handleCssReference((match[1] ?? match[2] ?? match[3] ?? '').trim(), file, addReference, addExternal);
  }
}

function handleCssReference(value, file, addReference, addExternal) {
  if (!value) return;
  if (value.startsWith('{{') || value.includes('<%') || value.includes('${')) return;
  if (/^https?:\/\//i.test(value) || value.startsWith('//')) {
    if (!isIgnoredUrl(value)) addExternal(value, file, 'asset');
    return;
  }
  if (/^(?:data:|blob:|about:|javascript:)/i.test(value)) return;
  addReference(value, file, 'css');
}

function findExternalUrls(content, addExternal) {
  const regex = /(?:https?:)?\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?::\d+)?(?:\/[^\s"'`)<>\\)]*)?/g;
  let match;
  let count = 0;
  while ((match = regex.exec(content)) !== null && count < 30) {
    const url = match[0];
    if (isIgnoredUrl(url)) continue;
    if (url.includes('www.w3.org')) continue;
    addExternal(url, '', 'unknown');
    count += 1;
  }
}

function scanScript(content, file, issues, apiHits) {
  for (const api of UNSUPPORTED_APIS) {
    api.pattern.lastIndex = 0;
    if (api.pattern.test(content)) {
      apiHits.set(api.code, { code: api.code, label: api.label, detail: api.detail });
      issues.push({
        severity: 'warning',
        code: `unsupported_api:${api.code}`,
        title: `${api.label} is not available in the packaged WebView`,
        detail: api.detail,
        file,
      });
    }
  }
  if (/navigator\.serviceWorker|serviceWorker\.register\s*\(/.test(content)) {
    issues.push({
      severity: 'warning',
      code: 'service_worker',
      title: 'Service Worker code was found',
      detail: 'Android WebView may not keep a service worker running, and the project is already packaged locally for offline use. The registration code is left unchanged; it may fail or do nothing.',
      file,
    });
  }
  if (/\brequire\s*\(\s*['"][^'"]+['"]\s*\)|\bmodule\.exports\b|\b__dirname\b|\b__filename\b|\bprocess\.(?:env|argv|version|platform)\b/.test(content)) {
    issues.push({
      severity: 'warning',
      code: 'node_apis',
      title: 'Node.js / CommonJS APIs were found',
      detail: 'require(), module.exports and process only work in a bundler, not in a browser WebView. Make sure the project is bundled into browser-ready JavaScript before building.',
      file,
    });
  }
  const bareImports = [...content.matchAll(/^\s*import\s+[^'"]*from\s*['"]([^./'"][^'"]*)['"]/gm)].map((m) => m[1]);
  if (bareImports.length) {
    issues.push({
      severity: 'error',
      code: 'bare_imports',
      title: 'Unbundled ES module imports were found',
      detail: `The browser cannot resolve bare module names (${[...new Set(bareImports)].slice(0, 5).join(', ')}). Bundle the project with Vite, esbuild, Rollup or a similar tool before uploading.`,
      file,
    });
  }
  if (/file:\/\//.test(content)) {
    issues.push({
      severity: 'warning',
      code: 'file_urls',
      title: 'file:// URLs were found in scripts',
      detail: 'Packaged files are served from a private app origin, not file://. Replace file:// references with relative paths.',
      file,
    });
  }
  if (/<script[^>]+type\s*=\s*["']text\/typescript/i.test(content) || /\.tsx?$/i.test(file)) {
    // handled at project level
  }
}

function severityRank(severity) {
  if (severity === 'error') return 3;
  if (severity === 'warning') return 2;
  return 1;
}

export async function analyzeProject({ projectDir, files, entryPath = '' }) {
  const fileSet = new Set(files.map((file) => file.path));
  const htmlFiles = files
    .filter((file) => ['html', 'htm'].includes(extensionOf(file.path)))
    .map((file) => file.path)
    .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  const entryPoints = htmlFiles;

  // Recommended entry: root index.html, then any shallowest index.html, then shallowest html.
  const rootIndex = htmlFiles.find((file) => file.toLowerCase() === 'index.html');
  const anyIndex = htmlFiles.find((file) => path.posix.basename(file).toLowerCase() === 'index.html');
  const recommendedEntry = rootIndex ?? anyIndex ?? htmlFiles[0] ?? '';

  let selectedEntry = '';
  const issues = [];
  if (entryPath) {
    if (!fileSet.has(entryPath)) {
      throw new BuildError(`Your selected entry point (${entryPath}) was not found in the project.`, { stage: 'analyzing' });
    }
    if (!['html', 'htm'].includes(extensionOf(entryPath))) {
      throw new BuildError('Your selected entry point must be an HTML file.', { stage: 'analyzing' });
    }
    selectedEntry = entryPath;
  } else {
    selectedEntry = recommendedEntry;
  }

  if (!selectedEntry) {
    throw new BuildError(
      'No HTML entry point was found. Add an index.html to the ZIP before building.',
      { stage: 'analyzing' },
    );
  }

  const counts = { files: files.length, bytes: 0, html: 0, css: 0, js: 0, images: 0, fonts: 0, audio: 0, video: 0, data: 0, other: 0 };
  for (const file of files) {
    counts[categoryOf(file.path)] += 1;
    counts.bytes += file.size || 0;
  }

  const textCache = new Map();
  let totalTextBytes = 0;
  async function readText(filePath) {
    if (!isTextFile(filePath)) return null;
    if (textCache.has(filePath)) return textCache.get(filePath);
    if (totalTextBytes > MAX_TOTAL_TEXT_BYTES) return null;
    try {
      const buffer = await readFile(path.join(projectDir, filePath));
      const slice = buffer.length > MAX_TEXT_FILE_BYTES ? buffer.subarray(0, MAX_TEXT_FILE_BYTES) : buffer;
      totalTextBytes += slice.length;
      const text = slice.toString('utf8');
      textCache.set(filePath, text);
      return text;
    } catch {
      return null;
    }
  }

  const references = [];
  const externalMap = new Map();
  const apiHits = new Map();
  function addReference(reference, fromFile, tag) {
    if (isExternalUrl(reference) || reference.startsWith('#')) return;
    if (/^(?:data:|blob:|mailto:|tel:|sms:|javascript:|about:|intent:)/i.test(reference)) return;
    const decoded = safeDecode(reference).trim();
    if (!decoded || decoded.startsWith('//')) return;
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
    references.push({ file: fromFile, reference: decoded, resolved, tag });
  }
  function addExternal(rawUrl, fromFile, kind) {
    const url = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
    if (isIgnoredUrl(url)) return;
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

  // Scan HTML files for resources.
  for (const file of htmlFiles.slice(0, 30)) {
    const text = await readText(file);
    if (!text) continue;
    collectHtmlReferences(text, file, addReference, addExternal);
    findExternalUrls(text, (url, from, kind) => addExternal(url, from || file, kind));
  }

  // Scan CSS files.
  for (const file of files) {
    if (extensionOf(file.path) !== 'css') continue;
    const text = await readText(file.path);
    if (!text) continue;
    scanCss(text, file.path, addReference, addExternal);
    findExternalUrls(text, (url) => addExternal(url, file.path, 'asset'));
  }

  // Scan scripts.
  for (const file of files) {
    const ext = extensionOf(file.path);
    if (!['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx'].includes(ext)) continue;
    const text = await readText(file.path);
    if (!text) continue;
    scanScript(text, file.path, issues, apiHits);
    findExternalUrls(text, (url) => addExternal(url, file.path, 'request'));
  }

  // Also inspect inline scripts inside HTML.
  const selectedHtml = await readText(selectedEntry);
  if (selectedHtml) {
    const inlineScriptRegex = /<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
    let match;
    while ((match = inlineScriptRegex.exec(selectedHtml)) !== null) {
      scanScript(match[1] ?? '', selectedEntry, issues, apiHits);
    }
  }

  const missingMap = new Map();
  for (const ref of references) {
    if (fileSet.has(ref.resolved)) continue;
    // Directory-style references resolve to index.html.
    if (fileSet.has(`${ref.resolved}/index.html`)) continue;
    if (ref.looksLikeRoute) continue;
    // Query/hash stripped already. Ignore directories that exist implicitly.
    const key = `${ref.file}::${ref.reference}`;
    if (!missingMap.has(key)) {
      missingMap.set(key, {
        file: ref.file,
        reference: ref.reference,
        resolved: ref.resolved,
      });
    }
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

  const externalResources = [...externalMap.values()].slice(0, MAX_EXTERNAL_RESOURCES);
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
  if (externalResources.length) {
    // Permission check is added by the caller which knows the config; signal it.
    issues.push({
      severity: 'info',
      code: 'requires_internet',
      title: 'Internet permission is recommended',
      detail: 'The project references external URLs. Enable Internet permission in Application Configuration if you want them to load.',
    });
  }

  // TypeScript source warning.
  const tsFiles = files.filter((file) => ['ts', 'tsx'].includes(extensionOf(file.path))).map((file) => file.path);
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

  const hasErrors = issues.some((issue) => issue.severity === 'error');
  if (hasErrors) {
    throw new BuildError(
      issues.find((issue) => issue.severity === 'error').detail,
      { stage: 'analyzing' },
    );
  }

  issues.sort((a, b) => severityRank(b.severity) - severityRank(a.severity));

  return {
    ok: true,
    analysisVersion: 1,
    selectedEntry,
    recommendedEntry,
    entryPoints,
    counts,
    totalFiles: files.length,
    totalBytes: counts.bytes,
    files: [...files]
      .sort((a, b) => a.path.localeCompare(b.path))
      .slice(0, MAX_FILES_IN_REPORT),
    filesTruncated: files.length > MAX_FILES_IN_REPORT,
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
