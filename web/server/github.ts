import { createHash, randomUUID } from 'node:crypto';
import { unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AppInfoParser from 'app-info-parser';
import JSZip from 'jszip';
import { fail } from './errors.js';
import { maxApkBytes } from './config.js';
import { downloadGithubAsset, githubApiJson } from './security.js';

export type ReleaseRef = { owner: string; repo: string; tag: string | null; latest: boolean };

export type GitHubRepo = {
  id: number;
  full_name: string;
  html_url: string;
  private: boolean;
  owner: { login: string };
};

export type GitHubAsset = {
  id: number;
  name: string;
  size: number;
  state?: string;
  browser_download_url: string;
  updated_at?: string;
  digest?: string | null;
};

export type GitHubRelease = {
  id: number;
  tag_name: string;
  name: string | null;
  html_url: string;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
  published_at: string | null;
  created_at: string;
  assets: GitHubAsset[];
};

export type IconData = { buffer: Buffer; contentType: string; extension: string };

export type VerifiedRelease = {
  repoId: number;
  repoFullName: string;
  repoHtmlUrl: string;
  ownerLogin: string;
  releaseId: number;
  releaseUrl: string;
  tag: string;
  releaseNotes: string;
  releaseDate: string;
  assetId: number;
  assetName: string;
  assetUrl: string;
  assetUpdatedAt: string | null;
  assetDigest: string | null;
  size: number;
  sha256: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  minSdk: number;
  targetSdk: number | null;
  permissions: string[];
  architectures: string[];
  icon: IconData | null;
  apkBuffer: Buffer;
};

export type DeveloperGate = { github_username: string };

const PACKAGE_NAME = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;

export function parseReleaseUrl(value: string): ReleaseRef {
  const clean = value.trim();
  if (clean.length < 10 || clean.length > 500) {
    fail('Use a public GitHub release link, like https://github.com/owner/repo/releases/tag/v1.0.0.');
  }
  let url: URL;
  try {
    url = new URL(clean);
  } catch {
    fail('Use a public GitHub release link, like https://github.com/owner/repo/releases/tag/v1.0.0.');
  }
  if (url.protocol !== 'https:' || !['github.com', 'www.github.com'].includes(url.hostname.toLowerCase())) {
    fail('Use a public GitHub release link, like https://github.com/owner/repo/releases/tag/v1.0.0.');
  }
  if (url.username || url.password) fail('Release links must not include credentials.');
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 4 || parts[2] !== 'releases') {
    fail('Use a release page link, not a file or download link.');
  }
  const owner = parts[0];
  const repo = parts[1];
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) {
    fail('Use a public GitHub release link, like https://github.com/owner/repo/releases/tag/v1.0.0.');
  }
  if (parts[3] === 'latest' && parts.length === 4) {
    return { owner, repo, tag: null, latest: true };
  }
  if (parts[3] === 'tag' && parts.length >= 5) {
    const tag = decodeURIComponent(parts.slice(4).join('/'));
    if (!tag || tag.length > 200 || /[\0\r\n]/.test(tag)) {
      fail('That release tag is not valid.');
    }
    return { owner, repo, tag, latest: false };
  }
  fail('Paste the release page link (…/releases/tag/v1.0.0 or …/releases/latest), not a download link.');
}

export function sniffImage(buffer: Buffer): { contentType: string; extension: string } | null {
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { contentType: 'image/png', extension: 'png' };
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }
  if (
    buffer.length >= 12 &&
    buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
    buffer.slice(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { contentType: 'image/webp', extension: 'webp' };
  }
  return null;
}

export function iconFromDataUrl(value: string | undefined): IconData | null {
  if (!value?.startsWith('data:image/')) return null;
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i.exec(value);
  if (!match) return null;
  try {
    const buffer = Buffer.from(match[2], 'base64');
    if (!buffer.length || buffer.length > 2 * 1024 * 1024) return null;
    const sniffed = sniffImage(buffer);
    return sniffed ? { buffer, ...sniffed } : null;
  } catch {
    return null;
  }
}

function densityRank(name: string): number {
  if (/xxxhdpi/i.test(name)) return 5;
  if (/xxhdpi/i.test(name)) return 4;
  if (/xhdpi/i.test(name)) return 3;
  if (/hdpi/i.test(name)) return 2;
  if (/mdpi/i.test(name)) return 1;
  return 0;
}

export function validateApkArchive(names: string[]): void {
  if (names.length > 20000) fail('This APK archive has too many entries.');
  let hasManifest = false;
  let hasDex = false;
  for (const name of names) {
    if (name.startsWith('/') || name.includes('\\') || name.split('/').includes('..')) {
      fail('This APK contains an unsafe archive path.');
    }
    if (name === 'AndroidManifest.xml') hasManifest = true;
    if (/^classes\d*\.dex$/.test(name)) hasDex = true;
  }
  if (!hasManifest || !hasDex) {
    fail('This APK is missing its manifest or compiled code.');
  }
}

export async function extractFromZip(buffer: Buffer): Promise<{ architectures: string[]; icon: IconData | null; entries: string[] }> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const names = Object.keys(zip.files);
    validateApkArchive(names);
    const architectures = Array.from(
      new Set(
        names
          .map((name) => /^lib\/([^/]+)\/[^/]+\.so$/.exec(name)?.[1])
          .filter((value): value is string => Boolean(value)),
      ),
    ).sort();

    const candidates = names.filter(
      (name) =>
        /\.(png|webp)$/i.test(name) &&
        /(?:^|\/)(ic_launcher|icon|launcher|app_icon)[^/]*\.(png|webp)$/i.test(name) &&
        !/(foreground|background|monochrome|round)/i.test(name),
    );
    const exact = candidates.filter((name) => /\/ic_launcher\.(png|webp)$/i.test(name));
    const pool = (exact.length ? exact : candidates).sort((a, b) => densityRank(b) - densityRank(a));
    let icon: IconData | null = null;
    for (const name of pool.slice(0, 8)) {
      try {
        const file = await zip.file(name)?.async('nodebuffer');
        if (!file || !file.length || file.length > 2 * 1024 * 1024) continue;
        const sniffed = sniffImage(Buffer.from(file));
        if (sniffed) {
          icon = { buffer: Buffer.from(file), ...sniffed };
          break;
        }
      } catch {
        // Try the next candidate.
      }
    }
    return { architectures, icon, entries: names };
  } catch (error) {
    if (error instanceof Error && error.message.includes('unsafe archive path')) throw error;
    if (error instanceof Error && (error.message.includes('missing its manifest') || error.message.includes('too many entries'))) throw error;
    fail('This APK could not be read. Upload a valid signed Android APK.');
  }
}

export async function inspectRelease(developer: DeveloperGate, releaseLink: string): Promise<VerifiedRelease> {
  const ref = parseReleaseUrl(releaseLink);
  const repo = await githubApiJson<GitHubRepo>(
    `https://api.github.com/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`,
    'GitHub could not find that public repository. Check the link and make sure the repository is public.',
  );
  if (repo.private) fail('Only public GitHub repositories can be published on MeowPack.');
  if (repo.owner.login.toLowerCase() !== developer.github_username.toLowerCase()) {
    fail(
      `This repository belongs to @${repo.owner.login}, but your developer account is linked to @${developer.github_username}. Use a repository owned by @${developer.github_username}.`,
      403,
    );
  }

  const release = ref.latest
    ? await githubApiJson<GitHubRelease>(
        `https://api.github.com/repos/${repo.full_name}/releases/latest`,
        'This repository has no published release yet. Publish a release with an APK first.',
      )
    : await githubApiJson<GitHubRelease>(
        `https://api.github.com/repos/${repo.full_name}/releases/tags/${encodeURIComponent(ref.tag ?? '')}`,
        'GitHub could not find a published release with that tag. Check the link and publish the release first.',
      );
  if (release.draft) fail('This release is a draft. Publish it on GitHub first.');

  const apkAssets = (release.assets ?? []).filter(
    (asset) => asset.name.toLowerCase().endsWith('.apk') && (asset.state ?? 'uploaded') === 'uploaded',
  );
  if (!apkAssets.length) {
    fail('This release has no APK file. Attach one universal .apk file to the release and try again.');
  }
  if (apkAssets.length > 1) {
    fail(`This release has ${apkAssets.length} APK files (${apkAssets.map((asset) => asset.name).join(', ')}). Attach one universal APK.`);
  }
  const asset = apkAssets[0];
  const limit = maxApkBytes();
  if (!asset.size || asset.size <= 0) fail('The APK file is empty.');
  if (asset.size > limit) {
    fail(`The APK is ${(asset.size / 1048576).toFixed(1)} MB. The portal accepts APKs up to ${limit / 1048576} MB.`);
  }

  const buffer = await downloadGithubAsset(asset.browser_download_url, limit);
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  if (asset.digest) {
    const expectedDigest = String(asset.digest).toLowerCase();
    if (/^sha256:[a-f0-9]{64}$/.test(expectedDigest) && expectedDigest !== `sha256:${sha256}`) {
      fail('The downloaded APK does not match the digest reported by GitHub.', 502);
    }
  }

  // ZIP magic: reject HTML redirects or other file types masquerading as an APK.
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    fail('The downloaded file is not a valid APK archive.');
  }

  const tempFile = join(tmpdir(), `meowpack-${randomUUID()}.apk`);
  let parsed: Awaited<ReturnType<AppInfoParser['parse']>>;
  try {
    await writeFile(tempFile, buffer);
    parsed = await new AppInfoParser(tempFile).parse();
  } catch {
    fail('This APK could not be read. Upload a valid signed Android APK.');
  } finally {
    await unlink(tempFile).catch(() => undefined);
  }

  const packageName = String(parsed.package ?? '').trim();
  if (!PACKAGE_NAME.test(packageName)) fail('The APK package name is missing or invalid.');
  const versionName = String(parsed.versionName ?? '').trim();
  if (!versionName || versionName.length > 64) fail('The APK version name is missing or too long.');
  const versionCode = Number(parsed.versionCode);
  if (!Number.isInteger(versionCode) || versionCode <= 0) fail('The APK version code is missing or invalid.');
  const minSdk = Number(parsed.usesSdk?.minSdkVersion ?? 0);
  if (!Number.isInteger(minSdk) || minSdk < 21 || minSdk > 100) {
    fail('The APK minimum Android version (minSdk) must be between 21 and 100.');
  }
  const targetSdkRaw = Number(parsed.usesSdk?.targetSdkVersion ?? 0);
  const targetSdk = Number.isInteger(targetSdkRaw) && targetSdkRaw >= minSdk && targetSdkRaw <= 100 ? targetSdkRaw : null;

  const permissions = Array.from(
    new Set(
      (parsed.usesPermissions ?? [])
        .map((item) => String(item?.name ?? '').trim())
        .filter((name) => name.length > 0 && name.length <= 120),
    ),
  ).slice(0, 120);

  const zipInfo = await extractFromZip(buffer);
  const icon = iconFromDataUrl(parsed.icon) ?? zipInfo.icon;

  return {
    repoId: repo.id,
    repoFullName: repo.full_name,
    repoHtmlUrl: repo.html_url,
    ownerLogin: repo.owner.login,
    releaseId: release.id,
    releaseUrl: release.html_url,
    tag: release.tag_name,
    releaseNotes: (release.body ?? '').trim().slice(0, 4000),
    releaseDate: release.published_at ?? release.created_at ?? new Date().toISOString(),
    assetId: asset.id,
    assetName: asset.name,
    assetUrl: asset.browser_download_url,
    assetUpdatedAt: asset.updated_at ?? null,
    assetDigest: asset.digest ?? null,
    size: buffer.length,
    sha256,
    packageName,
    versionName: versionName.slice(0, 64),
    versionCode,
    minSdk,
    targetSdk,
    permissions,
    architectures: zipInfo.architectures,
    icon,
    apkBuffer: buffer,
  };
}

export type ReleaseMetadataSnapshot = {
  repoFullName: string;
  releaseId: number;
  tag: string;
  assetId: number;
  assetName: string;
  assetSize: number;
  assetDigest: string | null;
};

export async function fetchReleaseMetadata(repoFullName: string, releaseId: number, assetId: number): Promise<ReleaseMetadataSnapshot> {
  const repo = String(repoFullName ?? '').trim();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) fail('The stored repository name is invalid.', 500);
  const release = await githubApiJson<GitHubRelease>(
    `https://api.github.com/repos/${repo}/releases/${encodeURIComponent(String(releaseId))}`,
    'The GitHub release is no longer available.',
  );
  const asset = (release.assets ?? []).find((item) => Number(item.id) === Number(assetId));
  if (!asset) fail('The APK asset was removed from the GitHub release.', 409);
  if ((asset.state ?? 'uploaded') !== 'uploaded') fail('The APK asset is no longer available on GitHub.', 409);
  return {
    repoFullName: repo,
    releaseId: release.id,
    tag: release.tag_name,
    assetId: asset.id,
    assetName: asset.name,
    assetSize: asset.size,
    assetDigest: asset.digest ?? null,
  };
}
