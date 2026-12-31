import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import AppInfoParser from 'app-info-parser';
import { ApiError, fail } from '../server/errors.js';
import { extractFromZip, iconFromDataUrl, inspectRelease, sniffImage, type IconData } from '../server/github.js';
import { notifySubmissionReceived } from '../server/email.js';
import { BUILD_ARTIFACT_BUCKET, queueVerification } from '../server/submissions.js';

const MAX_APK_BYTES = 80 * 1024 * 1024;
const MAX_SCREENSHOTS = 8;
const PACKAGE_NAME = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const GITHUB_USERNAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ApiBody = Record<string, unknown>;
export type ApiResult = { status: number; body: Record<string, unknown> };

type DeveloperRow = {
  id: string;
  user_id: string;
  name: string;
  slug: string;
  avatar_url: string | null;
  description: string;
  website: string | null;
  github_username: string;
  github_profile_url: string;
  verified: boolean;
  created_at: string;
  updated_at?: string;
};

type ApplicationRow = {
  id: string;
  developer_id: string;
  category_id: number;
  name: string;
  slug: string;
  package_name: string;
  short_description: string;
  description: string;
  featured_description: string | null;
  app_type: 'app' | 'game';
  icon_url: string | null;
  feature_graphic_url: string | null;
  privacy_policy_url: string | null;
  website_url: string | null;
  status: string;
  version_name: string;
  version_code: number;
  min_sdk: number;
  target_sdk: number | null;
  supported_architectures: string[];
  permissions: string[];
  download_size: number;
  sha256: string;
  release_notes: string | null;
  release_date: string | null;
  last_updated_at: string | null;
  github_repo_full_name: string | null;
  github_release_url: string | null;
  github_release_id: number | null;
  github_tag: string | null;
  rating_avg: number;
  rating_count: number;
  download_count: number;
  is_featured: boolean;
  is_editor_pick: boolean;
  is_free: boolean;
  created_at: string;
  updated_at: string;
  published_at: string | null;
};

type CategoryRow = {
  id: number;
  slug: string;
  name: string;
  app_type: 'app' | 'game';
};

type BuildJobRow = {
  id: string;
  developer_id: string;
  user_id: string;
  project_name: string;
  icon_path: string | null;
  status: string;
  artifact_path: string | null;
  artifact_size: number | null;
  artifact_sha256: string | null;
  config: Record<string, unknown> | null;
  result: Record<string, unknown> | null;
  apk_package: string | null;
  apk_version_name: string | null;
  apk_version_code: number | null;
  apk_min_sdk: number | null;
  apk_target_sdk: number | null;
  apk_permissions: string[] | null;
};

function env(name: string): string {
  const value = process.env[name];
  if (!value) fail(`The server is missing the ${name} variable.`, 500);
  return value;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function requiredText(value: unknown, label: string, min: number, max: number): string {
  const clean = text(value);
  if (clean.length < min || clean.length > max) {
    fail(`${label} must be between ${min} and ${max} characters.`);
  }
  return clean;
}

function optionalText(value: unknown, label: string, max: number): string | null {
  if (value === null || value === undefined) return null;
  const clean = text(value);
  if (!clean) return null;
  if (clean.length > max) fail(`${label} must be ${max} characters or fewer.`);
  return clean;
}

function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.includes('.');
  } catch {
    return false;
  }
}

function httpsUrl(value: unknown, label: string, required: boolean): string | null {
  const clean = text(value);
  if (!clean) {
    if (required) fail(`${label} is required.`);
    return null;
  }
  if (clean.length > 600 || !isHttpsUrl(clean)) fail(`${label} must be a full https:// link.`);
  return clean;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '') || 'app';
}

function uuid(value: unknown, label: string): string {
  const clean = text(value);
  if (!UUID.test(clean)) fail(`${label} is not valid.`);
  return clean;
}

function arrayValue(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function unwrap<T>(result: { data: T | null; error: { message?: string; code?: string } | null }, label: string): T {
  if (result.error) {
    throw new ApiError(500, `${label} failed. ${result.error.message ?? ''}`.trim());
  }
  return (result.data ?? null) as T;
}

function isMissingBucket(error: { message?: string } | null): boolean {
  const message = error?.message?.toLowerCase() ?? '';
  return message.includes('not found') || message.includes('does not exist');
}

async function ensureAssetBucket(admin: SupabaseClient): Promise<void> {
  const { data, error } = await admin.storage.getBucket('app-assets');
  if (data && !error) return;
  if (error && !isMissingBucket(error)) return;
  await admin.storage.createBucket('app-assets', {
    public: true,
    fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
  });
}

async function ensureReleasesBucket(admin: SupabaseClient): Promise<void> {
  const { data, error } = await admin.storage.getBucket('app-releases');
  if (data && !error) return;
  if (error && !isMissingBucket(error)) return;
  await admin.storage.createBucket('app-releases', {
    public: true,
    fileSizeLimit: 100 * 1024 * 1024,
    allowedMimeTypes: ['application/vnd.android.package-archive'],
  });
}

type Context = { user: User; admin: SupabaseClient };

async function authenticate(authorization: string | undefined): Promise<Context> {
  if (!authorization?.startsWith('Bearer ')) {
    fail('Sign in to open the developer studio.', 401);
  }
  const token = authorization.slice(7).trim();
  if (!token) fail('Sign in to open the developer studio.', 401);

  const url = env('SUPABASE_URL');
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
  if (!anonKey || !serviceKey) fail('The server is missing Supabase keys.', 500);

  const authClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user) fail('Your session has ended. Sign in again.', 401);

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return { user: data.user, admin };
}

async function findDeveloper(admin: SupabaseClient, userId: string): Promise<DeveloperRow | null> {
  const { data, error } = await admin.from('developers').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw new ApiError(500, `Could not load your developer profile. ${error.message}`);
  return (data as DeveloperRow | null) ?? null;
}

async function requireDeveloper(admin: SupabaseClient, userId: string): Promise<DeveloperRow> {
  const developer = await findDeveloper(admin, userId);
  if (!developer) fail('Create your developer account before publishing.', 403);
  return developer;
}

async function getOwnedApplication(admin: SupabaseClient, developerId: string, applicationId: string): Promise<ApplicationRow> {
  const id = uuid(applicationId, 'Application');
  const { data, error } = await admin.from('applications').select('*').eq('id', id).maybeSingle();
  if (error) throw new ApiError(500, `Could not load that application. ${error.message}`);
  if (!data) fail('That application was not found.', 404);
  const app = data as ApplicationRow;
  if (app.developer_id !== developerId) fail('You do not have access to that application.', 403);
  return app;
}

async function resolveCategory(admin: SupabaseClient, slug: string): Promise<CategoryRow> {
  const clean = requiredText(slug, 'Category', 1, 48);
  const { data, error } = await admin.from('categories').select('id, slug, name, app_type').eq('slug', clean).maybeSingle();
  if (error) throw new ApiError(500, `Could not load categories. ${error.message}`);
  if (!data) fail('Choose a valid category.', 400);
  return data as CategoryRow;
}

async function storeIcon(
  admin: SupabaseClient,
  developerId: string,
  packageName: string,
  icon: IconData | null,
): Promise<string | null> {
  if (!icon) return null;
  try {
    await ensureAssetBucket(admin);
    const path = `${developerId}/${packageName.replace(/[^A-Za-z0-9._-]/g, '_')}-${Date.now()}.${icon.extension}`;
    const { error } = await admin.storage.from('app-assets').upload(path, icon.buffer, {
      contentType: icon.contentType,
      cacheControl: '31536000',
      upsert: false,
    });
    if (error) {
      console.warn('Icon upload skipped:', error.message);
      return null;
    }
    return admin.storage.from('app-assets').getPublicUrl(path).data.publicUrl;
  } catch (error) {
    console.warn('Icon upload skipped:', error instanceof Error ? error.message : String(error));
    return null;
  }
}

async function uniqueSlug(admin: SupabaseClient, base: string): Promise<string> {
  const root = slugify(base).slice(0, 42) || 'app';
  let candidate = root;
  for (let index = 2; index < 100; index += 1) {
    const { data, error } = await admin.from('applications').select('id').eq('slug', candidate).maybeSingle();
    if (error) throw new ApiError(500, `Could not check the app address. ${error.message}`);
    if (!data) return candidate;
    candidate = `${root}-${index}`;
  }
  return `${root}-${Date.now().toString(36)}`;
}

function supabaseConflict(error: { code?: string; message?: string } | null, message: string): never | void {
  if (!error) return;
  if (error.code === '23505') fail(message, 409);
  throw new ApiError(500, message + ' ' + (error.message ?? ''));
}

/* Actions ------------------------------------------------------------------ */

async function loadDashboard(admin: SupabaseClient, user: User): Promise<Record<string, unknown>> {
  const developer = await findDeveloper(admin, user.id);
  if (!developer) {
    const categories = unwrap(await admin.from('categories').select('id, slug, name, app_type, description, sort_order').order('sort_order'), 'Category lookup');
    return { developer: null, applications: [], jobs: [], reviews: [], categories, tags: [], stats: null };
  }

  const [appsRes, jobsRes, categoriesRes, tagsRes] = await Promise.all([
    admin.from('applications').select('*').eq('developer_id', developer.id).order('updated_at', { ascending: false }),
    admin.from('publishing_jobs').select('*').eq('developer_id', developer.id).order('created_at', { ascending: false }).limit(50),
    admin.from('categories').select('id, slug, name, app_type, description, sort_order').order('sort_order'),
    admin.from('tags').select('id, slug, name').order('name'),
  ]);
  const applications = unwrap<ApplicationRow[]>(appsRes, 'Application lookup') ?? [];
  const jobs = unwrap<Record<string, unknown>[]>(jobsRes, 'Publishing history lookup') ?? [];
  const categories = unwrap<CategoryRow[]>(categoriesRes, 'Category lookup') ?? [];
  const tags = unwrap<Record<string, unknown>[]>(tagsRes, 'Tag lookup') ?? [];

  const appIds = applications.map((app) => app.id);
  let versions: Record<string, unknown>[] = [];
  let reviews: Record<string, unknown>[] = [];
  let screenshots: Record<string, unknown>[] = [];
  if (appIds.length) {
    const [versionsRes, reviewsRes, screenshotsRes] = await Promise.all([
      admin.from('application_versions').select('*').in('application_id', appIds).order('version_code', { ascending: false }),
      admin.from('reviews').select('*').in('application_id', appIds).order('created_at', { ascending: false }).limit(100),
      admin.from('screenshots').select('*').in('application_id', appIds).order('sort_order', { ascending: true }),
    ]);
    versions = unwrap<Record<string, unknown>[]>(versionsRes, 'Version lookup') ?? [];
    reviews = unwrap<Record<string, unknown>[]>(reviewsRes, 'Review lookup') ?? [];
    screenshots = unwrap<Record<string, unknown>[]>(screenshotsRes, 'Screenshot lookup') ?? [];
  }

  const developerIds = Array.from(new Set(reviews.map((review) => String(review.user_id ?? '')))).filter(Boolean);
  const authorNames = new Map<string, string>();
  if (developerIds.length) {
    const { data: profiles } = await admin.from('profiles').select('id, display_name').in('id', developerIds);
    for (const profile of profiles ?? []) {
      authorNames.set(String(profile.id), String(profile.display_name ?? 'MeowPack member'));
    }
  }

  const appNameById = new Map(applications.map((app) => [app.id, app.name]));
  const categoryById = new Map(categories.map((category) => [Number(category.id), category]));
  const versionsByApp = new Map<string, Record<string, unknown>[]>();
  for (const version of versions) {
    const appId = String(version.application_id);
    const list = versionsByApp.get(appId) ?? [];
    list.push(version);
    versionsByApp.set(appId, list);
  }
  const screenshotsByApp = new Map<string, Record<string, unknown>[]>();
  for (const shot of screenshots) {
    const appId = String(shot.application_id);
    const list = screenshotsByApp.get(appId) ?? [];
    list.push(shot);
    screenshotsByApp.set(appId, list);
  }

  const applicationsOut = applications.map((app) => ({
    ...app,
    category: categoryById.get(Number(app.category_id)) ?? null,
    versions: versionsByApp.get(app.id) ?? [],
    screenshots: screenshotsByApp.get(app.id) ?? [],
  }));

  const reviewsOut = reviews.map((review) => ({
    ...review,
    application_name: appNameById.get(String(review.application_id)) ?? 'Removed app',
    author_name: authorNames.get(String(review.user_id)) ?? 'MeowPack member',
  }));

  const jobsOut = jobs.map((job) => ({
    ...job,
    application_name: job.application_id ? appNameById.get(String(job.application_id)) ?? null : null,
  }));

  const published = applications.filter((app) => app.status === 'published');
  const rated = published.filter((app) => Number(app.rating_count) > 0);
  const totalRatings = rated.reduce((sum, app) => sum + Number(app.rating_count), 0);
  const weightedRating = totalRatings
    ? rated.reduce((sum, app) => sum + Number(app.rating_avg) * Number(app.rating_count), 0) / totalRatings
    : 0;

  return {
    developer,
    applications: applicationsOut,
    jobs: jobsOut,
    reviews: reviewsOut,
    categories,
    tags,
    stats: {
      published: published.length,
      drafts: applications.filter((app) => app.status !== 'published').length,
      installs: published.reduce((sum, app) => sum + Number(app.download_count), 0),
      rating: Number(weightedRating.toFixed(2)),
      reviews: totalRatings,
      apps: applications.length,
    },
  };
}

async function publishApplication(ctx: Context, body: ApiBody): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  const releaseLink = text(body.release_url).slice(0, 500);

  const jobResult = await ctx.admin
    .from('publishing_jobs')
    .insert({
      developer_id: developer.id,
      user_id: ctx.user.id,
      release_url: releaseLink,
      status: 'processing',
      validation_details: { stage: 'metadata' },
    })
    .select('id')
    .single();
  if (jobResult.error || !jobResult.data) {
    throw new ApiError(500, `Could not start a publishing job. ${jobResult.error?.message ?? ''}`.trim());
  }
  const jobId = String(jobResult.data.id);
  let stage = 'metadata';
  let createdAppId: string | null = null;

  try {
    const releaseUrl = httpsUrl(releaseLink, 'GitHub release link', true);
    const name = requiredText(body.name, 'App name', 2, 80);
    const shortDescription = requiredText(body.short_description, 'Short description', 10, 160);
    const description = requiredText(body.description, 'Full description', 20, 8000);
    const appType = text(body.app_type);
    if (appType !== 'app' && appType !== 'game') fail('Choose whether this is an app or a game.');
    const category = await resolveCategory(ctx.admin, text(body.category_slug));
    if (category.app_type !== appType) {
      fail(`The ${category.name} category is for ${category.app_type === 'game' ? 'games' : 'apps'}. Pick a matching category or type.`);
    }
    const privacyPolicyUrl = httpsUrl(body.privacy_policy_url, 'Privacy policy link', true);
    const websiteUrl = httpsUrl(body.website_url, 'Website link', false);
    const featureGraphicUrl = httpsUrl(body.feature_graphic_url, 'Feature graphic link', false);
    const requestedIconUrl = httpsUrl(body.icon_url, 'Icon link', false);
    const featuredDescription = optionalText(body.featured_description, 'Featured line', 240);
    const screenshotUrls = arrayValue(body.screenshot_urls)
      .map((value, index) => httpsUrl(value, `Screenshot ${index + 1}`, true))
      .filter((value): value is string => Boolean(value));
    if (screenshotUrls.length > MAX_SCREENSHOTS) fail(`Add up to ${MAX_SCREENSHOTS} screenshots.`);
    const tagSlugs = arrayValue(body.tags)
      .map((value) => text(value).toLowerCase())
      .filter((value) => value.length > 0 && value.length <= 48)
      .slice(0, 10);

    stage = 'github';
    const verified = await inspectRelease(developer, releaseUrl ?? releaseLink);

    stage = 'duplicates';
    const { data: existingPackage } = await ctx.admin
      .from('applications')
      .select('id, name')
      .eq('package_name', verified.packageName)
      .maybeSingle();
    if (existingPackage) {
      fail(`${verified.packageName} is already listed as "${existingPackage.name}". Use Sync release on that listing to add a newer version.`, 409);
    }
    const { data: existingRepo } = await ctx.admin
      .from('applications')
      .select('id, name')
      .eq('github_repo_full_name', verified.repoFullName)
      .maybeSingle();
    if (existingRepo) {
      fail(`This repository is already listed as "${existingRepo.name}". Open that app and use Sync latest release.`, 409);
    }

    stage = 'icon';
    const iconUrl = requestedIconUrl ?? (await storeIcon(ctx.admin, developer.id, verified.packageName, verified.icon));

    stage = 'publish';
    const slug = await uniqueSlug(ctx.admin, name);
    const nowIso = new Date().toISOString();
    const appInsert = await ctx.admin
      .from('applications')
      .insert({
        developer_id: developer.id,
        category_id: category.id,
        name,
        slug,
        package_name: verified.packageName,
        short_description: shortDescription,
        description,
        featured_description: featuredDescription,
        app_type: appType,
        icon_url: iconUrl,
        feature_graphic_url: featureGraphicUrl,
        privacy_policy_url: privacyPolicyUrl,
        website_url: websiteUrl,
        status: 'pending_review',
        version_name: verified.versionName,
        version_code: verified.versionCode,
        min_sdk: verified.minSdk,
        target_sdk: verified.targetSdk,
        supported_architectures: verified.architectures,
        permissions: verified.permissions,
        download_size: verified.size,
        sha256: verified.sha256,
        release_notes: verified.releaseNotes,
        release_date: verified.releaseDate,
        last_updated_at: verified.releaseDate,
        github_repo_full_name: verified.repoFullName,
        github_release_url: verified.releaseUrl,
        github_release_id: verified.releaseId,
        github_tag: verified.tag,
        is_free: true,
        published_at: null,
      })
      .select('id')
      .single();
    if (appInsert.error) {
      supabaseConflict(appInsert.error, 'Could not create the app listing.');
    }
    if (!appInsert.data) throw new ApiError(500, 'Could not create the app listing.');
    createdAppId = String(appInsert.data.id);

    const versionInsert = await ctx.admin.from('application_versions').insert({
      application_id: createdAppId,
      version_name: verified.versionName,
      version_code: verified.versionCode,
      release_notes: verified.releaseNotes,
      release_date: verified.releaseDate,
      min_sdk: verified.minSdk,
      target_sdk: verified.targetSdk,
      architectures: verified.architectures,
      permissions: verified.permissions,
      download_size: verified.size,
      sha256: verified.sha256,
      github_release_url: verified.releaseUrl,
      github_tag: verified.tag,
      apk_asset_name: verified.assetName,
      apk_download_url: verified.assetUrl,
      is_current: true,
    });
    if (versionInsert.error) throw new ApiError(500, `Could not save the release metadata. ${versionInsert.error.message}`);

    if (screenshotUrls.length) {
      const screenshotsInsert = await ctx.admin.from('screenshots').insert(
        screenshotUrls.map((url, index) => ({
          application_id: createdAppId,
          url,
          sort_order: index,
          alt_text: `${name} screenshot ${index + 1}`,
        })),
      );
      if (screenshotsInsert.error) throw new ApiError(500, `Could not save screenshots. ${screenshotsInsert.error.message}`);
    }

    if (tagSlugs.length) {
      const { data: matchedTags } = await ctx.admin.from('tags').select('id, slug').in('slug', tagSlugs);
      if (matchedTags?.length) {
        const tagInsert = await ctx.admin.from('application_tags').insert(
          matchedTags.map((tag) => ({ application_id: createdAppId, tag_id: tag.id })),
        );
        if (tagInsert.error) throw new ApiError(500, `Could not save tags. ${tagInsert.error.message}`);
      }
    }

    const repoUpsert = await ctx.admin.from('github_repositories').upsert(
      {
        developer_id: developer.id,
        application_id: createdAppId,
        github_repo_id: verified.repoId,
        full_name: verified.repoFullName,
        html_url: verified.repoHtmlUrl,
        owner_login: verified.ownerLogin,
        last_synced_at: nowIso,
      },
      { onConflict: 'developer_id,full_name' },
    );
    if (repoUpsert.error) throw new ApiError(500, `Could not link the GitHub repository. ${repoUpsert.error.message}`);

    await ctx.admin
      .from('publishing_jobs')
      .update({ application_id: createdAppId, release_url: verified.releaseUrl })
      .eq('id', jobId);

    const submission = await queueVerification({
      admin: ctx.admin,
      developerId: developer.id,
      userId: ctx.user.id,
      developerEmail: ctx.user.email ?? null,
      applicationId: createdAppId,
      kind: 'new_listing',
      releaseUrl: verified.releaseUrl,
      repoFullName: verified.repoFullName,
      tag: verified.tag,
      releaseId: verified.releaseId,
      assetName: verified.assetName,
      assetUrl: verified.assetUrl,
      assetId: verified.assetId,
      assetUpdatedAt: verified.assetUpdatedAt,
      assetDigest: verified.assetDigest,
      packageName: verified.packageName,
      versionName: verified.versionName,
      versionCode: verified.versionCode,
      apkSha256: verified.sha256,
      apkSize: verified.size,
      metadata: {
        name,
        short_description: shortDescription,
        description,
        category_slug: category.slug,
        app_type: appType,
        icon_url: iconUrl,
        feature_graphic_url: featureGraphicUrl,
        privacy_policy_url: privacyPolicyUrl,
        website_url: websiteUrl,
        tags: tagSlugs,
        featured_description: featuredDescription,
        screenshot_urls: screenshotUrls,
      },
      pendingRelease: {},
      artifactBuffer: verified.apkBuffer,
      artifactKind: 'github_apk',
      publishingJobId: jobId,
    });

    try {
      await notifySubmissionReceived(ctx.admin, {
        submissionId: submission.submissionId,
        submissionRef: submission.submissionRef,
        applicationId: createdAppId,
        developerId: developer.id,
        recipient: ctx.user.email ?? null,
        appName: name,
        versionName: verified.versionName,
      });
    } catch (error) {
      console.warn('Submission received email skipped:', error instanceof Error ? error.message : String(error));
    }

    return {
      jobId,
      status: 'processing',
      applicationId: createdAppId,
      message: `${name} ${verified.versionName} was submitted for automated security verification. It will appear on MeowPack once the review passes.`,
      errors: [],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Publishing failed.';
    if (createdAppId) {
      await ctx.admin.from('applications').delete().eq('id', createdAppId);
    }
    await ctx.admin
      .from('publishing_jobs')
      .update({
        status: 'failed',
        error_message: message.slice(0, 1000),
        validation_details: { stage },
        completed_at: new Date().toISOString(),
      })
      .eq('id', jobId);
    if (error instanceof ApiError) throw error;
    console.error('Publishing failed:', message);
    throw new ApiError(500, `Could not publish this release. ${message}`);
  }
}

async function syncRelease(ctx: Context, body: ApiBody): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  const app = await getOwnedApplication(ctx.admin, developer.id, text(body.application_id));
  if (!app.github_repo_full_name) fail('This listing is not linked to a GitHub repository.');
  if (app.status === 'suspended') fail('This listing is suspended. Contact the MeowPack team before submitting another release.', 403);

  const latestLink = `https://github.com/${app.github_repo_full_name}/releases/latest`;
  const jobResult = await ctx.admin
    .from('publishing_jobs')
    .insert({
      developer_id: developer.id,
      application_id: app.id,
      user_id: ctx.user.id,
      release_url: latestLink,
      status: 'processing',
      validation_details: { stage: 'github', mode: 'sync' },
    })
    .select('id')
    .single();
  if (jobResult.error || !jobResult.data) {
    throw new ApiError(500, `Could not start a sync job. ${jobResult.error?.message ?? ''}`.trim());
  }
  const jobId = String(jobResult.data.id);
  let stage = 'github';

  try {
    const verified = await inspectRelease(developer, latestLink);
    if (verified.packageName !== app.package_name) {
      fail(
        `The latest APK is ${verified.packageName}, but this listing is ${app.package_name}. Publish the matching app under a new listing.`,
      );
    }

    if (verified.versionCode <= app.version_code) {
      if (app.status !== 'published') {
        fail(
          `The latest release is version ${verified.versionName} (code ${verified.versionCode}), which was already reviewed for this listing. Publish a new GitHub release with an incremented versionCode, then sync again.`,
          409,
        );
      }
      const nowIso = new Date().toISOString();
      await ctx.admin
        .from('github_repositories')
        .update({ last_synced_at: nowIso })
        .eq('developer_id', developer.id)
        .eq('full_name', verified.repoFullName);
      await ctx.admin
        .from('publishing_jobs')
        .update({
          release_url: verified.releaseUrl,
          status: 'published',
          error_message: null,
          validation_details: { stage: 'up_to_date', tag: verified.tag, version_code: verified.versionCode, mode: 'sync' },
          completed_at: nowIso,
        })
        .eq('id', jobId);
      return {
        jobId,
        status: 'published',
        applicationId: app.id,
        message: `Already on the newest release (${app.version_name}).`,
        errors: [],
        upToDate: true,
      };
    }

    stage = 'release';
    const { data: existingVersion } = await ctx.admin
      .from('application_versions')
      .select('id')
      .eq('application_id', app.id)
      .eq('version_code', verified.versionCode)
      .maybeSingle();
    if (existingVersion) {
      fail(`Version code ${verified.versionCode} is already in this app's release history. Bump the version code and publish a new GitHub release.`, 409);
    }

    let iconUrl = app.icon_url;
    if (!iconUrl) {
      iconUrl = await storeIcon(ctx.admin, developer.id, verified.packageName, verified.icon);
    }

    await ctx.admin
      .from('publishing_jobs')
      .update({
        release_url: verified.releaseUrl,
        validation_details: { stage: 'verification_queued', mode: 'sync' },
      })
      .eq('id', jobId);

    const submission = await queueVerification({
      admin: ctx.admin,
      developerId: developer.id,
      userId: ctx.user.id,
      developerEmail: ctx.user.email ?? null,
      applicationId: app.id,
      kind: 'new_release',
      releaseUrl: verified.releaseUrl,
      repoFullName: verified.repoFullName,
      tag: verified.tag,
      releaseId: verified.releaseId,
      assetName: verified.assetName,
      assetUrl: verified.assetUrl,
      assetId: verified.assetId,
      assetUpdatedAt: verified.assetUpdatedAt,
      assetDigest: verified.assetDigest,
      packageName: verified.packageName,
      versionName: verified.versionName,
      versionCode: verified.versionCode,
      apkSha256: verified.sha256,
      apkSize: verified.size,
      metadata: { mode: 'sync', application_id: app.id },
      pendingRelease: {
        version_name: verified.versionName,
        version_code: verified.versionCode,
        min_sdk: verified.minSdk,
        target_sdk: verified.targetSdk,
        architectures: verified.architectures,
        permissions: verified.permissions,
        download_size: verified.size,
        sha256: verified.sha256,
        release_notes: verified.releaseNotes,
        release_date: verified.releaseDate,
        github_release_url: verified.releaseUrl,
        github_release_id: verified.releaseId,
        github_tag: verified.tag,
        apk_asset_name: verified.assetName,
        apk_asset_url: verified.assetUrl,
        icon_url: iconUrl,
      },
      artifactBuffer: verified.apkBuffer,
      artifactKind: 'github_apk',
      publishingJobId: jobId,
    });

    if (app.status !== 'published') {
      await ctx.admin.from('applications').update({ status: 'pending_review', published_at: null }).eq('id', app.id);
    }

    try {
      await notifySubmissionReceived(ctx.admin, {
        submissionId: submission.submissionId,
        submissionRef: submission.submissionRef,
        applicationId: app.id,
        developerId: developer.id,
        recipient: ctx.user.email ?? null,
        appName: app.name,
        versionName: verified.versionName,
      });
    } catch (error) {
      console.warn('Submission received email skipped:', error instanceof Error ? error.message : String(error));
    }

    return {
      jobId,
      status: 'processing',
      applicationId: app.id,
      message: `${app.name} ${verified.versionName} was submitted for automated security verification. The current version stays live until the new release passes.`,
      errors: [],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Sync failed.';
    await ctx.admin
      .from('publishing_jobs')
      .update({
        status: 'failed',
        error_message: message.slice(0, 1000),
        validation_details: { stage, mode: 'sync' },
        completed_at: new Date().toISOString(),
      })
      .eq('id', jobId);
    if (error instanceof ApiError) throw error;
    console.error('Sync failed:', message);
    throw new ApiError(500, `Could not sync the latest release. ${message}`);
  }
}

async function downloadBuildIcon(
  admin: SupabaseClient,
  build: BuildJobRow,
): Promise<IconData | null> {
  if (!build.icon_path) return null;
  try {
    const { data, error } = await admin.storage.from('apk-build-uploads').download(build.icon_path);
    if (error || !data) return null;
    const buffer = Buffer.from(await data.arrayBuffer());
    if (!buffer.length || buffer.length > 2 * 1024 * 1024) return null;
    const sniffed = sniffImage(buffer);
    return sniffed ? { buffer, ...sniffed } : null;
  } catch {
    return null;
  }
}

async function publishBuild(ctx: Context, body: ApiBody): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  const buildId = uuid(body.build_id, 'Build');
  const buildResult = await ctx.admin.from('apk_build_jobs').select('*').eq('id', buildId).maybeSingle();
  if (buildResult.error) throw new ApiError(500, `Could not load that build. ${buildResult.error.message}`);
  if (!buildResult.data) fail('That build was not found.', 404);
  const build = buildResult.data as BuildJobRow;
  if (build.developer_id !== developer.id || build.user_id !== ctx.user.id) {
    fail('You do not have access to that build.', 403);
  }
  if (build.status !== 'succeeded' || !build.artifact_path || !build.artifact_sha256) {
    fail('Only a finished build with a verified APK can be published.', 409);
  }

  const jobResult = await ctx.admin
    .from('publishing_jobs')
    .insert({
      developer_id: developer.id,
      user_id: ctx.user.id,
      release_url: `web-to-apk:${build.id}`,
      status: 'processing',
      validation_details: { stage: 'metadata', source: 'web-to-apk', build_id: build.id },
    })
    .select('id')
    .single();
  if (jobResult.error || !jobResult.data) {
    throw new ApiError(500, `Could not start a publishing job. ${jobResult.error?.message ?? ''}`.trim());
  }
  const jobId = String(jobResult.data.id);
  let stage = 'metadata';
  let createdAppId: string | null = null;
  let reusedAppId: string | null = null;
  let reusedPreviousStatus: string | null = null;

  try {
    const name = requiredText(body.name, 'App name', 2, 80);
    const shortDescription = requiredText(body.short_description, 'Short description', 10, 160);
    const description = requiredText(body.description, 'Full description', 20, 8000);
    const appType = text(body.app_type);
    if (appType !== 'app' && appType !== 'game') fail('Choose whether this is an app or a game.');
    const category = await resolveCategory(ctx.admin, text(body.category_slug));
    if (category.app_type !== appType) {
      fail(`The ${category.name} category is for ${category.app_type === 'game' ? 'games' : 'apps'}. Pick a matching category or type.`);
    }
    const privacyPolicyUrl = httpsUrl(body.privacy_policy_url, 'Privacy policy link', true);
    const websiteUrl = httpsUrl(body.website_url, 'Website link', false);
    const featureGraphicUrl = httpsUrl(body.feature_graphic_url, 'Feature graphic link', false);
    const requestedIconUrl = httpsUrl(body.icon_url, 'Icon link', false);
    const featuredDescription = optionalText(body.featured_description, 'Featured line', 240);
    const releaseNotes = optionalText(body.release_notes, 'Release notes', 4000);
    const screenshotUrls = arrayValue(body.screenshot_urls)
      .map((value, index) => httpsUrl(value, `Screenshot ${index + 1}`, true))
      .filter((value): value is string => Boolean(value));
    if (screenshotUrls.length > MAX_SCREENSHOTS) fail(`Add up to ${MAX_SCREENSHOTS} screenshots.`);
    const tagSlugs = arrayValue(body.tags)
      .map((value) => text(value).toLowerCase())
      .filter((value) => value.length > 0 && value.length <= 48)
      .slice(0, 10);

    stage = 'artifact';
    const artifactDownload = await ctx.admin.storage.from('apk-build-artifacts').download(build.artifact_path);
    if (artifactDownload.error || !artifactDownload.data) {
      fail(`Could not read the built APK. ${artifactDownload.error?.message ?? ''}`.trim(), 500);
    }
    const buffer = Buffer.from(await artifactDownload.data.arrayBuffer());
    if (!buffer.length) fail('The stored APK artifact is empty.');
    if (buffer.length > MAX_APK_BYTES) {
      fail(`The APK is larger than ${MAX_APK_BYTES / 1048576} MB.`);
    }
    const sha256 = createHash('sha256').update(buffer).digest('hex');
    if (sha256.toLowerCase() !== build.artifact_sha256.toLowerCase()) {
      fail('The stored APK failed its integrity check. Rebuild the project before publishing.', 500);
    }

    const tempFile = join(tmpdir(), `meowpack-build-${randomUUID()}.apk`);
    let parsed: Awaited<ReturnType<AppInfoParser['parse']>>;
    try {
      await writeFile(tempFile, buffer);
      parsed = await new AppInfoParser(tempFile).parse();
    } catch {
      fail('The stored APK could not be read. Rebuild the project and try again.');
    } finally {
      await unlink(tempFile).catch(() => undefined);
    }

    const packageName = text(parsed.package);
    if (!PACKAGE_NAME.test(packageName) || packageName !== text(build.apk_package)) {
      fail('The stored APK package does not match the build record. Rebuild the project.', 500);
    }
    const versionName = text(parsed.versionName);
    if (!versionName || versionName.length > 64 || versionName !== text(build.apk_version_name)) {
      fail('The stored APK version does not match the build record. Rebuild the project.', 500);
    }
    const versionCode = Number(parsed.versionCode);
    if (!Number.isInteger(versionCode) || versionCode <= 0 || versionCode !== Number(build.apk_version_code)) {
      fail('The stored APK version code does not match the build record. Rebuild the project.', 500);
    }
    const minSdk = Number(parsed.usesSdk?.minSdkVersion ?? build.apk_min_sdk ?? 0);
    if (!Number.isInteger(minSdk) || minSdk < 21 || minSdk > 100) {
      fail('The APK minimum Android version (minSdk) must be between 21 and 100.');
    }
    const targetSdkRaw = Number(parsed.usesSdk?.targetSdkVersion ?? build.apk_target_sdk ?? 0);
    const targetSdk = Number.isInteger(targetSdkRaw) && targetSdkRaw >= minSdk && targetSdkRaw <= 100 ? targetSdkRaw : null;
    const permissions = Array.from(
      new Set(
        (parsed.usesPermissions ?? [])
          .map((item) => text(item?.name))
          .filter((item) => item.length > 0 && item.length <= 120),
      ),
    ).slice(0, 120);

    stage = 'duplicates';
    const { data: existingPackage } = await ctx.admin
      .from('applications')
      .select('id, name, developer_id, status')
      .eq('package_name', packageName)
      .maybeSingle();
    if (existingPackage) {
      const canReuse =
        existingPackage.developer_id === developer.id &&
        ['rejected', 'draft'].includes(String(existingPackage.status));
      if (!canReuse) {
        fail(`${packageName} is already listed as "${existingPackage.name}". Use Sync release on that listing for a newer version, or choose a new package name.`, 409);
      }
      reusedAppId = String(existingPackage.id);
      reusedPreviousStatus = String(existingPackage.status);
    }

    stage = 'release';
    const zipInfo = await extractFromZip(buffer);
    const iconData = (await downloadBuildIcon(ctx.admin, build)) ?? iconFromDataUrl(parsed.icon) ?? zipInfo.icon;
    const iconUrl = requestedIconUrl ?? (await storeIcon(ctx.admin, developer.id, packageName, iconData));

    const assetName = `${packageName}-${versionName}.apk`;
    const normalizedReleaseNotes =
      releaseNotes ?? `Built from ${build.project_name} with the MeowPack Web-to-APK Studio.`;

    stage = 'publish';
    const slug = await uniqueSlug(ctx.admin, name);
    const nowIso = new Date().toISOString();
    const listingFields = {
      category_id: category.id,
      name,
      short_description: shortDescription,
      description,
      featured_description: featuredDescription,
      app_type: appType,
      icon_url: iconUrl,
      feature_graphic_url: featureGraphicUrl,
      privacy_policy_url: privacyPolicyUrl,
      website_url: websiteUrl,
      status: 'pending_review',
      version_name: versionName,
      version_code: versionCode,
      min_sdk: minSdk,
      target_sdk: targetSdk,
      supported_architectures: zipInfo.architectures,
      permissions,
      download_size: buffer.length,
      sha256,
      release_notes: normalizedReleaseNotes,
      release_date: nowIso,
      last_updated_at: nowIso,
      is_free: true,
      published_at: null,
    };
    let targetAppId: string;
    if (reusedAppId) {
      const appUpdate = await ctx.admin
        .from('applications')
        .update(listingFields)
        .eq('id', reusedAppId)
        .eq('developer_id', developer.id);
      if (appUpdate.error) throw new ApiError(500, `Could not update the app listing. ${appUpdate.error.message}`);
      const oldShots = await ctx.admin.from('screenshots').delete().eq('application_id', reusedAppId);
      if (oldShots.error) throw new ApiError(500, `Could not replace screenshots. ${oldShots.error.message}`);
      const oldTags = await ctx.admin.from('application_tags').delete().eq('application_id', reusedAppId);
      if (oldTags.error) throw new ApiError(500, `Could not replace tags. ${oldTags.error.message}`);
      targetAppId = reusedAppId;
    } else {
      const appInsert = await ctx.admin
        .from('applications')
        .insert({
          developer_id: developer.id,
          slug,
          package_name: packageName,
          ...listingFields,
        })
        .select('id')
        .single();
      if (appInsert.error) {
        supabaseConflict(appInsert.error, 'Could not create the app listing.');
      }
      if (!appInsert.data) throw new ApiError(500, 'Could not create the app listing.');
      createdAppId = String(appInsert.data.id);
      targetAppId = createdAppId;
    }

    const versionInsert = await ctx.admin.from('application_versions').insert({
      application_id: targetAppId,
      version_name: versionName,
      version_code: versionCode,
      release_notes: normalizedReleaseNotes,
      release_date: nowIso,
      min_sdk: minSdk,
      target_sdk: targetSdk,
      architectures: zipInfo.architectures,
      permissions,
      download_size: buffer.length,
      sha256,
      apk_asset_name: assetName,
      apk_download_url: null,
      is_current: true,
    });
    if (versionInsert.error) {
      if (versionInsert.error.code === '23505') {
        fail(`Version code ${versionCode} already exists for this app. Bump the version code and rebuild.`, 409);
      }
      throw new ApiError(500, `Could not save the built release. ${versionInsert.error.message}`);
    }

    if (screenshotUrls.length) {
      const screenshotsInsert = await ctx.admin.from('screenshots').insert(
        screenshotUrls.map((url, index) => ({
          application_id: targetAppId,
          url,
          sort_order: index,
          alt_text: `${name} screenshot ${index + 1}`,
        })),
      );
      if (screenshotsInsert.error) throw new ApiError(500, `Could not save screenshots. ${screenshotsInsert.error.message}`);
    }

    if (tagSlugs.length) {
      const { data: matchedTags } = await ctx.admin.from('tags').select('id, slug').in('slug', tagSlugs);
      if (matchedTags?.length) {
        const tagInsert = await ctx.admin.from('application_tags').insert(
          matchedTags.map((tag) => ({ application_id: targetAppId, tag_id: tag.id })),
        );
        if (tagInsert.error) throw new ApiError(500, `Could not save tags. ${tagInsert.error.message}`);
      }
    }

    await ctx.admin
      .from('publishing_jobs')
      .update({
        application_id: targetAppId,
        validation_details: { stage: 'verification_queued', source: 'web-to-apk', build_id: build.id },
      })
      .eq('id', jobId);

    const submission = await queueVerification({
      admin: ctx.admin,
      developerId: developer.id,
      userId: ctx.user.id,
      developerEmail: ctx.user.email ?? null,
      applicationId: targetAppId,
      kind: 'build',
      releaseUrl: `web-to-apk:${build.id}`,
      packageName,
      versionName,
      versionCode,
      apkSha256: sha256,
      apkSize: buffer.length,
      metadata: {
        name,
        short_description: shortDescription,
        description,
        category_slug: category.slug,
        app_type: appType,
        icon_url: iconUrl,
        feature_graphic_url: featureGraphicUrl,
        privacy_policy_url: privacyPolicyUrl,
        website_url: websiteUrl,
        tags: tagSlugs,
        featured_description: featuredDescription,
        screenshot_urls: screenshotUrls,
        source_build_id: build.id,
      },
      pendingRelease: {
        build_id: build.id,
        version_name: versionName,
        version_code: versionCode,
        min_sdk: minSdk,
        target_sdk: targetSdk,
        architectures: zipInfo.architectures,
        permissions,
        release_notes: normalizedReleaseNotes,
        asset_name: assetName,
      },
      artifactBuffer: buffer,
      artifactKind: 'web_build_apk',
      // Verify in place: the build worker's private object is reused instead of
      // uploading a second copy into Supabase Storage.
      artifactBucket: BUILD_ARTIFACT_BUCKET,
      artifactPath: build.artifact_path,
      publishingJobId: jobId,
    });

    try {
      await notifySubmissionReceived(ctx.admin, {
        submissionId: submission.submissionId,
        submissionRef: submission.submissionRef,
        applicationId: targetAppId,
        developerId: developer.id,
        recipient: ctx.user.email ?? null,
        appName: name,
        versionName,
      });
    } catch (error) {
      console.warn('Submission received email skipped:', error instanceof Error ? error.message : String(error));
    }

    return {
      jobId,
      status: 'processing',
      applicationId: targetAppId,
      message: `${name} ${versionName} was submitted for automated security verification. It will appear on MeowPack once the review passes.`,
      errors: [],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Publishing failed.';
    if (createdAppId) {
      await ctx.admin.from('applications').delete().eq('id', createdAppId);
    } else if (reusedAppId && reusedPreviousStatus) {
      await ctx.admin.from('applications').update({ status: reusedPreviousStatus }).eq('id', reusedAppId);
    }
    await ctx.admin
      .from('publishing_jobs')
      .update({
        status: 'failed',
        error_message: message.slice(0, 1000),
        validation_details: { stage, source: 'web-to-apk', build_id: build.id },
        completed_at: new Date().toISOString(),
      })
      .eq('id', jobId);
    if (error instanceof ApiError) throw error;
    console.error('Build publishing failed:', message);
    throw new ApiError(500, `Could not publish this build. ${message}`);
  }
}

async function updateListing(ctx: Context, body: ApiBody): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  const app = await getOwnedApplication(ctx.admin, developer.id, text(body.application_id));
  const updates: Record<string, unknown> = {};

  const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key);

  let appType = app.app_type;
  if (has('app_type')) {
    const nextType = text(body.app_type);
    if (nextType !== 'app' && nextType !== 'game') fail('Choose whether this is an app or a game.');
    appType = nextType;
    updates.app_type = nextType;
  }
  if (has('category_slug')) {
    const category = await resolveCategory(ctx.admin, text(body.category_slug));
    if (category.app_type !== appType) {
      fail(`The ${category.name} category is for ${category.app_type === 'game' ? 'games' : 'apps'}. Pick a matching category or type.`);
    }
    updates.category_id = category.id;
  } else if (has('app_type')) {
    const { data: existingCategory, error } = await ctx.admin
      .from('categories')
      .select('id, slug, name, app_type')
      .eq('id', app.category_id)
      .maybeSingle();
    if (!error && existingCategory && existingCategory.app_type !== appType) {
      fail(`The ${existingCategory.name} category is for ${existingCategory.app_type === 'game' ? 'games' : 'apps'}. Choose a matching category when you change the type.`);
    }
  }
  if (has('name')) updates.name = requiredText(body.name, 'App name', 2, 80);
  if (has('short_description')) updates.short_description = requiredText(body.short_description, 'Short description', 1, 160);
  if (has('description')) updates.description = requiredText(body.description, 'Full description', 0, 8000);
  if (has('featured_description')) updates.featured_description = optionalText(body.featured_description, 'Featured line', 240);
  if (has('icon_url')) updates.icon_url = httpsUrl(body.icon_url, 'Icon link', false);
  if (has('feature_graphic_url')) updates.feature_graphic_url = httpsUrl(body.feature_graphic_url, 'Feature graphic link', false);
  if (has('privacy_policy_url')) updates.privacy_policy_url = httpsUrl(body.privacy_policy_url, 'Privacy policy link', false);
  if (has('website_url')) updates.website_url = httpsUrl(body.website_url, 'Website link', false);
  if (has('is_free')) updates.is_free = Boolean(body.is_free);

  let screenshots: string[] | null = null;
  if (has('screenshots')) {
    screenshots = arrayValue(body.screenshots)
      .map((value, index) => httpsUrl(value, `Screenshot ${index + 1}`, true))
      .filter((value): value is string => Boolean(value));
    if (screenshots.length > MAX_SCREENSHOTS) fail(`Add up to ${MAX_SCREENSHOTS} screenshots.`);
  }

  if (Object.keys(updates).length) {
    const result = await ctx.admin.from('applications').update(updates).eq('id', app.id);
    if (result.error) {
      supabaseConflict(result.error, 'Could not save the listing.');
      throw new ApiError(500, `Could not save the listing. ${result.error.message}`);
    }
  }

  if (screenshots !== null) {
    const deleteResult = await ctx.admin.from('screenshots').delete().eq('application_id', app.id);
    if (deleteResult.error) throw new ApiError(500, `Could not update screenshots. ${deleteResult.error.message}`);
    if (screenshots.length) {
      const insertResult = await ctx.admin.from('screenshots').insert(
        screenshots.map((url, index) => ({
          application_id: app.id,
          url,
          sort_order: index,
          alt_text: `${text(updates.name) || app.name} screenshot ${index + 1}`,
        })),
      );
      if (insertResult.error) throw new ApiError(500, `Could not update screenshots. ${insertResult.error.message}`);
    }
  }

  const { data: updated } = await ctx.admin.from('applications').select('*').eq('id', app.id).maybeSingle();
  return { application: updated, message: 'Listing saved.' };
}

async function setListingStatus(ctx: Context, body: ApiBody): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  const app = await getOwnedApplication(ctx.admin, developer.id, text(body.application_id));
  const status = text(body.status);
  if (status !== 'published' && status !== 'draft') fail('Choose published or draft.');

  if (status === 'published') {
    if (!['draft', 'published'].includes(app.status)) {
      fail('Only a draft can be published. Contact the MeowPack team about a suspended or rejected listing.');
    }
    let hasVerifiedRelease = Boolean(app.github_release_url);
    if (!hasVerifiedRelease) {
      const { data: currentVersion } = await ctx.admin
        .from('application_versions')
        .select('apk_download_url')
        .eq('application_id', app.id)
        .eq('is_current', true)
        .maybeSingle();
      hasVerifiedRelease = Boolean(currentVersion?.apk_download_url);
    }
    if (!hasVerifiedRelease || app.sha256.length !== 64 || !app.version_name) {
      fail('This listing has no verified release yet. Sync a GitHub release before publishing.');
    }
    const { data: approval } = await ctx.admin
      .from('verification_submissions')
      .select('id, status')
      .eq('application_id', app.id)
      .eq('status', 'approved')
      .eq('apk_sha256', app.sha256)
      .order('completed_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!approval) {
      fail('This listing has not passed automated security verification yet. Submit the release for verification before publishing.', 409);
    }
    const result = await ctx.admin
      .from('applications')
      .update({ status: 'published', published_at: app.published_at ?? new Date().toISOString() })
      .eq('id', app.id);
    if (result.error) throw new ApiError(500, `Could not publish the listing. ${result.error.message}`);
    return { message: `${app.name} is published on the shelf.` };
  }

  if (app.status !== 'published') fail('This listing is already a draft.');
  const result = await ctx.admin.from('applications').update({ status: 'draft' }).eq('id', app.id);
  if (result.error) throw new ApiError(500, `Could not unpublish the listing. ${result.error.message}`);
  return { message: `${app.name} moved to drafts and is hidden from the shelf.` };
}

async function deleteApplication(ctx: Context, body: ApiBody): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  const app = await getOwnedApplication(ctx.admin, developer.id, text(body.application_id));
  const result = await ctx.admin.from('applications').delete().eq('id', app.id);
  if (result.error) throw new ApiError(500, `Could not delete the listing. ${result.error.message}`);
  return { message: `${app.name} and its releases were deleted.` };
}

async function replyToReview(ctx: Context, body: ApiBody): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  const reviewId = uuid(body.review_id, 'Review');
  const reply = requiredText(body.reply, 'Reply', 2, 1000);
  const { data: review, error } = await ctx.admin.from('reviews').select('id, application_id').eq('id', reviewId).maybeSingle();
  if (error) throw new ApiError(500, `Could not load that review. ${error.message}`);
  if (!review) fail('That review was not found.', 404);
  await getOwnedApplication(ctx.admin, developer.id, String(review.application_id));
  const result = await ctx.admin
    .from('reviews')
    .update({ developer_reply: reply, developer_reply_at: new Date().toISOString() })
    .eq('id', reviewId);
  if (result.error) throw new ApiError(500, `Could not save the reply. ${result.error.message}`);
  return { message: 'Reply saved.' };
}

async function updateProfile(ctx: Context, body: ApiBody): Promise<Record<string, unknown>> {
  const developer = await requireDeveloper(ctx.admin, ctx.user.id);
  const name = requiredText(body.name, 'Developer name', 2, 60);
  const slug = requiredText(body.slug, 'Storefront address', 2, 48);
  if (!SLUG.test(slug)) fail('Storefront address must use lowercase letters, numbers and single hyphens.');
  const description = requiredText(body.description, 'About your work', 20, 1200);
  const githubUsername = requiredText(body.github_username, 'GitHub username', 1, 39).replace(/^@/, '');
  if (!GITHUB_USERNAME.test(githubUsername)) fail('Enter a valid GitHub username.');
  const website = httpsUrl(body.website, 'Website link', false);
  const avatarUrl = httpsUrl(body.avatar_url, 'Avatar link', false);

  const result = await ctx.admin
    .from('developers')
    .update({
      name,
      slug,
      description,
      github_username: githubUsername,
      github_profile_url: `https://github.com/${githubUsername}`,
      website,
      avatar_url: avatarUrl,
    })
    .eq('id', developer.id)
    .select('*')
    .single();
  if (result.error) {
    if (result.error.code === '23505') fail('That storefront address or GitHub username is already used by another developer.', 409);
    throw new ApiError(500, `Could not save your profile. ${result.error.message}`);
  }
  return { developer: result.data, message: 'Developer profile saved.' };
}

/* Dispatcher --------------------------------------------------------------- */

export async function handleDeveloperRequest(input: {
  authorization?: string;
  body: unknown;
}): Promise<ApiResult> {
  try {
    if (!input.body || typeof input.body !== 'object' || Array.isArray(input.body)) {
      fail('Send a JSON request body.');
    }
    const body = input.body as ApiBody;
    const action = text(body.action);
    const ctx = await authenticate(input.authorization);

    switch (action) {
      case 'dashboard':
        return { status: 200, body: await loadDashboard(ctx.admin, ctx.user) };
      case 'publish':
        return { status: 200, body: await publishApplication(ctx, body) };
      case 'publish-build':
        return { status: 200, body: await publishBuild(ctx, body) };
      case 'sync-release':
        return { status: 200, body: await syncRelease(ctx, body) };
      case 'update-listing':
        return { status: 200, body: await updateListing(ctx, body) };
      case 'set-listing-status':
        return { status: 200, body: await setListingStatus(ctx, body) };
      case 'delete-application':
        return { status: 200, body: await deleteApplication(ctx, body) };
      case 'reply-review':
        return { status: 200, body: await replyToReview(ctx, body) };
      case 'update-profile':
        return { status: 200, body: await updateProfile(ctx, body) };
      default:
        fail('Unknown developer studio action.', 404);
    }
  } catch (error) {
    if (error instanceof ApiError) {
      return { status: error.status, body: { error: error.message, errors: error.errors ?? [error.message] } };
    }
    const message = error instanceof Error ? error.message : 'Unexpected server error.';
    console.error('Developer studio error:', message);
    return { status: 500, body: { error: 'The studio service hit an unexpected error. Try again in a moment.' } };
  }
}

/* Vercel function entry --------------------------------------------------- */

type NodeRequest = IncomingMessage & { body?: unknown };

export const config = { maxDuration: 60 };

async function readBody(req: NodeRequest): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
    return req.body;
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 1024 * 1024) throw new Error('Request body too large.');
    chunks.push(buffer);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function send(res: ServerResponse, status: number, body: Record<string, unknown>) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default async function handler(req: NodeRequest, res: ServerResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    send(res, 405, { error: 'Use POST for developer studio requests.' });
    return;
  }

  let body: unknown;
  try {
    body = await readBody(req);
  } catch {
    send(res, 400, { error: 'Send a valid JSON request.' });
    return;
  }

  const result = await handleDeveloperRequest({
    authorization: req.headers.authorization,
    body,
  });
  send(res, result.status, result.body);
}
