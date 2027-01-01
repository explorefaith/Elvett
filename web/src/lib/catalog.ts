import { supabase, backendConfigured } from './supabase';

export type CatalogCategory = {
  id: number;
  slug: string;
  name: string;
  app_type: 'app' | 'game';
  description?: string | null;
  app_count?: number;
};

export type CatalogDeveloper = {
  id?: string;
  name: string;
  slug?: string;
  avatar_url?: string | null;
  website?: string | null;
  github_username?: string | null;
  github_profile_url?: string | null;
  description?: string | null;
  verified?: boolean;
};

export type CatalogApp = {
  id: string;
  slug?: string;
  name: string;
  package_name?: string;
  short_description: string;
  description: string;
  featured_description?: string | null;
  app_type: 'app' | 'game';
  icon_url?: string | null;
  feature_graphic_url?: string | null;
  website_url?: string | null;
  privacy_policy_url?: string | null;
  version_name: string;
  version_code?: number;
  min_sdk: number;
  target_sdk?: number | null;
  download_size?: number;
  sha256?: string | null;
  release_notes?: string | null;
  release_date?: string | null;
  last_updated_at?: string | null;
  published_at?: string | null;
  github_repo_full_name?: string | null;
  github_release_url?: string | null;
  github_tag?: string | null;
  rating_avg: number;
  rating_count: number;
  download_count: number;
  demo_rating?: number;
  demo_rating_count?: number;
  demo_downloads?: number;
  is_demo_listing?: boolean;
  is_featured?: boolean;
  is_editor_pick?: boolean;
  features?: string[];
  permissions?: string[];
  supported_architectures?: string[];
  developer?: CatalogDeveloper | null;
  category?: CatalogCategory | null;
  tags?: string[];
  tag_names?: string[];
  listing_meta?: Record<string, unknown> | null;
  favourite_count?: number;
};

export type CatalogScreenshot = {
  application_id: string;
  url: string;
  alt_text?: string | null;
  sort_order?: number;
};

export type CatalogReview = {
  id: string;
  rating: number;
  title?: string | null;
  body?: string | null;
  helpful_count?: number;
  verified_install?: boolean;
  is_demo?: boolean;
  created_at?: string | null;
  developer_reply?: string | null;
  author?: { display_name?: string | null; avatar_url?: string | null } | null;
};

export type CatalogVersion = {
  version_name: string;
  version_code: number;
  release_notes?: string | null;
  release_date?: string | null;
  min_sdk?: number;
  download_size?: number;
  sha256?: string | null;
  is_current?: boolean;
};

type DiscoverParams = {
  section?: string;
  type?: 'app' | 'game' | null;
  category?: string | null;
  limit?: number;
  offset?: number;
};

const discoverCache = new Map<string, CatalogApp[]>();
let categoriesCache: CatalogCategory[] | null = null;
const screenshotCache = new Map<string, CatalogScreenshot[]>();

const PERSIST_PREFIX = 'meowpack.catalog.v1:';
const PERSIST_TTL_MS = 60 * 60 * 1000;
const PERSIST_MAX_ENTRIES = 80;

type PersistedEntry<T> = { savedAt: number; data: T };

function readPersisted<T>(key: string): PersistedEntry<T> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PERSIST_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedEntry<T>;
    if (!parsed || typeof parsed.savedAt !== 'number' || !('data' in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isFresh(entry: PersistedEntry<unknown> | null): boolean {
  return Boolean(entry && Date.now() - entry.savedAt < PERSIST_TTL_MS);
}

function prunePersisted(removeCount: number): void {
  if (typeof window === 'undefined') return;
  try {
    const entries: { key: string; savedAt: number }[] = [];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (!key || !key.startsWith(PERSIST_PREFIX)) continue;
      let savedAt = 0;
      try {
        const parsed = JSON.parse(window.localStorage.getItem(key) || '') as { savedAt?: number };
        if (typeof parsed.savedAt === 'number') savedAt = parsed.savedAt;
      } catch {
        // Treat unreadable entries as oldest.
      }
      entries.push({ key, savedAt });
    }
    entries.sort((a, b) => a.savedAt - b.savedAt);
    for (const entry of entries.slice(0, removeCount)) {
      window.localStorage.removeItem(entry.key);
    }
  } catch {
    // Storage is unavailable; nothing to prune.
  }
}

function writePersisted<T>(key: string, data: T): void {
  if (typeof window === 'undefined') return;
  const storageKey = PERSIST_PREFIX + key;
  const payload = JSON.stringify({ savedAt: Date.now(), data } satisfies PersistedEntry<T>);
  try {
    window.localStorage.setItem(storageKey, payload);
  } catch {
    prunePersisted(Math.max(10, Math.ceil(PERSIST_MAX_ENTRIES / 4)));
    try {
      window.localStorage.setItem(storageKey, payload);
    } catch {
      // Storage is full or unavailable; memory cache still works for this session.
    }
  }
  try {
    let entries = 0;
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const existing = window.localStorage.key(index);
      if (existing && existing.startsWith(PERSIST_PREFIX)) entries += 1;
    }
    if (entries > PERSIST_MAX_ENTRIES) prunePersisted(entries - PERSIST_MAX_ENTRIES);
  } catch {
    // Ignore storage inspection failures.
  }
}

function asNumber(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeApp(raw: Record<string, unknown>): CatalogApp {
  return {
    ...(raw as unknown as CatalogApp),
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Untitled app'),
    short_description: String(raw.short_description ?? ''),
    description: String(raw.description ?? ''),
    app_type: raw.app_type === 'game' ? 'game' : 'app',
    version_name: String(raw.version_name ?? ''),
    min_sdk: asNumber(raw.min_sdk, 26),
    rating_avg: asNumber(raw.rating_avg),
    rating_count: asNumber(raw.rating_count),
    download_count: asNumber(raw.download_count),
    demo_rating: asNumber(raw.demo_rating),
    demo_rating_count: asNumber(raw.demo_rating_count),
    demo_downloads: asNumber(raw.demo_downloads),
    download_size: asNumber(raw.download_size),
    features: Array.isArray(raw.features) ? (raw.features as string[]) : [],
    permissions: Array.isArray(raw.permissions) ? (raw.permissions as string[]) : [],
    supported_architectures: Array.isArray(raw.supported_architectures)
      ? (raw.supported_architectures as string[])
      : [],
    tags: Array.isArray(raw.tags) ? (raw.tags as string[]) : [],
    tag_names: Array.isArray(raw.tag_names) ? (raw.tag_names as string[]) : [],
  };
}

function unwrapRows(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (data && typeof data === 'object') return [data as Record<string, unknown>];
  return [];
}

export async function fetchDiscover({
  section = 'recommended',
  type = null,
  category = null,
  limit = 12,
  offset = 0,
}: DiscoverParams): Promise<CatalogApp[]> {
  if (!backendConfigured) return [];
  const key = [section, type ?? '', category ?? '', limit, offset].join('|');
  const persistKey = `discover:${key}`;
  const stored = offset === 0 ? readPersisted<CatalogApp[]>(persistKey) : null;
  if (offset === 0) {
    if (discoverCache.has(key)) return discoverCache.get(key)!;
    if (stored && isFresh(stored)) {
      discoverCache.set(key, stored.data);
      return stored.data;
    }
  }
  try {
    const { data, error } = await supabase.rpc('discover_applications', {
      p_type: type,
      p_section: section,
      p_category: category,
      p_limit: limit,
      p_offset: offset,
    });
    if (error) throw error;
    const apps = unwrapRows(data).map(normalizeApp);
    if (offset === 0) {
      discoverCache.set(key, apps);
      writePersisted(persistKey, apps);
    }
    return apps;
  } catch {
    if (stored) {
      discoverCache.set(key, stored.data);
      return stored.data;
    }
    return [];
  }
}

export async function fetchCategories(type?: 'app' | 'game' | null): Promise<CatalogCategory[]> {
  if (!backendConfigured) return [];
  if (!categoriesCache) {
    const stored = readPersisted<CatalogCategory[]>('categories');
    if (stored && isFresh(stored)) {
      categoriesCache = stored.data;
    } else {
      try {
        const { data, error } = await supabase.rpc('marketplace_categories', { p_type: null });
        if (error) throw error;
        const list = (Array.isArray(data) ? data : []) as CatalogCategory[];
        categoriesCache = list;
        writePersisted('categories', list);
      } catch {
        categoriesCache = stored ? stored.data : [];
      }
    }
  }
  const all = categoriesCache ?? [];
  if (type) return all.filter((category) => category.app_type === type);
  return all;
}

type SearchParams = {
  query?: string;
  type?: 'app' | 'game' | null;
  category?: string | null;
  limit?: number;
  offset?: number;
};

export async function searchApps({
  query = '',
  type = null,
  category = null,
  limit = 24,
  offset = 0,
}: SearchParams): Promise<CatalogApp[]> {
  if (!backendConfigured) return [];
  const key = [query, type ?? '', category ?? '', limit, offset].join('|');
  const persistKey = `search:${key}`;
  const stored = offset === 0 ? readPersisted<CatalogApp[]>(persistKey) : null;
  if (offset === 0 && stored && isFresh(stored)) return stored.data;
  try {
    const { data, error } = await supabase.rpc('search_applications', {
      p_query: query,
      p_type: type,
      p_category: category,
      p_min_rating: null,
      p_min_downloads: null,
      p_updated_after: null,
      p_published_after: null,
      p_free_only: null,
      p_min_sdk: null,
      p_architecture: null,
      p_limit: limit,
      p_offset: offset,
    });
    if (error) throw error;
    const apps = unwrapRows(data).map(normalizeApp);
    if (offset === 0) writePersisted(persistKey, apps);
    return apps;
  } catch {
    return stored ? stored.data : [];
  }
}

export async function fetchApplication(idOrSlug: string): Promise<CatalogApp | null> {
  if (!backendConfigured || !idOrSlug) return null;
  const persistKey = `app:${idOrSlug}`;
  const stored = readPersisted<CatalogApp>(persistKey);
  if (stored && isFresh(stored)) return stored.data;
  try {
    const { data, error } = await supabase.rpc('get_application', { p_id: idOrSlug });
    if (error) throw error;
    const rows = unwrapRows(data);
    if (!rows.length) return stored ? stored.data : null;
    const app = normalizeApp(rows[0]);
    writePersisted(persistKey, app);
    return app;
  } catch {
    return stored ? stored.data : null;
  }
}

export async function fetchScreenshots(ids: string[]): Promise<Record<string, CatalogScreenshot[]>> {
  if (!backendConfigured || ids.length === 0) return {};
  const missing: string[] = [];
  for (const id of ids) {
    if (screenshotCache.has(id)) continue;
    const stored = readPersisted<CatalogScreenshot[]>(`screenshots:${id}`);
    if (stored && isFresh(stored)) {
      screenshotCache.set(id, stored.data);
      continue;
    }
    missing.push(id);
  }
  if (missing.length) {
    try {
      const chunks: string[][] = [];
      for (let i = 0; i < missing.length; i += 20) chunks.push(missing.slice(i, i + 20));
      await Promise.all(
        chunks.map(async (chunk) => {
          const { data, error } = await supabase
            .from('screenshots')
            .select('application_id,url,alt_text,sort_order')
            .in('application_id', chunk)
            .order('sort_order', { ascending: true });
          if (error) throw error;
          const list = (Array.isArray(data) ? data : []) as CatalogScreenshot[];
          for (const id of chunk) screenshotCache.set(id, []);
          for (const shot of list) {
            const bucket = screenshotCache.get(shot.application_id) ?? [];
            bucket.push(shot);
            screenshotCache.set(shot.application_id, bucket);
          }
          for (const id of chunk) {
            writePersisted(`screenshots:${id}`, screenshotCache.get(id) ?? []);
          }
        }),
      );
    } catch {
      // Fall back to any stale persisted screenshots for ids still missing.
      for (const id of missing) {
        if (screenshotCache.has(id)) continue;
        const stored = readPersisted<CatalogScreenshot[]>(`screenshots:${id}`);
        if (stored) screenshotCache.set(id, stored.data);
      }
    }
  }
  const result: Record<string, CatalogScreenshot[]> = {};
  for (const id of ids) result[id] = screenshotCache.get(id) ?? [];
  return result;
}

export async function fetchReviews(appId: string): Promise<CatalogReview[]> {
  if (!backendConfigured || !appId) return [];
  const persistKey = `reviews:${appId}`;
  const stored = readPersisted<CatalogReview[]>(persistKey);
  if (stored && isFresh(stored)) return stored.data;
  try {
    const { data, error } = await supabase.rpc('get_application_reviews', {
      p_application_id: appId,
      p_sort: 'recent',
      p_limit: 8,
      p_offset: 0,
    });
    if (error) throw error;
    const reviews = (Array.isArray(data) ? data : []) as CatalogReview[];
    writePersisted(persistKey, reviews);
    return reviews;
  } catch {
    return stored ? stored.data : [];
  }
}

export async function fetchVersions(appId: string): Promise<CatalogVersion[]> {
  if (!backendConfigured || !appId) return [];
  const persistKey = `versions:${appId}`;
  const stored = readPersisted<CatalogVersion[]>(persistKey);
  if (stored && isFresh(stored)) return stored.data;
  try {
    const { data, error } = await supabase
      .from('application_versions')
      .select('version_name,version_code,release_notes,release_date,min_sdk,download_size,sha256,is_current')
      .eq('application_id', appId)
      .order('version_code', { ascending: false })
      .limit(8);
    if (error) throw error;
    const versions = (Array.isArray(data) ? data : []) as CatalogVersion[];
    writePersisted(persistKey, versions);
    return versions;
  } catch {
    return stored ? stored.data : [];
  }
}

// Display helpers -----------------------------------------------------------

export function ratingOf(app: CatalogApp): { average: number; count: number } | null {
  const realCount = app.rating_count || 0;
  const sampleCount = app.demo_rating_count || 0;
  const total = realCount + sampleCount;
  if (total <= 0) return null;
  const sum = (app.rating_avg || 0) * realCount + (app.demo_rating || 0) * sampleCount;
  const average = sum / total;
  if (!average || average <= 0) return null;
  return { average, count: total };
}

export function downloadsOf(app: CatalogApp): number {
  return (app.download_count || 0) + (app.demo_downloads || 0);
}

export function usesSampleStats(app: CatalogApp): boolean {
  return Boolean(app.is_demo_listing || (app.demo_rating_count || 0) > 0 || (app.demo_downloads || 0) > 0);
}

export function formatCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`;
  return String(value);
}

export function formatSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
}

export function formatDate(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

export function androidVersion(minSdk?: number | null): string {
  const sdk = minSdk ?? 26;
  const names: Record<number, string> = {
    21: '5.0 Lollipop',
    22: '5.1 Lollipop',
    23: '6.0 Marshmallow',
    24: '7.0 Nougat',
    25: '7.1 Nougat',
    26: '8.0 Oreo',
    27: '8.1 Oreo',
    28: '9 Pie',
    29: '10',
    30: '11',
    31: '12',
    32: '12L',
    33: '13',
    34: '14',
    35: '15',
    36: '16',
  };
  const label = names[sdk] ?? `API ${sdk}`;
  return sdk >= 33 ? `Android ${label}` : `Android ${label}`;
}

export function appHref(app: CatalogApp): string {
  return `/app/${encodeURIComponent(app.slug || app.id)}`;
}

export function initials(name: string): string {
  return (name || 'M').trim().slice(0, 1).toUpperCase();
}

export function appDownloadUrl(app: CatalogApp): string | null {
  const meta = app.listing_meta || {};
  const assetName = typeof meta.asset_name === 'string' ? meta.asset_name : '';
  if (app.github_repo_full_name && app.github_tag && assetName) {
    return `https://github.com/${app.github_repo_full_name}/releases/download/${encodeURIComponent(
      app.github_tag,
    )}/${encodeURIComponent(assetName)}`;
  }
  if (app.github_release_url) return app.github_release_url;
  return null;
}

export function isDirectApk(app: CatalogApp): boolean {
  const meta = app.listing_meta || {};
  return Boolean(
    app.github_repo_full_name &&
      app.github_tag &&
      typeof meta.asset_name === 'string' &&
      meta.asset_name &&
      app.github_release_url,
  );
}

export function cleanReleaseNotes(text?: string | null, limit = 900): string {
  if (!text) return '';
  const trimmed = text.trim();
  if (trimmed.length <= limit) return trimmed;
  return `${trimmed.slice(0, limit).trimEnd()}…`;
}

// Attention + moderation -------------------------------------------------------
// Page views and user reports are best-effort side channels: a failure here
// must never break the page or a form the visitor is filling in.

const viewedThisSession = new Set<string>();

/** Records one view per app path per page load (StrictMode-safe). */
export async function recordAppView(appId: string): Promise<void> {
  if (!backendConfigured || !appId || typeof window === 'undefined') return;
  const key = `${appId}:${window.location.pathname}`;
  if (viewedThisSession.has(key)) return;
  viewedThisSession.add(key);
  try {
    const { error } = await supabase.rpc('record_app_view', { p_application_id: appId });
    if (error) viewedThisSession.delete(key);
  } catch {
    viewedThisSession.delete(key);
  }
}

async function publicApi<T>(payload: Record<string, unknown>): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // Anonymous submissions still work.
  }
  let response: Response;
  try {
    response = await fetch('/api/public', { method: 'POST', headers, body: JSON.stringify(payload) });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }
  if (!response.ok) {
    throw new Error(typeof body.error === 'string' ? body.error : 'That did not go through. Try again in a moment.');
  }
  return body as T;
}

export function reportApp(input: { applicationId: string; reason: string; details?: string }) {
  return publicApi<{ ok: boolean; message: string }>({ action: 'report-app', ...input });
}

export function submitFeedback(input: { category: string; body: string; email?: string; page?: string }) {
  return publicApi<{ ok: boolean; message: string }>({ action: 'feedback', ...input });
}
