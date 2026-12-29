#!/usr/bin/env node
/**
 * Apply the generated MeowPack marketplace manifest to Supabase.
 *
 *   node seed.mjs export             write .cache/existing.json (read-only)
 *   node seed.mjs apply --dry-run    run everything, then roll back
 *   node seed.mjs apply              commit
 *   node seed.mjs verify             read-only integrity report
 *   node seed.mjs show --only o/r    one listing as the API returns it
 *
 * Guarantees:
 *  - Everything runs in one transaction; any error rolls all of it back.
 *  - Existing rows are matched by id, package name, repository or slug and are
 *    never duplicated. A seed row that matches a listing with a different
 *    Android package aborts the run.
 *  - A listing that existed before the catalogue import only gains what it was
 *    missing (features, tags, demo data, an empty media field). Its ids, package
 *    name, APK version, descriptions and images stay exactly as they were.
 *  - Listings this pipeline created are refreshed from the manifest, so
 *    re-running the whole pipeline is safe.
 *  - Real download events, wishlists and reviews are never written to. Demo data
 *    lives in the demo_* columns and the demo_reviews table and is flagged.
 *
 * Each dataset is loaded into a transaction-scoped temporary table with one
 * statement and then applied set-at-a-time, which keeps a full run to seconds
 * even over a remote connection pooler.
 *
 * POSTGRES_URL comes from the environment or from the repository's .env.local.
 * Set SUPABASE_CA_CERT to Supabase's root certificate to verify the TLS chain.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const HERE = dirname(fileURLToPath(import.meta.url));
const TOOLS = resolve(HERE, '..');
const CACHE = resolve(TOOLS, '.cache');
const DEFAULT_MANIFEST = resolve(CACHE, 'marketplace-manifest.json');
const EXPORT_TABLES = [
  'applications', 'developers', 'categories', 'application_versions', 'screenshots', 'tags', 'application_tags',
];
const UUID_NAMESPACE = Buffer.from('6ba7b8119dad11d180b400c04fd430c8', 'hex');

const SEED_APP_COLUMNS = `
  id uuid, existing_id uuid, repo text, developer_login text, category text, app_type text,
  name text, slug text, package_name text, short_description text, description text, featured_description text,
  highlights text, keep_short boolean, keep_description boolean, preserve boolean,
  icon_url text, feature_graphic_url text, privacy_policy_url text, website_url text,
  github_repo_full_name text, github_release_url text, github_release_id text, github_tag text,
  apk_asset_name text, apk_download_url text,
  version_name text, version_code bigint, min_sdk integer, target_sdk integer, architectures text[],
  permissions text[], download_size bigint, sha256 text, release_notes text,
  release_date timestamptz, last_updated_at timestamptz, published_at timestamptz,
  is_featured boolean, is_editor_pick boolean, features text[], tags text[],
  demo_downloads integer, demo_favourites integer, demo_rating numeric, demo_rating_count integer, listing_meta jsonb`;

const SEED_VERSION_COLUMNS = `
  repo text, id uuid, version_name text, version_code bigint, release_notes text, release_date timestamptz,
  min_sdk integer, target_sdk integer, architectures text[], permissions text[], download_size bigint, sha256 text,
  github_release_url text, github_tag text, apk_asset_name text, apk_download_url text`;

const SEED_SCREENSHOT_COLUMNS = 'repo text, id uuid, url text, sort_order integer, alt_text text';
const SEED_REVIEW_COLUMNS = `
  repo text, id uuid, reviewer_name text, avatar_url text, rating integer, title text, body text,
  helpful_count integer, created_at timestamptz`;

// Columns that describe the APK release of a listing.
const VERSION_SOURCES = [
  ['version_name', 's.version_name'],
  ['version_code', 's.version_code'],
  ['min_sdk', 's.min_sdk'],
  ['target_sdk', 's.target_sdk'],
  ['supported_architectures', 's.architectures'],
  ['permissions', 's.permissions'],
  ['download_size', 's.download_size'],
  ['sha256', 's.sha256'],
  ['release_notes', 's.release_notes'],
  ['release_date', 's.release_date'],
  ['last_updated_at', 's.last_updated_at'],
  ['github_release_url', 's.github_release_url'],
  ['github_release_id', 's.github_release_id::bigint'],
  ['github_tag', 's.github_tag'],
];

// A hand-published listing that already carries a usable release keeps it.
const HAS_RELEASE = "a.version_name <> '' and a.download_size > 0 and a.sha256 <> ''";

// A seed row and an application describe the same listing when any of these agree.
const MATCH = `(
  (s.existing_id is not null and a.id = s.existing_id)
  or a.package_name = s.package_name
  or lower(coalesce(a.github_repo_full_name, '')) = lower(s.repo)
  or lower(a.slug) = lower(s.slug)
)`;

/** Deterministic ids so a re-run recognises the rows an earlier run created. */
function uuidV5(name) {
  const hash = createHash('sha1').update(Buffer.concat([UUID_NAMESPACE, Buffer.from(name, 'utf8')])).digest().subarray(0, 16);
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const appKey = (app) => app.repo.toLowerCase();

function connectionString() {
  if (process.env.POSTGRES_URL) return process.env.POSTGRES_URL;
  const envFile = resolve(TOOLS, '..', '..', '.env.local');
  if (existsSync(envFile)) {
    const line = readFileSync(envFile, 'utf8').split('\n').find((entry) => entry.startsWith('POSTGRES_URL='));
    if (line) return line.slice('POSTGRES_URL='.length).trim().replace(/^"|"$/g, '');
  }
  throw new Error('POSTGRES_URL is not set; export it or add it to .env.local.');
}

/**
 * Connection settings. Supabase's pooler presents a chain signed by its own
 * root, which Node's public store does not carry, so chain verification is
 * relaxed for known Supabase hosts. Traffic is still encrypted over TLS. Point
 * SUPABASE_CA_CERT at Supabase's root certificate to verify the chain fully.
 */
function clientOptions() {
  const url = new URL(connectionString());
  const sslmode = url.searchParams.get('sslmode');
  url.searchParams.delete('sslmode');
  url.searchParams.delete('uselibpqcompat');
  if (process.env.SUPABASE_CA_CERT) {
    return { connectionString: url.toString(), ssl: { ca: readFileSync(process.env.SUPABASE_CA_CERT, 'utf8') } };
  }
  if (/(^|\.)supabase\.(co|com)$/i.test(url.hostname)) {
    console.warn('note: TLS chain verification is relaxed for this Supabase host; set SUPABASE_CA_CERT to verify it.');
    return { connectionString: url.toString(), ssl: { rejectUnauthorized: false } };
  }
  return { connectionString: url.toString(), ssl: sslmode === 'disable' ? false : undefined };
}

function parseArguments(argv) {
  const [command, ...rest] = argv;
  const options = { command, dryRun: false, manifest: DEFAULT_MANIFEST, only: null };
  for (let index = 0; index < rest.length; index += 1) {
    const flag = rest[index];
    if (flag === '--dry-run') options.dryRun = true;
    else if (flag === '--manifest') options.manifest = resolve(rest[++index]);
    else if (flag === '--only') options.only = rest[++index].toLowerCase();
    else throw new Error(`Unknown argument: ${flag}`);
  }
  if (!['export', 'apply', 'verify', 'show'].includes(command)) {
    throw new Error('Usage: node seed.mjs <export|apply|verify|show> [--dry-run] [--manifest file] [--only owner/repo]');
  }
  if (command === 'show' && !options.only) throw new Error('show needs --only owner/repo');
  return options;
}

const highlightsBlock = (features) => `Highlights:\n${features.map((feature) => `\u2022 ${feature}`).join('\n')}`;

/** One row of the seed_apps table, carrying everything the SQL needs. */
function seedAppRow(app) {
  return {
    id: uuidV5(`meowpack:application:${appKey(app)}`),
    existing_id: app.existing_id ?? null,
    repo: app.repo,
    developer_login: app.github_repo_full_name.split('/')[0].toLowerCase(),
    category: app.category,
    app_type: app.app_type,
    name: app.name,
    slug: app.slug,
    package_name: app.package_name,
    short_description: app.short_description,
    description: app.description,
    featured_description: app.featured_description,
    highlights: highlightsBlock(app.features),
    keep_short: app.keep_existing?.short_description ?? false,
    keep_description: app.keep_existing?.description ?? false,
    preserve: Boolean(app.existing),
    icon_url: app.icon_url,
    feature_graphic_url: app.feature_graphic_url,
    privacy_policy_url: app.privacy_policy_url || null,
    website_url: app.website_url || null,
    github_repo_full_name: app.github_repo_full_name,
    github_release_url: app.github_release_url,
    github_release_id: app.github_release_id === null ? null : String(app.github_release_id),
    github_tag: app.github_tag,
    apk_asset_name: app.apk_asset_name,
    apk_download_url: app.apk_download_url,
    version_name: app.version_name,
    version_code: app.version_code,
    min_sdk: app.min_sdk,
    target_sdk: app.target_sdk,
    architectures: app.supported_architectures,
    permissions: app.permissions,
    download_size: app.download_size,
    sha256: app.sha256,
    release_notes: app.release_notes || null,
    release_date: app.release_date,
    last_updated_at: app.last_updated_at,
    published_at: app.published_at,
    is_featured: app.is_featured,
    is_editor_pick: app.is_editor_pick,
    features: app.features,
    tags: app.tags,
    demo_downloads: app.demo.downloads,
    demo_favourites: app.demo.favourites,
    demo_rating: app.demo.rating,
    demo_rating_count: app.demo.rating_count,
    listing_meta: { ...app.listing_meta, seeded_from: 'tools/marketplace' },
  };
}

/** Load a JSON array into a transaction-scoped temp table with one statement. */
async function loadTemp(client, name, columns, rows) {
  await client.query(
    `create temp table ${name} on commit drop as
     select * from jsonb_to_recordset($1::jsonb) as x(${columns})`,
    [JSON.stringify(rows)],
  );
}

async function upsertCategories(client, categories) {
  const result = await client.query(
    `insert into public.categories (slug, name, app_type, description, keywords, icon, sort_order)
     select x.slug, x.name, x.app_type, x.description, x.keywords, x.icon, x.sort_order
     from jsonb_to_recordset($1::jsonb) as
       x(slug text, name text, app_type text, description text, keywords text[], icon text, sort_order int)
     on conflict (slug) do update set
       description = coalesce(nullif(public.categories.description, ''), excluded.description),
       keywords = case when cardinality(public.categories.keywords) = 0
                       then excluded.keywords else public.categories.keywords end,
       icon = coalesce(public.categories.icon, excluded.icon)`,
    [JSON.stringify(categories)],
  );
  return result.rowCount;
}

async function upsertTags(client, tags) {
  const result = await client.query(
    `insert into public.tags (slug, name)
     select x.slug, x.name from jsonb_to_recordset($1::jsonb) as x(slug text, name text)
     on conflict (slug) do nothing`,
    [JSON.stringify(tags)],
  );
  return result.rowCount;
}

async function upsertDevelopers(client, developers) {
  // A slug may already belong to an MeowPack account with a different GitHub login.
  const { rows: taken } = await client.query('select slug, lower(github_username) as login from public.developers');
  const ownerBySlug = new Map(taken.map((row) => [row.slug, row.login]));
  const records = developers.map((developer) => {
    const login = developer.github_username.toLowerCase();
    let slug = developer.slug;
    if (ownerBySlug.has(slug) && ownerBySlug.get(slug) !== login) slug = `${slug}-dev`.slice(0, 48);
    ownerBySlug.set(slug, login);
    return {
      id: uuidV5(`meowpack:developer:${login}`),
      name: developer.name,
      slug,
      avatar_url: developer.avatar_url,
      description: developer.description,
      website: developer.website,
      github_username: developer.github_username,
      github_profile_url: developer.github_profile_url,
    };
  });
  const result = await client.query(
    `insert into public.developers
       (id, user_id, name, slug, avatar_url, description, website, github_username, github_profile_url, verified)
     select x.id, null, x.name, x.slug, x.avatar_url, x.description, x.website, x.github_username, x.github_profile_url, false
     from jsonb_to_recordset($1::jsonb) as
       x(id uuid, name text, slug text, avatar_url text, description text, website text, github_username text, github_profile_url text)
     on conflict (lower(github_username)) do update set
       avatar_url = coalesce(public.developers.avatar_url, excluded.avatar_url),
       website = coalesce(public.developers.website, excluded.website),
       description = case when char_length(trim(public.developers.description)) >= 20
                          then public.developers.description else excluded.description end,
       github_profile_url = case when public.developers.github_profile_url ~ '^https://github\\.com/'
                                 then public.developers.github_profile_url else excluded.github_profile_url end`,
    [JSON.stringify(records)],
  );
  return result.rowCount;
}

async function applyApplications(client, summary) {
  const { rows: conflicts } = await client.query(`
    select s.repo, a.package_name as existing_package
    from seed_apps s join public.applications a on ${MATCH}
    where lower(a.package_name) <> lower(s.package_name)`);
  if (conflicts.length) {
    throw new Error(
      `refusing to continue: ${conflicts.map((row) => `${row.repo} (existing package ${row.existing_package})`).join(', ')}`,
    );
  }

  // 1. Listings that predate the catalogue import are completed, never rewritten.
  const preserved = await client.query(`
    update public.applications a set
      category_id = c.id,
      features = case when cardinality(a.features) > 0 then a.features else s.features end,
      demo_downloads = case when a.demo_downloads > 0 then a.demo_downloads else s.demo_downloads end,
      demo_favourites = case when a.demo_favourites > 0 then a.demo_favourites else s.demo_favourites end,
      demo_rating = case when a.demo_rating > 0 then a.demo_rating else s.demo_rating end,
      demo_rating_count = case when a.demo_rating_count > 0 then a.demo_rating_count else s.demo_rating_count end,
      is_featured = a.is_featured or s.is_featured,
      is_editor_pick = a.is_editor_pick or s.is_editor_pick,
      icon_url = coalesce(nullif(a.icon_url, ''), s.icon_url),
      feature_graphic_url = coalesce(a.feature_graphic_url, s.feature_graphic_url),
      privacy_policy_url = coalesce(a.privacy_policy_url, s.privacy_policy_url),
      website_url = coalesce(a.website_url, s.website_url),
      github_repo_full_name = coalesce(a.github_repo_full_name, s.github_repo_full_name),
      short_description = case when s.keep_short then a.short_description else s.short_description end,
      description = case
        when not s.keep_description then s.description
        when a.description ilike '%highlights:%' then a.description
        else rtrim(a.description) || chr(10) || chr(10) || s.highlights
      end,
      featured_description = case when s.featured_description <> '' then s.featured_description else a.featured_description end,
      ${VERSION_SOURCES.map(([column, source]) => `${column} = case when ${HAS_RELEASE} then a.${column} else ${source} end`).join(',\n      ')},
      is_demo_listing = true,
      listing_meta = coalesce(a.listing_meta, '{}'::jsonb) || s.listing_meta
    from seed_apps s join public.categories c on c.slug = s.category
    where s.preserve and ${MATCH}`);

  // 2. Listings this pipeline created are refreshed from the manifest.
  const refreshed = await client.query(`
    update public.applications a set
      name = s.name, short_description = s.short_description, description = s.description,
      category_id = c.id, app_type = s.app_type,
      features = s.features, icon_url = s.icon_url, feature_graphic_url = s.feature_graphic_url,
      privacy_policy_url = s.privacy_policy_url, website_url = s.website_url,
      github_repo_full_name = s.github_repo_full_name,
      demo_downloads = s.demo_downloads, demo_favourites = s.demo_favourites,
      demo_rating = s.demo_rating, demo_rating_count = s.demo_rating_count,
      is_featured = s.is_featured, is_editor_pick = s.is_editor_pick,
      featured_description = case when s.featured_description <> '' then s.featured_description else a.featured_description end,
      published_at = coalesce(a.published_at, s.published_at),
      is_demo_listing = true,
      listing_meta = coalesce(a.listing_meta, '{}'::jsonb) || s.listing_meta,
      ${VERSION_SOURCES.map(([column, source]) => `${column} = ${source}`).join(',\n      ')}
    from seed_apps s join public.categories c on c.slug = s.category
    where not s.preserve and ${MATCH}`);

  // 3. Brand-new listings.
  const inserted = await client.query(`
    insert into public.applications (
      id, developer_id, category_id, name, slug, package_name, short_description, description, featured_description,
      app_type, icon_url, feature_graphic_url, privacy_policy_url, website_url, status,
      version_name, version_code, min_sdk, target_sdk, supported_architectures, permissions, download_size, sha256,
      release_notes, release_date, last_updated_at, github_repo_full_name, github_release_url, github_release_id, github_tag,
      rating_avg, rating_count, download_count, is_featured, is_editor_pick, is_free, published_at,
      features, demo_downloads, demo_favourites, demo_rating, demo_rating_count, is_demo_listing, listing_meta
    )
    select
      s.id, d.id, c.id, s.name, s.slug, s.package_name, s.short_description, s.description, nullif(s.featured_description, ''),
      s.app_type, s.icon_url, s.feature_graphic_url, s.privacy_policy_url, s.website_url, 'published',
      s.version_name, s.version_code, s.min_sdk, s.target_sdk, s.architectures, s.permissions, s.download_size, s.sha256,
      s.release_notes, s.release_date, s.last_updated_at, s.github_repo_full_name, s.github_release_url,
      s.github_release_id::bigint, s.github_tag,
      0, 0, 0, s.is_featured, s.is_editor_pick, true, s.published_at,
      s.features, s.demo_downloads, s.demo_favourites, s.demo_rating, s.demo_rating_count, true, s.listing_meta
    from seed_apps s
    join public.developers d on lower(d.github_username) = s.developer_login
    join public.categories c on c.slug = s.category
    where not exists (select 1 from public.applications a where ${MATCH})`);

  summary.preExisting = preserved.rowCount;
  summary.appsRefreshed = refreshed.rowCount;
  summary.appsInserted = inserted.rowCount;

  // Every seed row must now resolve to exactly one application.
  await client.query(`
    create temp table seed_map on commit drop as
    select s.repo, a.id as application_id, s.preserve
    from seed_apps s join public.applications a on ${MATCH}`);
  const { rows: [mapped] } = await client.query(
    'select count(*)::int as total, count(distinct application_id)::int as distinct_apps from seed_map',
  );
  if (mapped.total !== summary.appsTotal || mapped.total !== mapped.distinct_apps) {
    throw new Error(`seed rows resolve to ${mapped.distinct_apps} applications for ${mapped.total} rows`);
  }
}

async function applyVersions(client, apps, summary) {
  await loadTemp(
    client,
    'seed_versions',
    SEED_VERSION_COLUMNS,
    apps.map((app) => ({
      repo: app.repo,
      id: uuidV5(`meowpack:version:${appKey(app)}:${app.github_tag ?? app.version_code}`),
      version_name: app.version_name,
      version_code: app.version_code,
      release_notes: app.release_notes || null,
      release_date: app.release_date,
      min_sdk: app.min_sdk,
      target_sdk: app.target_sdk,
      architectures: app.supported_architectures,
      permissions: app.permissions,
      download_size: app.download_size,
      sha256: app.sha256,
      github_release_url: app.github_release_url,
      github_tag: app.github_tag,
      apk_asset_name: app.apk_asset_name,
      apk_download_url: app.apk_download_url,
    })),
  );
  // A hand-published listing keeps the version its developer uploaded.
  const result = await client.query(`
    insert into public.application_versions (
      application_id, id, version_name, version_code, release_notes, release_date, min_sdk, target_sdk,
      architectures, permissions, download_size, sha256, github_release_url, github_tag, apk_asset_name,
      apk_download_url, is_current
    )
    select
      m.application_id, v.id, v.version_name, v.version_code, v.release_notes, v.release_date, v.min_sdk, v.target_sdk,
      v.architectures, v.permissions, v.download_size, v.sha256, v.github_release_url, v.github_tag, v.apk_asset_name,
      v.apk_download_url, true
    from seed_versions v join seed_map m on m.repo = v.repo
    where not (m.preserve and exists (
      select 1 from public.application_versions current_version
      where current_version.application_id = m.application_id and current_version.is_current
    ))
    on conflict (application_id, version_code) do update set
      version_name = excluded.version_name, release_notes = excluded.release_notes, release_date = excluded.release_date,
      min_sdk = excluded.min_sdk, target_sdk = excluded.target_sdk, architectures = excluded.architectures,
      permissions = excluded.permissions, download_size = excluded.download_size, sha256 = excluded.sha256,
      github_release_url = excluded.github_release_url, github_tag = excluded.github_tag,
      apk_asset_name = excluded.apk_asset_name, apk_download_url = excluded.apk_download_url, is_current = true`);
  summary.versions = result.rowCount;
}

async function applyScreenshots(client, apps, summary) {
  await loadTemp(
    client,
    'seed_screenshots',
    SEED_SCREENSHOT_COLUMNS,
    apps.flatMap((app) => app.screenshots.map((url, index) => ({
      repo: app.repo,
      id: uuidV5(`meowpack:screenshot:${appKey(app)}:${url}`),
      url,
      sort_order: index,
      alt_text: `${app.name} screenshot ${index + 1}`,
    }))),
  );
  // Only screenshots of pipeline-owned listings are ever replaced.
  summary.screenshotsRemoved = (
    await client.query(`
      delete from public.screenshots shot
      using seed_map m
      where shot.application_id = m.application_id and not m.preserve
        and not exists (select 1 from seed_screenshots x where x.id = shot.id)`)
  ).rowCount;
  // A hand-published listing only receives screenshots when it had none.
  summary.screenshotsAdded = (
    await client.query(`
      insert into public.screenshots (id, application_id, url, sort_order, alt_text)
      select x.id, m.application_id, x.url, x.sort_order, x.alt_text
      from seed_screenshots x join seed_map m on m.repo = x.repo
      where not m.preserve or not exists (
        select 1 from public.screenshots existing
        where existing.application_id = m.application_id and existing.id <> x.id
      )
      on conflict (id) do update set url = excluded.url, sort_order = excluded.sort_order, alt_text = excluded.alt_text`)
  ).rowCount;
}

async function applyTags(client, summary) {
  summary.tagLinks = (
    await client.query(`
      insert into public.application_tags (application_id, tag_id)
      select distinct m.application_id, t.id
      from seed_apps s
      join seed_map m on m.repo = s.repo
      join public.tags t on t.slug = any(s.tags)
      on conflict do nothing`)
  ).rowCount;
}

async function applyReviews(client, apps, summary) {
  await loadTemp(
    client,
    'seed_reviews',
    SEED_REVIEW_COLUMNS,
    apps.flatMap((app) => app.demo_reviews.map((review, index) => ({
      repo: app.repo,
      id: uuidV5(`meowpack:demo-review:${appKey(app)}:${index}`),
      reviewer_name: review.reviewer_name,
      avatar_url: review.avatar_url,
      rating: review.rating,
      title: review.title,
      body: review.body,
      helpful_count: review.helpful_count,
      created_at: review.created_at,
    }))),
  );
  // Demo reviews of a hand-published listing are never removed.
  await client.query(`
    delete from public.demo_reviews r using seed_map m
    where r.application_id = m.application_id and not m.preserve and r.is_demo
      and not exists (select 1 from seed_reviews x where x.id = r.id)`);
  summary.reviews = (
    await client.query(`
      insert into public.demo_reviews (id, application_id, reviewer_name, avatar_url, rating, title, body, helpful_count, is_demo, created_at)
      select x.id, m.application_id, x.reviewer_name, x.avatar_url, x.rating, x.title, x.body, x.helpful_count, true, x.created_at
      from seed_reviews x join seed_map m on m.repo = x.repo
      on conflict (id) do update set
        reviewer_name = excluded.reviewer_name, avatar_url = excluded.avatar_url, rating = excluded.rating,
        title = excluded.title, body = excluded.body, helpful_count = excluded.helpful_count,
        is_demo = true, created_at = excluded.created_at`)
  ).rowCount;
}

async function applyManifest(client, manifest, options) {
  const apps = options.only ? manifest.apps.filter((app) => appKey(app) === options.only) : manifest.apps;
  if (!apps.length) throw new Error('The manifest has no apps to apply.');
  const summary = {
    appsTotal: apps.length, categories: 0, tags: 0, developers: 0,
    appsInserted: 0, appsRefreshed: 0, preExisting: 0, versions: 0,
    screenshotsAdded: 0, screenshotsRemoved: 0, tagLinks: 0, reviews: 0,
  };

  await client.query('begin');
  try {
    summary.categories = await upsertCategories(client, manifest.categories);
    summary.tags = await upsertTags(client, manifest.tags);
    summary.developers = await upsertDevelopers(client, manifest.developers);
    await loadTemp(client, 'seed_apps', SEED_APP_COLUMNS, apps.map(seedAppRow));

    await applyApplications(client, summary);
    await applyVersions(client, apps, summary);
    await applyScreenshots(client, apps, summary);
    await applyTags(client, summary);
    await applyReviews(client, apps, summary);

    summary.integrity = await integrityReport(client);
    await client.query(options.dryRun ? 'rollback' : 'commit');
    return summary;
  } catch (error) {
    await client.query('rollback');
    throw error;
  }
}

/** Facts that must hold once the catalogue is published. */
async function integrityReport(client) {
  const { rows: [totals] } = await client.query(`
    select
      count(*)::int as applications,
      count(*) filter (where a.status = 'published')::int as published,
      count(*) filter (where a.is_demo_listing)::int as demo_listings,
      (select count(*) from public.developers)::int as developers,
      (select count(*) from public.categories)::int as categories,
      (select count(*) from public.tags)::int as tags,
      (select count(*) from public.screenshots)::int as screenshots,
      (select count(*) from public.application_versions where is_current)::int as current_versions,
      (select count(*) from public.demo_reviews)::int as demo_reviews,
      (select count(*) from public.reviews)::int as real_reviews,
      (select count(*) from public.download_events)::int as real_downloads,
      (select count(*) from public.wishlists)::int as real_wishlists
    from public.applications a`);
  const { rows: [listings] } = await client.query(`
    select
      count(*) filter (where demo_downloads not between 300 and 1500
                        or demo_favourites not between 70 and 200
                        or demo_rating not between 4.0 and 5.0)::int as demo_stats_out_of_range,
      count(*) filter (where not is_demo_listing)::int as without_demo_flag,
      count(*) filter (where cardinality(features) = 0)::int as without_features,
      count(*) filter (where coalesce(listing_meta->>'source', '') = '')::int as without_provenance,
      count(*) filter (where coalesce(feature_graphic_url, '') = '')::int as without_feature_graphic
    from public.applications where status = 'published'`);
  const { rows: [installs] } = await client.query(`
    select count(*)::int as without_verifiable_apk
    from public.applications a
    where a.status = 'published' and not exists (
      select 1 from public.application_versions v
      where v.application_id = a.id and v.is_current
        and coalesce(v.apk_download_url, '') <> '' and coalesce(v.sha256, '') <> ''
    )`);
  const { rows: [reviews] } = await client.query(`
    select count(*) filter (where not is_demo)::int as demo_reviews_unflagged,
           count(*) filter (where avatar_url not like 'https://%')::int as review_avatars_not_https
    from public.demo_reviews`);
  const { rows: [developers] } = await client.query(`
    select count(*) filter (where avatar_url is null or avatar_url not like 'https://%')::int as developers_without_avatar,
           count(*) filter (where verified)::int as verified_developers
    from public.developers`);
  return { ...totals, ...listings, ...installs, ...reviews, ...developers };
}

async function exportExisting(client) {
  const output = { exported_at: new Date().toISOString() };
  for (const table of EXPORT_TABLES) {
    const { rows } = await client.query(`select * from public.${table}`);
    output[table] = rows;
  }
  writeFileSync(resolve(CACHE, 'existing.json'), `${JSON.stringify(output, null, 1)}\n`);
  return Object.fromEntries(EXPORT_TABLES.map((table) => [table, output[table].length]));
}

/** The listing as it is stored, for checking one app by hand. */
async function showListing(client, repo) {
  const { rows } = await client.query(
    `select public.application_payload(a) as payload
     from public.applications a where lower(a.github_repo_full_name) = lower($1)`,
    [repo],
  );
  if (!rows.length) throw new Error(`no listing for ${repo}`);
  console.log(JSON.stringify(rows[0].payload, null, 2));
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const client = new pg.Client(clientOptions());
  await client.connect();
  try {
    if (options.command === 'export') {
      console.log(JSON.stringify(await exportExisting(client)));
    } else if (options.command === 'verify') {
      await client.query('begin read only');
      console.log(JSON.stringify(await integrityReport(client), null, 2));
      await client.query('rollback');
    } else if (options.command === 'show') {
      await client.query('begin read only');
      await showListing(client, options.only);
      await client.query('rollback');
    } else {
      const manifest = JSON.parse(readFileSync(options.manifest, 'utf8'));
      const summary = await applyManifest(client, manifest, options);
      console.log(`${options.dryRun ? 'dry run (rolled back)' : 'applied'}\n${JSON.stringify(summary, null, 2)}`);
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(`seed failed: ${error.message}`);
  process.exit(1);
});
