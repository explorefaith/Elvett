import type { IncomingMessage, ServerResponse } from 'node:http';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '../server/config.js';
import { ApiError, fail } from '../server/errors.js';
import { audit, authenticateAdmin, listAuthUsers, type AdminIdentity } from '../server/admin.js';
import { publishBlocker } from '../server/listings.js';
import { emailProviderKind } from '../server/email.js';
import { deliverOtpEmail, generateSupabaseOtp, recordOtp, sendSupabaseNativeMail } from '../server/otp.js';

type NodeRequest = IncomingMessage & { body?: unknown };
type Body = Record<string, unknown>;
type Ctx = { admin: SupabaseClient; me: AdminIdentity; body: Body };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const APP_STATUSES = ['published', 'draft', 'suspended', 'rejected'] as const;
const APP_FILTERS = ['all', 'published', 'draft', 'pending_review', 'rejected', 'suspended'] as const;
const FEEDBACK_STATUSES = ['all', 'open', 'in_progress', 'resolved', 'dismissed'] as const;
const FEEDBACK_CATEGORIES = ['all', 'bug', 'idea', 'question', 'other'] as const;
const APP_REPORT_STATUSES = ['all', 'open', 'reviewing', 'resolved', 'dismissed'] as const;
const APP_REPORT_REASONS = ['all', 'malware', 'broken', 'inappropriate', 'policy', 'other'] as const;
const SEVERITIES = ['all', 'critical', 'high', 'medium', 'low', 'info'] as const;
const BAN_DURATIONS = ['24h', '7d', '30d', 'permanent'] as const;
// GoTrue parses ban_duration as a Go duration, so days are sent as hours.
const BAN_HOURS: Record<string, string> = { '24h': '24h', '7d': '168h', '30d': '720h', permanent: '876000h' };

const APP_SORTS: Record<string, { column: string; ascending: boolean }> = {
  updated: { column: 'updated_at', ascending: false },
  created: { column: 'created_at', ascending: false },
  published: { column: 'published_at', ascending: false },
  downloads: { column: 'download_count', ascending: false },
  views: { column: 'view_count', ascending: false },
  rating: { column: 'rating_avg', ascending: false },
  name: { column: 'name', ascending: true },
};

/* Small validation helpers ---------------------------------------------------- */

function readRawBody(req: NodeRequest): Promise<string> {
  return new Promise((resolve, reject) => {
    if (req.body !== undefined) {
      if (typeof req.body === 'string') {
        resolve(req.body);
        return;
      }
      try {
        resolve(JSON.stringify(req.body));
      } catch {
        reject(new Error('Invalid body'));
      }
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 1024 * 1024) {
        req.destroy();
        reject(new Error('Request body too large.'));
        return;
      }
      chunks.push(Buffer.from(chunk));
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

function text(value: unknown, max = 500): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function uuid(value: unknown, label: string): string {
  const id = text(value);
  if (!UUID_RE.test(id)) fail(`${label} is required.`);
  return id;
}

function intIn(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  const pick = text(value).toLowerCase();
  if (!(allowed as readonly string[]).includes(pick)) fail(`${label} must be one of: ${allowed.join(', ')}.`);
  return pick as T;
}

function optionalBool(value: unknown, label: string): boolean | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  fail(`${label} must be true or false.`);
}

function paging(body: Body): { page: number; pageSize: number; from: number; to: number } {
  const page = intIn(body.page, 1, 1, 100000);
  const pageSize = intIn(body.pageSize, 25, 1, 100);
  return { page, pageSize, from: (page - 1) * pageSize, to: page * pageSize - 1 };
}

/** PostgREST-safe `ilike` value: quoted so commas, dots and colons in the term are literal. */
function likePattern(term: string): string {
  return `"${term.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function checkError(error: { message: string } | null, message: string): void {
  if (error) throw new ApiError(500, `${message} ${error.message}`.trim());
}

async function loadRow<T>(admin: SupabaseClient, table: string, id: string, label: string): Promise<T> {
  const { data, error } = await admin.from(table).select('*').eq('id', id).maybeSingle();
  checkError(error, `Could not load that ${label.toLowerCase()}.`);
  if (!data) fail(`That ${label.toLowerCase()} was not found.`, 404);
  return data as T;
}

function delta(current: number, previous: number): { diff: number; pct: number | null } {
  const diff = current - previous;
  return { diff, pct: previous > 0 ? Math.round((diff / previous) * 1000) / 10 : null };
}

/* Row shapes returned to the panel -------------------------------------------- */

type ProfileRow = { id: string; display_name: string; username: string | null; avatar_url: string | null };
type DevRow = { id: string; user_id: string | null; name: string; slug: string; verified: boolean; avatar_url: string | null };
type ActivityRow = { user_id: string; downloads: number; reviews: number; saves: number; views: number; last_active: string | null };

type UserRow = {
  id: string;
  email: string;
  created_at: string;
  last_sign_in_at: string | null;
  banned_until: string | null;
  email_confirmed_at: string | null;
  profile: { display_name: string; username: string | null; avatar_url: string | null } | null;
  developer: { id: string; name: string; slug: string; verified: boolean } | null;
  apps_published: number;
  apps_total: number;
  downloads: number;
  reviews: number;
  saves: number;
  views: number;
  last_active: string | null;
};

type UserIndex = {
  users: UserRow[];
  byId: Map<string, UserRow>;
};

async function loadUserIndex(admin: SupabaseClient): Promise<UserIndex> {
  const [users, profiles, developers, activity, apps] = await Promise.all([
    listAuthUsers(admin),
    admin.from('profiles').select('id, display_name, username, avatar_url').limit(5000),
    admin.from('developers').select('id, user_id, name, slug, verified, avatar_url').limit(5000),
    admin.rpc('admin_user_activity'),
    admin.from('applications').select('developer_id, status').limit(5000),
  ]);
  checkError(profiles.error, 'Could not load profiles.');
  checkError(developers.error, 'Could not load developers.');
  checkError(activity.error, 'Could not load user activity.');
  checkError(apps.error, 'Could not load listings.');

  const profileById = new Map<string, ProfileRow>();
  for (const row of (profiles.data ?? []) as ProfileRow[]) profileById.set(row.id, row);
  const devByUser = new Map<string, DevRow>();
  for (const row of (developers.data ?? []) as DevRow[]) if (row.user_id) devByUser.set(row.user_id, row);
  const devIds = new Set(((developers.data ?? []) as DevRow[]).map((row) => row.id));
  const activityByUser = new Map<string, ActivityRow>();
  for (const row of (Array.isArray(activity.data) ? activity.data : []) as ActivityRow[]) activityByUser.set(row.user_id, row);
  const appCounts = new Map<string, { published: number; total: number }>();
  for (const row of (apps.data ?? []) as { developer_id: string; status: string }[]) {
    if (!devIds.has(row.developer_id)) continue;
    const entry = appCounts.get(row.developer_id) ?? { published: 0, total: 0 };
    entry.total += 1;
    if (row.status === 'published') entry.published += 1;
    appCounts.set(row.developer_id, entry);
  }

  const rows: UserRow[] = users.map((user) => {
    const profile = profileById.get(user.id) ?? null;
    const developer = devByUser.get(user.id) ?? null;
    const counts = developer ? appCounts.get(developer.id) ?? { published: 0, total: 0 } : { published: 0, total: 0 };
    const act = activityByUser.get(user.id);
    return {
      id: user.id,
      email: String(user.email ?? '').toLowerCase(),
      created_at: user.created_at,
      last_sign_in_at: user.last_sign_in_at ?? null,
      banned_until: user.banned_until ?? null,
      email_confirmed_at: user.email_confirmed_at ?? null,
      profile: profile ? { display_name: profile.display_name, username: profile.username, avatar_url: profile.avatar_url } : null,
      developer: developer ? { id: developer.id, name: developer.name, slug: developer.slug, verified: developer.verified } : null,
      apps_published: counts.published,
      apps_total: counts.total,
      downloads: Number(act?.downloads ?? 0),
      reviews: Number(act?.reviews ?? 0),
      saves: Number(act?.saves ?? 0),
      views: Number(act?.views ?? 0),
      last_active: act?.last_active ?? null,
    };
  });
  return { users: rows, byId: new Map(rows.map((row) => [row.id, row])) };
}

/* Actions ---------------------------------------------------------------------- */

const actions: Record<string, (ctx: Ctx) => Promise<Record<string, unknown>>> = {
  async session({ me }) {
    return { admin: me.email, userId: me.userId };
  },

  async overview({ admin }) {
    // 28 days come back so the overview can plot the last 14 against the 14 before.
    const { data, error } = await admin.rpc('admin_overview', { p_days: 28 });
    checkError(error, 'Could not load the overview.');
    const overview = (data ?? {}) as Record<string, any>;
    const queue = overview.queue ?? {};
    const issues =
      Number(queue.manual_review ?? 0) +
      Number(queue.pending ?? 0) +
      Number(queue.failed_jobs ?? 0) +
      Number(queue.failed_builds_30d ?? 0) +
      Number(overview.app_reports?.open ?? 0) +
      Number(overview.feedback?.open ?? 0);
    const fullSeries = Array.isArray(overview.series) ? (overview.series as unknown[]) : [];
    const series = fullSeries.slice(-14);
    const seriesPrevious = fullSeries.slice(0, Math.max(0, fullSeries.length - 14)).slice(-14);
    return { overview: { ...overview, days: 14, series, series_previous: seriesPrevious, issues } };
  },

  async apps({ admin, body }) {
    const { page, pageSize, from, to } = paging(body);
    const status = oneOf(body.status ?? 'all', APP_FILTERS, 'status');
    const query = text(body.query, 120);
    const developerId = body.developerId ? uuid(body.developerId, 'developerId') : '';
    const demo = body.demo === 'demo' || body.demo === 'real' ? String(body.demo) : '';
    const sort = APP_SORTS[text(body.sort) || 'updated'] ?? APP_SORTS.updated;

    let request = admin
      .from('applications')
      .select(
        'id, name, slug, package_name, app_type, status, icon_url, version_name, download_count, view_count, rating_avg, rating_count, is_featured, is_editor_pick, is_demo_listing, created_at, updated_at, published_at, developer:developers(id, name, slug, verified), category:categories(id, name, slug)',
        { count: 'exact' },
      );
    if (status !== 'all') request = request.eq('status', status);
    if (developerId) request = request.eq('developer_id', developerId);
    if (demo === 'demo') request = request.is('is_demo_listing', true);
    if (demo === 'real') request = request.is('is_demo_listing', false);
    if (query) {
      const pattern = `%${query}%`;
      request = request.or(
        `name.ilike.${likePattern(pattern)},slug.ilike.${likePattern(pattern)},package_name.ilike.${likePattern(pattern)}`,
      );
    }
    const { data, error, count } = await request
      .order(sort.column, { ascending: sort.ascending })
      .order('id', { ascending: true })
      .range(from, to);
    checkError(error, 'Could not load listings.');
    return { rows: data ?? [], total: count ?? 0, page, pageSize };
  },

  async 'app-get'({ admin, body }) {
    const appId = uuid(body.appId, 'appId');
    const { data: app, error } = await admin
      .from('applications')
      .select('*, developer:developers(id, name, slug, avatar_url, verified, website, github_profile_url), category:categories(id, name, slug)')
      .eq('id', appId)
      .maybeSingle();
    checkError(error, 'Could not load that listing.');
    if (!app) fail('That listing was not found.', 404);

    const { data: submissionRow, error: submissionError } = await admin
      .from('verification_submissions')
      .select('id, submission_ref, status, decision, risk_score, created_at, completed_at')
      .eq('application_id', appId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    checkError(submissionError, 'Could not load the latest submission.');
    const submission = submissionRow as { id: string } | null;

    const [versions, screenshots, report, openReports, blocker] = await Promise.all([
      admin
        .from('application_versions')
        .select('version_name, version_code, release_date, download_size, sha256, is_current')
        .eq('application_id', appId)
        .order('version_code', { ascending: false })
        .limit(5),
      admin.from('screenshots').select('url', { count: 'exact', head: true }).eq('application_id', appId),
      submission
        ? admin
            .from('security_reports')
            .select('id, report_ref, decision, risk_score, ai_report_status, summary, generated_at, token_revoked_at')
            .eq('submission_id', submission.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      admin.from('app_reports').select('id', { count: 'exact', head: true }).eq('application_id', appId).in('status', ['open', 'reviewing']),
      publishBlocker(admin, app as { id: string; status: string; github_release_url: string | null; sha256: string; version_name: string }),
    ]);
    checkError(versions.error, 'Could not load versions.');
    checkError(report.error, 'Could not load the security report.');
    return {
      app,
      versions: versions.data ?? [],
      screenshots: screenshots.count ?? 0,
      submission,
      report: report.data ?? null,
      open_reports: openReports.count ?? 0,
      publish_blocker: blocker?.message ?? null,
    };
  },

  async 'app-status'({ admin, me, body }) {
    const appId = uuid(body.appId, 'appId');
    const status = oneOf(body.status, APP_STATUSES, 'status');
    const app = await loadRow<{
      id: string;
      name: string;
      slug: string;
      status: string;
      published_at: string | null;
      github_release_url: string | null;
      sha256: string;
      version_name: string;
    }>(admin, 'applications', appId, 'listing');
    const patch: Record<string, unknown> = { status };
    if (status === 'published') {
      const blocker = await publishBlocker(admin, app);
      if (blocker) fail(blocker.message, blocker.status);
      patch.published_at = app.published_at ?? new Date().toISOString();
    } else if (status === 'rejected' && !['draft', 'pending_review', 'rejected'].includes(app.status)) {
      fail('Only a listing that is not live can be rejected. Suspend it instead.');
    } else if (app.status === status) {
      return { ok: true, message: `${app.name} is already ${status.replace('_', ' ')}.` };
    }
    const { error } = await admin.from('applications').update(patch).eq('id', appId);
    checkError(error, 'Could not update the listing.');
    await audit(admin, me, `app.status.${status}`, 'application', appId, `${app.name} (${app.slug})`);
    const words: Record<string, string> = {
      published: `${app.name} is live on the shelf.`,
      draft: `${app.name} was moved to drafts and is hidden from the shelf.`,
      suspended: `${app.name} was suspended and is hidden from the shelf.`,
      rejected: `${app.name} was marked rejected.`,
    };
    return { ok: true, message: words[status] };
  },

  async 'app-flags'({ admin, me, body }) {
    const appId = uuid(body.appId, 'appId');
    const featured = optionalBool(body.isFeatured, 'isFeatured');
    const editorPick = optionalBool(body.isEditorPick, 'isEditorPick');
    if (featured === undefined && editorPick === undefined) fail('Choose at least one flag to change.');
    const app = await loadRow<{ id: string; name: string; slug: string; status: string }>(admin, 'applications', appId, 'listing');
    const patch: Record<string, unknown> = {};
    if (featured !== undefined) patch.is_featured = featured;
    if (editorPick !== undefined) patch.is_editor_pick = editorPick;
    const { error } = await admin.from('applications').update(patch).eq('id', appId);
    checkError(error, 'Could not update the listing.');
    const changes: string[] = [];
    if (featured !== undefined) changes.push(`featured ${featured ? 'on' : 'off'}`);
    if (editorPick !== undefined) changes.push(`editor's pick ${editorPick ? 'on' : 'off'}`);
    await audit(admin, me, 'app.flags', 'application', appId, `${app.name} (${app.slug}) ${changes.join(', ')}`);
    return { ok: true, message: `${app.name}: ${changes.join(', ')}.` };
  },

  async 'app-delete'({ admin, me, body }) {
    const appId = uuid(body.appId, 'appId');
    const app = await loadRow<{ id: string; name: string; slug: string }>(admin, 'applications', appId, 'listing');
    if (text(body.confirmSlug).toLowerCase() !== app.slug.toLowerCase()) {
      fail(`Type the listing slug (${app.slug}) to confirm the deletion.`);
    }
    const { error } = await admin.from('applications').delete().eq('id', appId);
    checkError(error, 'Could not delete the listing.');
    await audit(admin, me, 'app.delete', 'application', appId, `${app.name} (${app.slug})`);
    return { ok: true, message: `${app.name} and its releases were deleted.` };
  },

  async users({ admin, body }) {
    const { page, pageSize, from, to } = paging(body);
    const query = text(body.query, 120).toLowerCase();
    const filter = oneOf(body.filter ?? 'all', ['all', 'banned', 'developers', 'unconfirmed'], 'filter');
    const sort = text(body.sort) || 'newest';
    const index = await loadUserIndex(admin);
    let rows = index.users;
    if (filter === 'banned') rows = rows.filter((row) => row.banned_until);
    if (filter === 'developers') rows = rows.filter((row) => row.developer);
    if (filter === 'unconfirmed') rows = rows.filter((row) => !row.email_confirmed_at);
    if (query) {
      rows = rows.filter((row) =>
        [row.email, row.profile?.display_name ?? '', row.profile?.username ?? '', row.developer?.name ?? '']
          .some((value) => value.toLowerCase().includes(query)),
      );
    }
    const sorters: Record<string, (a: UserRow, b: UserRow) => number> = {
      newest: (a, b) => b.created_at.localeCompare(a.created_at),
      oldest: (a, b) => a.created_at.localeCompare(b.created_at),
      email: (a, b) => a.email.localeCompare(b.email),
      downloads: (a, b) => b.downloads - a.downloads,
      apps: (a, b) => b.apps_published - a.apps_published,
      last_active: (a, b) => (b.last_active ?? '').localeCompare(a.last_active ?? ''),
      last_sign_in: (a, b) => (b.last_sign_in_at ?? '').localeCompare(a.last_sign_in_at ?? ''),
    };
    rows = [...rows].sort(
      Object.prototype.hasOwnProperty.call(sorters, sort) ? sorters[sort] : sorters.newest,
    );
    return { rows: rows.slice(from, to + 1), total: rows.length, page, pageSize };
  },

  async 'user-get'({ admin, body }) {
    const userId = uuid(body.userId, 'userId');
    const index = await loadUserIndex(admin);
    const user = index.byId.get(userId);
    if (!user) fail('That account was not found.', 404);
    const [apps, reviews, downloads, feedback, reports] = await Promise.all([
      admin
        .from('applications')
        .select('id, name, slug, status, download_count, view_count, is_demo_listing, updated_at')
        .eq('developer_id', user.developer?.id ?? '')
        .order('updated_at', { ascending: false })
        .limit(50),
      admin
        .from('reviews')
        .select('rating, title, body, created_at, application:applications(id, name, slug)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(10),
      admin
        .from('download_events')
        .select('created_at, application:applications(id, name, slug)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(10),
      admin.from('feedback').select('category, body, status, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(10),
      admin
        .from('app_reports')
        .select('reason, details, status, created_at, application:applications(id, name, slug)')
        .eq('reporter_user_id', userId)
        .order('created_at', { ascending: false })
        .limit(10),
    ]);
    checkError(apps.error, 'Could not load listings.');
    checkError(reviews.error, 'Could not load reviews.');
    checkError(downloads.error, 'Could not load downloads.');
    checkError(feedback.error, 'Could not load feedback.');
    checkError(reports.error, 'Could not load reports.');
    return { user, apps: apps.data ?? [], reviews: reviews.data ?? [], downloads: downloads.data ?? [], feedback: feedback.data ?? [], app_reports: reports.data ?? [] };
  },

  async 'user-ban'({ admin, me, body }) {
    const userId = uuid(body.userId, 'userId');
    const ban = oneOf(body.ban, [...BAN_DURATIONS, 'none'], 'ban');
    if (userId === me.userId) fail('You cannot change the ban on your own administrator account.');
    const index = await loadUserIndex(admin);
    const user = index.byId.get(userId);
    if (!user) fail('That account was not found.', 404);
    let result: { error: { message: string } | null };
    if (ban === 'none') {
      // GoTrue lifts a ban when ban_duration is set to "none".
      result = (await admin.auth.admin.updateUserById(userId, { ban_duration: 'none' })) as unknown as typeof result;
    } else {
      result = (await admin.auth.admin.updateUserById(userId, { ban_duration: BAN_HOURS[ban] })) as unknown as typeof result;
    }
    checkError(result.error, 'Could not update the ban.');
    await audit(admin, me, ban === 'none' ? 'user.unban' : 'user.ban', 'user', userId, `${user.email} ${ban === 'none' ? '' : `for ${ban}`}`.trim());
    return { ok: true, message: ban === 'none' ? `${user.email} can sign in again.` : `${user.email} is banned for ${ban === 'permanent' ? 'good' : ban}.` };
  },

  async 'user-delete'({ admin, me, body }) {
    const userId = uuid(body.userId, 'userId');
    if (userId === me.userId) fail('You cannot delete your own administrator account.');
    const index = await loadUserIndex(admin);
    const user = index.byId.get(userId);
    if (!user) fail('That account was not found.', 404);
    if (text(body.confirmEmail).toLowerCase() !== user.email) {
      fail(`Type the account email (${user.email}) to confirm the deletion.`);
    }
    const { error } = await admin.auth.admin.deleteUser(userId);
    checkError(error, 'Could not delete the account.');
    await audit(admin, me, 'user.delete', 'user', userId, user.email);
    return { ok: true, message: `${user.email} and their developer profile were deleted.` };
  },

  async 'user-send-reset'({ admin, me, body }) {
    const userId = uuid(body.userId, 'userId');
    const index = await loadUserIndex(admin);
    const user = index.byId.get(userId);
    if (!user) fail('That account was not found.', 404);
    try {
      if (emailProviderKind() === 'none') {
        await sendSupabaseNativeMail('recover', { email: user.email });
      } else {
        const generated = await generateSupabaseOtp('recovery', { email: user.email });
        await recordOtp(admin, { email: user.email, purpose: 'password_reset', code: generated.otp, providerReference: 'supabase' });
        const delivery = await deliverOtpEmail(admin, { email: user.email, purpose: 'password_reset', code: generated.otp });
        if (delivery.status !== 'sent') console.warn(`Admin-triggered reset email not delivered: ${delivery.status}`);
      }
    } catch (error) {
      console.warn('Admin-triggered password reset failed:', error instanceof Error ? error.message : String(error));
      fail('The reset email could not be sent. Try again in a moment.', 502);
    }
    await audit(admin, me, 'user.send_reset', 'user', userId, user.email);
    return { ok: true, message: `A password reset code was sent to ${user.email}.` };
  },

  async threats({ admin, body }) {
    const { page, pageSize, from, to } = paging(body);
    const severity = oneOf(body.severity ?? 'all', SEVERITIES, 'severity');
    const category = text(body.category, 120);
    const query = text(body.query, 120);
    const resolved = body.resolved === 'all' ? 'all' : typeof body.resolved === 'boolean' ? body.resolved : false;

    let request = admin
      .from('security_findings')
      .select(
        'id, finding_ref, severity, category, title, description, evidence, remediation, confidence, component, detection_source, resolved, created_at, submission:verification_submissions(id, submission_ref, package_name, application:applications(id, name, slug))',
        { count: 'exact' },
      );
    if (severity !== 'all') request = request.eq('severity', severity);
    if (category) request = request.eq('category', category);
    if (resolved !== 'all') request = request.eq('resolved', resolved);
    if (query) request = request.or(`title.ilike.${likePattern(`%${query}%`)},category.ilike.${likePattern(`%${query}%`)},finding_ref.ilike.${likePattern(`%${query}%`)}`);
    const { data, error, count } = await request.order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to);
    checkError(error, 'Could not load threats.');
    return { rows: data ?? [], total: count ?? 0, page, pageSize };
  },

  async reports({ admin, body }) {
    const { page, pageSize, from, to } = paging(body);
    const decision = oneOf(body.decision ?? 'all', ['all', 'approved', 'rejected', 'manual_review'], 'decision');
    const state = oneOf(body.state ?? 'active', ['all', 'active', 'revoked'], 'state');
    const query = text(body.query, 120);
    let request = admin
      .from('security_reports')
      .select(
        'id, report_ref, decision, risk_score, ai_report_status, summary, generated_at, created_at, token_expires_at, token_revoked_at, submission:verification_submissions(submission_ref, package_name, version_name, developer_email, application:applications(id, name, slug))',
        { count: 'exact' },
      );
    if (decision !== 'all') request = request.eq('decision', decision);
    if (state === 'revoked') request = request.not('token_revoked_at', 'is', null);
    if (state === 'active') request = request.is('token_revoked_at', null);
    if (query) request = request.or(`report_ref.ilike.${likePattern(`%${query}%`)}`);
    const { data, error, count } = await request.order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to);
    checkError(error, 'Could not load security reports.');
    return { rows: data ?? [], total: count ?? 0, page, pageSize };
  },

  async 'report-get'({ admin, body }) {
    const reportId = uuid(body.reportId, 'reportId');
    const report = await loadRow<{ id: string; submission_id: string }>(admin, 'security_reports', reportId, 'report');
    const [findings, guides] = await Promise.all([
      admin
        .from('security_findings')
        .select('finding_ref, severity, category, title, description, evidence, confidence, component, remediation, resolved, detection_source')
        .eq('submission_id', report.submission_id)
        .order('severity', { ascending: true }),
      admin.from('remediation_guides').select('id', { count: 'exact', head: true }).eq('submission_id', report.submission_id),
    ]);
    checkError(findings.error, 'Could not load findings.');
    const order: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
    const rows = [...((findings.data ?? []) as { severity: string }[])].sort((a, b) => (order[a.severity] ?? 9) - (order[b.severity] ?? 9));
    return { report, findings: rows, guides: guides.count ?? 0 };
  },

  async feedback({ admin, body }) {
    const { page, pageSize, from, to } = paging(body);
    const status = oneOf(body.status ?? 'all', FEEDBACK_STATUSES, 'status');
    const category = oneOf(body.category ?? 'all', FEEDBACK_CATEGORIES, 'category');
    let request = admin.from('feedback').select('*', { count: 'exact' });
    // "Open" means still unresolved, matching the overview count and nav badge.
    if (status === 'open') request = request.in('status', ['open', 'in_progress']);
    else if (status !== 'all') request = request.eq('status', status);
    if (category !== 'all') request = request.eq('category', category);
    const { data, error, count } = await request.order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to);
    checkError(error, 'Could not load feedback.');
    return { rows: data ?? [], total: count ?? 0, page, pageSize };
  },

  async 'feedback-update'({ admin, me, body }) {
    const id = uuid(body.id, 'id');
    const status = oneOf(body.status, FEEDBACK_STATUSES.filter((value) => value !== 'all'), 'status');
    const row = await loadRow<{ id: string; category: string }>(admin, 'feedback', id, 'feedback entry');
    const patch: Record<string, unknown> = { status };
    if (body.note !== undefined) patch.note = text(body.note, 2000) || null;
    const { error } = await admin.from('feedback').update(patch).eq('id', id);
    checkError(error, 'Could not update feedback.');
    await audit(admin, me, 'feedback.update', 'feedback', id, `${row.category} ${status}${typeof patch.note === 'string' && patch.note ? ` ${patch.note.slice(0, 120)}` : ''}`);
    return { ok: true, message: `Feedback marked ${status.replace('_', ' ')}.` };
  },

  async 'feedback-delete'({ admin, me, body }) {
    const id = uuid(body.id, 'id');
    const { error } = await admin.from('feedback').delete().eq('id', id);
    checkError(error, 'Could not delete feedback.');
    await audit(admin, me, 'feedback.delete', 'feedback', id);
    return { ok: true, message: 'Feedback deleted.' };
  },

  async 'app-reports'({ admin, body }) {
    const { page, pageSize, from, to } = paging(body);
    const status = oneOf(body.status ?? 'all', APP_REPORT_STATUSES, 'status');
    const reason = oneOf(body.reason ?? 'all', APP_REPORT_REASONS, 'reason');
    let request = admin
      .from('app_reports')
      .select('*, application:applications(id, name, slug, icon_url, status, developer:developers(id, name, slug))', { count: 'exact' });
    // "Open" means still unresolved, matching the overview count and nav badge.
    if (status === 'open') request = request.in('status', ['open', 'reviewing']);
    else if (status !== 'all') request = request.eq('status', status);
    if (reason !== 'all') request = request.eq('reason', reason);
    const { data, error, count } = await request.order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to);
    checkError(error, 'Could not load app reports.');
    return { rows: data ?? [], total: count ?? 0, page, pageSize };
  },

  async 'app-report-update'({ admin, me, body }) {
    const id = uuid(body.id, 'id');
    const status = oneOf(body.status, APP_REPORT_STATUSES.filter((value) => value !== 'all'), 'status');
    const row = await loadRow<{ id: string; application_id: string; reason: string }>(admin, 'app_reports', id, 'app report');
    const patch: Record<string, unknown> = { status };
    if (body.resolutionNote !== undefined) patch.resolution_note = text(body.resolutionNote, 2000) || null;
    const { error } = await admin.from('app_reports').update(patch).eq('id', id);
    checkError(error, 'Could not update the app report.');
    await audit(admin, me, 'app_report.update', 'app_report', id, `${row.reason} ${status}`);
    return { ok: true, message: `Report marked ${status.replace('_', ' ')}.` };
  },

  async analytics({ admin, body }) {
    const period = oneOf(body.period ?? 'week', ['week', 'month'], 'period');
    const offset = intIn(body.offset, 0, 0, 12);
    const lengthMs = (period === 'week' ? 7 : 30) * 24 * 60 * 60 * 1000;
    const to = new Date(Date.now() - offset * lengthMs);
    const from = new Date(to.getTime() - lengthMs);
    const previousFrom = new Date(from.getTime() - lengthMs);
    // The RPC accepts at most 366 days per call, so the yearly baseline is a
    // separate 365-day window ending at `to` rather than one long range.
    const baselineFrom = new Date(to.getTime() - 365 * 24 * 60 * 60 * 1000);
    const [current, previous, base] = await Promise.all([
      admin.rpc('admin_attention', { p_from: from.toISOString(), p_to: to.toISOString() }),
      admin.rpc('admin_attention', { p_from: previousFrom.toISOString(), p_to: from.toISOString() }),
      admin.rpc('admin_attention', { p_from: baselineFrom.toISOString(), p_to: to.toISOString() }),
    ]);
    checkError(current.error, 'Could not build the attention report.');
    checkError(previous.error, 'Could not build the previous period.');
    // The baseline is a nicety; if it fails the report still stands.
    if (base.error) console.warn('Yearly baseline failed:', base.error.message);
    const baseline = (base.data ?? {}) as Record<string, any>;
    const cur = (current.data ?? {}) as Record<string, any>;
    const prev = (previous.data ?? {}) as Record<string, any>;
    const totals: Record<string, number> = cur.totals ?? {};
    const deltas: Record<string, { diff: number; pct: number | null }> = {};
    for (const [key, value] of Object.entries(totals)) {
      deltas[key] = delta(Number(value), Number(prev.totals?.[key] ?? 0));
    }
    return {
      period,
      offset,
      from: from.toISOString(),
      to: to.toISOString(),
      current: cur,
      previous: prev,
      deltas,
      year_totals: baseline.totals ?? {},
    };
  },

  async 'developer-ranking'({ admin, body }) {
    const scope = oneOf(body.scope ?? 'real', ['real', 'all'], 'scope');
    const { page, pageSize } = paging(body);
    const { data, error } = await admin.rpc('admin_developer_ranking', {
      p_real_only: scope === 'real',
      p_limit: pageSize,
      p_offset: (page - 1) * pageSize,
    });
    checkError(error, 'Could not load the developer ranking.');
    return { ...(data as Record<string, unknown>), page, pageSize, scope };
  },

  async 'developer-verify'({ admin, me, body }) {
    const developerId = uuid(body.developerId, 'developerId');
    if (typeof body.verified !== 'boolean') fail('verified must be true or false.');
    const verified = body.verified;
    const note = text(body.note, 500);
    const dev = await loadRow<{ id: string; name: string; slug: string; verified: boolean }>(admin, 'developers', developerId, 'developer');
    if (dev.verified === verified) {
      return { ok: true, message: `${dev.name} is already ${verified ? 'verified' : 'not verified'}.` };
    }
    const { error } = await admin
      .from('developers')
      .update({ verified, verified_at: verified ? new Date().toISOString() : null })
      .eq('id', developerId);
    checkError(error, 'Could not update the developer.');
    await audit(admin, me, verified ? 'developer.verify' : 'developer.unverify', 'developer', developerId, `${dev.name} (${dev.slug})${note ? ` ${note}` : ''}`);
    return { ok: true, message: verified ? `${dev.name} now shows the verified badge.` : `The verified badge was removed from ${dev.name}.` };
  },

  async audit({ admin, body }) {
    const { page, pageSize, from, to } = paging(body);
    const { data, error, count } = await admin
      .from('admin_audit_log')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to);
    checkError(error, 'Could not load the activity log.');
    return { rows: data ?? [], total: count ?? 0, page, pageSize };
  },
};

async function handleRequest(req: NodeRequest, rawBody: string): Promise<{ status: number; body: Record<string, unknown> }> {
  let body: Body = {};
  try {
    body = rawBody ? (JSON.parse(rawBody) as Body) : {};
  } catch {
    fail('Send a valid JSON request.', 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('Send a valid JSON request.', 400);
  const action = text(body.action, 80);
  const handler = Object.prototype.hasOwnProperty.call(actions, action) ? actions[action] : undefined;
  if (!handler) fail('Unknown admin action.', 404);
  const me = await authenticateAdmin(req.headers.authorization);
  const admin = createAdminClient();
  const result = await handler({ admin, me, body });
  return { status: 200, body: { admin: me.email, ...result } };
}

export default async function handler(req: NodeRequest, res: ServerResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Use POST for admin requests.' });
    return;
  }
  let rawBody = '';
  try {
    rawBody = await readRawBody(req);
  } catch {
    sendJson(res, 400, { error: 'Send a valid JSON request.' });
    return;
  }
  try {
    const result = await handleRequest(req, rawBody);
    sendJson(res, result.status, result.body);
  } catch (error) {
    if (error instanceof ApiError) {
      sendJson(res, error.status, { error: error.message, errors: error.errors ?? [error.message] });
      return;
    }
    console.error('Admin API error:', error instanceof Error ? error.message : error);
    sendJson(res, 500, { error: 'The admin service hit an unexpected error. Try again in a moment.' });
  }
}

export const config = { maxDuration: 60 };
