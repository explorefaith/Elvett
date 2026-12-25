import { useEffect, useState } from 'react';

export type ReleaseInfo = {
  tag: string;
  version: string;
  name: string;
  apkName: string;
  apkUrl: string;
  htmlUrl: string;
  size: number | null;
  publishedAt: string | null;
  sha256: string | null;
  source: 'github' | 'fallback';
};

const REPOSITORY = 'explorefaith/Elvett';
const FALLBACK_TAG = 'v0.1.0';
const FALLBACK_APK_NAME = 'Elvett-0.1.0-preview.apk';

export const GITHUB_REPO_URL = `https://github.com/${REPOSITORY}`;

export const FALLBACK_RELEASE: ReleaseInfo = {
  tag: FALLBACK_TAG,
  version: '0.1.0',
  name: 'Elvett 0.1.0 Preview',
  apkName: FALLBACK_APK_NAME,
  apkUrl: `${GITHUB_REPO_URL}/releases/download/${FALLBACK_TAG}/${FALLBACK_APK_NAME}`,
  htmlUrl: `${GITHUB_REPO_URL}/releases`,
  size: 2598069,
  publishedAt: '2026-12-25T20:32:27Z',
  sha256: '25381dcdf8f8d9f97c2c5fcd2f80c1bcfd87de8ad04e8edd560a0dfe1d13edfc',
  source: 'fallback',
};

type GitHubAsset = {
  name: string;
  browser_download_url: string;
  size: number;
};

type GitHubRelease = {
  tag_name: string;
  name: string | null;
  html_url: string;
  body: string | null;
  draft: boolean;
  published_at: string | null;
  assets: GitHubAsset[];
};

function extractSha256(body: string | null): string | null {
  if (!body) return null;
  const match = body.match(/SHA-?256[:\s]+([a-f0-9]{64})/i);
  return match ? match[1].toLowerCase() : null;
}

function toReleaseInfo(release: GitHubRelease): ReleaseInfo | null {
  const asset = release.assets.find((item) => item.name.toLowerCase().endsWith('.apk'));
  if (!asset) return null;
  const version = release.tag_name.replace(/^v/i, '');
  return {
    tag: release.tag_name,
    version,
    name: release.name || `Elvett ${version}`,
    apkName: asset.name,
    apkUrl: asset.browser_download_url,
    htmlUrl: release.html_url,
    size: asset.size,
    publishedAt: release.published_at,
    sha256: extractSha256(release.body),
    source: 'github',
  };
}

export async function fetchLatestRelease(signal?: AbortSignal): Promise<ReleaseInfo | null> {
  const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/releases?per_page=10`, {
    signal,
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!response.ok) return null;
  const releases = (await response.json()) as GitHubRelease[];
  if (!Array.isArray(releases)) return null;
  for (const release of releases) {
    if (release.draft) continue;
    const info = toReleaseInfo(release);
    if (info) return info;
  }
  return null;
}

export function usePreviewRelease(): ReleaseInfo {
  const [release, setRelease] = useState<ReleaseInfo>(FALLBACK_RELEASE);

  useEffect(() => {
    const controller = new AbortController();
    fetchLatestRelease(controller.signal)
      .then((latest) => {
        if (latest) setRelease(latest);
      })
      .catch(() => {
        // Keep the direct release link; the download still works without the API.
      });
    return () => controller.abort();
  }, []);

  return release;
}

export function formatFileSize(bytes: number | null): string {
  if (!bytes) return 'see GitHub';
  const megabytes = bytes / (1024 * 1024);
  return `${megabytes.toFixed(1)} MB`;
}

export function formatReleaseDate(iso: string | null): string {
  if (!iso) return 'Preview build';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Preview build';
  return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}
