import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import type { IncomingMessage } from 'node:http';
import { isIP as netIsIP, type LookupFunction } from 'node:net';
import { ApiError, fail } from './errors.js';

const GITHUB_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'www.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
  'codeload.github.com',
]);

export function isAllowedGitHubHost(hostname: string): boolean {
  return GITHUB_HOSTS.has(hostname.toLowerCase());
}

function ipv4IsPublic(address: string): boolean {
  const parts = address.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return false;
  if (a === 198 && (b === 18 || b === 19 || b === 51)) return false;
  if (a === 203 && b === 0 && parts[2] === 113) return false;
  if (a >= 224) return false;
  return true;
}

export function isPublicAddress(address: string, family: number): boolean {
  if (family === 4) return ipv4IsPublic(address);
  const normalized = address.toLowerCase();
  if (normalized === '::' || normalized === '::1') return false;
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice(7);
    if (mapped.includes('.')) return ipv4IsPublic(mapped);
    return false;
  }
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return false;
  if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
    return false;
  }
  if (normalized.startsWith('ff')) return false;
  if (normalized.startsWith('2001:db8:')) return false;
  if (normalized.startsWith('64:ff9b:')) return false;
  return true;
}

async function resolvePublicAddress(hostname: string): Promise<{ address: string; family: number }> {
  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    fail(`Could not resolve ${hostname}.`, 502);
  }
  const publicRecords = records.filter((record) => isPublicAddress(record.address, record.family));
  if (!publicRecords.length) fail('That link points to a private or reserved network address.', 400);
  return publicRecords[0];
}

function validateGitHubUrl(raw: string, label: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    fail(`${label} is not a valid link.`);
  }
  if (url.protocol !== 'https:') fail(`${label} must use https://.`);
  if (url.username || url.password) fail(`${label} must not include credentials.`);
  if (url.port && url.port !== '443') fail(`${label} must use the standard HTTPS port.`);
  if (!isAllowedGitHubHost(url.hostname)) fail(`${label} must point to GitHub.`);
  return url;
}

export type SafeResponse = {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
  finalUrl: string;
};

type SafeRequestOptions = {
  headers?: Record<string, string>;
  maxBytes: number;
  timeoutMs?: number;
  maxRedirects?: number;
  allowedHosts?: (hostname: string) => boolean;
  acceptStatuses?: number[];
  method?: 'GET' | 'POST';
  body?: string;
};

function headerValue(headers: IncomingMessage['headers'], name: string): string | undefined {
  const value = headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function requestOnce(
  url: URL,
  options: SafeRequestOptions,
  redirectsLeft: number,
): Promise<SafeResponse> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finishError = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    const lookupFn: LookupFunction = (hostname, lookupOptions, callback) => {
      const wantAll = typeof lookupOptions === 'object' && lookupOptions !== null && lookupOptions.all === true;
      lookup(hostname, { all: true, verbatim: true })
        .then((records) => {
          const ok = records.filter((record) => isPublicAddress(record.address, record.family));
          if (!ok.length) {
            const error = new Error('Blocked non-public address.');
            (error as NodeJS.ErrnoException).code = 'EBLOCKED';
            (callback as unknown as (err: Error) => void)(error);
            return;
          }
          if (wantAll) {
            (callback as unknown as (err: null, addresses: Array<{ address: string; family: number }>) => void)(null, ok);
          } else {
            callback(null, ok[0].address, ok[0].family === 6 ? 6 : 4);
          }
        })
        .catch((error) => (callback as unknown as (err: Error) => void)(error));
    };

    const req = httpsRequest(
      url,
      {
        method: options.method ?? 'GET',
        headers: {
          'User-Agent': 'MeowPack-Release-Verifier',
          ...(options.body !== undefined ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(options.body) } : {}),
          ...options.headers,
        },
        lookup: lookupFn,
        timeout: options.timeoutMs ?? 30000,
        signal: AbortSignal.timeout(options.timeoutMs ?? 30000),
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const location = headerValue(response.headers, 'location');
        if ([301, 302, 303, 307, 308].includes(status) && location) {
          response.resume();
          if (redirectsLeft <= 0) {
            finishError(new Error('Too many redirects.'));
            return;
          }
          let next: URL;
          try {
            next = new URL(location, url);
          } catch {
            finishError(new Error('Invalid redirect location.'));
            return;
          }
          if (next.protocol !== 'https:' || (next.port && next.port !== '443') || next.username || next.password) {
            finishError(new Error('Blocked redirect target.'));
            return;
          }
          const hostAllowed = options.allowedHosts ? options.allowedHosts(next.hostname) : isAllowedGitHubHost(next.hostname);
          if (!hostAllowed) {
            finishError(new Error('Blocked redirect target.'));
            return;
          }
          requestOnce(next, options, redirectsLeft - 1).then((result) => {
            if (settled) return;
            settled = true;
            resolve(result);
          }, finishError);
          return;
        }

        const contentLength = Number(headerValue(response.headers, 'content-length') ?? 0);
        if (Number.isFinite(contentLength) && contentLength > options.maxBytes) {
          response.resume();
          finishError(new Error('The remote file is larger than the allowed limit.'));
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        response.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total > options.maxBytes) {
            response.destroy(new Error('The remote file is larger than the allowed limit.'));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () => {
          if (settled) return;
          settled = true;
          resolve({
            status,
            headers: response.headers,
            body: Buffer.concat(chunks),
            finalUrl: url.toString(),
          });
        });
        response.on('error', (error) => finishError(error));
      },
    );

    req.on('timeout', () => req.destroy(new Error('The request timed out.')));
    req.on('error', (error) => finishError(error));
    req.end(options.body);
  });
}

/**
 * Validates an arbitrary outbound HTTPS URL (admin-configured AI providers):
 * https only, no credentials, standard port, and never a non-public IP literal.
 * Hostnames are resolved and checked by the safe fetch helpers.
 */
export function validatePublicHttpsUrl(raw: string, label: string): URL {
  let url: URL;
  try {
    url = new URL(String(raw ?? '').trim());
  } catch {
    fail(`${label} is not a valid URL.`);
  }
  if (url.protocol !== 'https:') fail(`${label} must use https://.`);
  if (url.username || url.password) fail(`${label} must not include credentials.`);
  if (url.port && url.port !== '443') fail(`${label} must use the standard HTTPS port.`);
  const literal = netIsIP(url.hostname.replace(/^\[|\]$/g, ''));
  if (literal && !isPublicAddress(url.hostname.replace(/^\[|\]$/g, ''), literal)) {
    fail(`${label} must not point to a private or reserved network address.`);
  }
  return url;
}

/**
 * Resolves a hostname and fails unless at least one record is a public address.
 * Used at configuration time so a bad provider URL is rejected before it is saved.
 */
export async function assertResolvesToPublicHost(hostname: string, label: string): Promise<void> {
  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    fail(`Could not resolve the ${label} host. Check the address.`, 400);
  }
  if (!records.some((record) => isPublicAddress(record.address, record.family))) {
    fail(`${label} must not point to a private or reserved network address.`, 400);
  }
}

/**
 * SSRF-guarded JSON POST to an admin-configured (non-GitHub) HTTPS endpoint.
 * DNS is pinned to validated public addresses, redirects are never followed
 * (so credentials are never forwarded to another host) and the response is
 * size-capped.
 */
export async function safeJsonPost(
  rawUrl: string,
  options: { headers?: Record<string, string>; body: unknown; timeoutMs?: number; maxBytes?: number; label?: string },
): Promise<SafeResponse> {
  const label = options.label ?? 'Provider URL';
  const url = validatePublicHttpsUrl(rawUrl, label);
  await assertResolvesToPublicHost(url.hostname, label);
  return requestOnce(
    url,
    {
      method: 'POST',
      body: JSON.stringify(options.body),
      headers: options.headers,
      maxBytes: options.maxBytes ?? 1024 * 1024,
      timeoutMs: options.timeoutMs ?? 30000,
      maxRedirects: 0,
      allowedHosts: () => false,
    },
    0,
  );
}

export async function safeGithubFetch(rawUrl: string, options: SafeRequestOptions): Promise<SafeResponse> {
  let url: URL;
  try {
    url = validateGitHubUrl(rawUrl, 'GitHub link');
  } catch (error) {
    throw error;
  }
  // Resolve once before connecting so DNS failures surface as clear errors.
  await resolvePublicAddress(url.hostname);
  const response = await requestOnce(url, { ...options, maxRedirects: options.maxRedirects ?? 5 }, options.maxRedirects ?? 5);
  if (response.status < 200 || response.status >= 300) {
    if (options.acceptStatuses?.includes(response.status)) return response;
    fail(`GitHub returned an error (${response.status}). Try again in a moment.`, response.status === 404 ? 404 : 502);
  }
  return response;
}

export async function githubApiJson<T>(url: string, missingMessage: string): Promise<T> {
  const parsed = validateGitHubUrl(url, 'GitHub API link');
  if (parsed.hostname !== 'api.github.com') fail('GitHub API requests must use api.github.com.');
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  let response: SafeResponse;
  try {
    response = await safeGithubFetch(url, {
      headers,
      maxBytes: 5 * 1024 * 1024,
      timeoutMs: 15000,
      acceptStatuses: [404],
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    fail('Could not reach GitHub. Try again in a moment.', 502);
  }
  if (response.status === 404) fail(missingMessage, 404);
  if (response.status === 403 || response.status === 429) {
    const remaining = response.headers['x-ratelimit-remaining'];
    if (remaining === '0') fail('GitHub API rate limit reached. Wait a few minutes and try again.', 503);
  }
  try {
    return JSON.parse(response.body.toString('utf8')) as T;
  } catch {
    fail('GitHub returned an unreadable response.', 502);
  }
}

export async function downloadGithubAsset(url: string, maxBytes: number): Promise<Buffer> {
  const parsed = validateGitHubUrl(url, 'APK download link');
  const response = await safeGithubFetch(parsed.toString(), {
    headers: { Accept: 'application/octet-stream' },
    maxBytes,
    timeoutMs: 45000,
  });
  if (!response.body.length) fail('The downloaded APK was empty.');
  return response.body;
}

export function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  if (!/^[a-f0-9]+$/i.test(a) || !/^[a-f0-9]+$/i.test(b)) return false;
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function signInternalPayload(secret: string, timestamp: string, rawBody: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
}

export function verifyInternalSignature(
  secret: string,
  timestamp: string | undefined,
  signature: string | undefined,
  rawBody: string,
  maxSkewSeconds = 300,
): boolean {
  if (!secret || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - ts) > maxSkewSeconds) return false;
  const expected = signInternalPayload(secret, timestamp, rawBody);
  const normalized = signature.replace(/^sha256=/, '').trim();
  return constantTimeEqualHex(expected, normalized);
}
