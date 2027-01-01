import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';
import adminHandler from '../api/admin.ts';

const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ENV_KEYS = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'ADMIN_EMAILS', 'OTP_HASH_SECRET', 'VERIFICATION_INTERNAL_SECRET'];

type Seen = { method: string; path: string; query: URLSearchParams; body: Record<string, unknown>; auth: string; accept: string };
type RouteResult = { status: number; body: unknown } | undefined;
type Route = (seen: Seen) => RouteResult;

/** Fake Supabase (PostgREST + GoTrue). `object` requests honour Accept: application/vnd.pgrst.object+json. */
async function withFakeSupabase<T>(routes: Record<string, Route>, fn: (baseUrl: string, seen: Seen[]) => Promise<T>): Promise<T> {
  const seen: Seen[] = [];
  const server = http.createServer((req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let body: Record<string, unknown> = {};
      try {
        body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      } catch {
        body = {};
      }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const entry: Seen = {
        method: String(req.method),
        path: url.pathname,
        query: url.searchParams,
        body,
        auth: String(req.headers.authorization ?? ''),
        accept: String(req.headers.accept ?? ''),
      };
      seen.push(entry);
      const route = routes[`${entry.method} ${entry.path}`];
      const result = route ? route(entry) : undefined;
      if (!result) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: `no route for ${entry.method} ${entry.path}`, code: '404' }));
        return;
      }
      let { status, body: payload } = result;
      if (entry.accept.includes('application/vnd.pgrst.object+json') && Array.isArray(payload)) {
        if (payload.length === 1) {
          payload = payload[0];
        } else {
          status = 406;
          payload = { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: 'Results contain 0 rows' };
        }
      }
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(status === 204 ? undefined : JSON.stringify(payload));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    return await fn(baseUrl, seen);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function callAdmin(payload: Record<string, unknown>, token?: string) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const req = { method: 'POST', body: JSON.stringify(payload), headers } as unknown as IncomingMessage;
  let status = 0;
  let text = '';
  const res = {
    setHeader() {},
    end(chunk?: string) {
      if (chunk) text += chunk;
    },
  } as unknown as ServerResponse;
  Object.defineProperty(res, 'statusCode', { get: () => status, set: (value: number) => { status = value; } });
  await adminHandler(req, res);
  return { status, body: JSON.parse(text || '{}') as Record<string, any> };
}

function withEnv(overrides: Record<string, string | undefined>, fn: () => Promise<void>): Promise<void> {
  const backup: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) {
    backup[key] = process.env[key];
    if (overrides[key] === undefined) delete process.env[key];
    else process.env[key] = overrides[key];
  }
  return fn().finally(() => {
    for (const key of ENV_KEYS) {
      if (backup[key] === undefined) delete process.env[key];
      else process.env[key] = backup[key];
    }
  });
}

function authRoutes(): Record<string, Route> {
  return {
    'GET /auth/v1/user': (seen) => {
      if (seen.auth === 'Bearer admin-token') return { status: 200, body: { id: ADMIN_ID, email: 'Admin@MeowPack.test' } };
      if (seen.auth === 'Bearer user-token') return { status: 200, body: { id: USER_ID, email: 'person@example.com' } };
      return { status: 401, body: { message: 'invalid token' } };
    },
    'POST /rest/v1/rpc/consume_rate_limit': () => ({ status: 200, body: true }),
    'POST /rest/v1/admin_audit_log': () => ({ status: 201, body: [] }),
  };
}

const APP = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Notes',
  slug: 'notes',
  status: 'draft',
  published_at: null,
  github_release_url: null,
  sha256: 'a'.repeat(64),
  version_name: '1.0.0',
};

test('admin API: 401 without a token, 403 for a non-admin, 200 for an allow-listed admin', async () => {
  await withEnv({ ADMIN_EMAILS: 'admin@meowpack.test, second@meowpack.test' }, async () => {
    await withFakeSupabase(authRoutes(), async (baseUrl) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

      const anonymous = await callAdmin({ action: 'session' });
      assert.equal(anonymous.status, 401);
      assert.equal(anonymous.body.error, 'Sign in as an administrator.');

      const stranger = await callAdmin({ action: 'session' }, 'user-token');
      assert.equal(stranger.status, 403);
      assert.equal(stranger.body.error, 'This account is not an administrator.');

      const admin = await callAdmin({ action: 'session' }, 'admin-token');
      assert.equal(admin.status, 200);
      assert.equal(admin.body.admin, 'admin@meowpack.test');
      assert.equal(admin.body.userId, ADMIN_ID);
    });
  });
});

test('admin API: an empty ADMIN_EMAILS allow-list locks everyone out and unknown actions are 404', async () => {
  await withEnv({ ADMIN_EMAILS: '' }, async () => {
    await withFakeSupabase(authRoutes(), async (baseUrl) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const locked = await callAdmin({ action: 'session' }, 'admin-token');
      assert.equal(locked.status, 403);
      assert.match(locked.body.error, /ADMIN_EMAILS/);
    });
  });
  await withEnv({ ADMIN_EMAILS: 'admin@meowpack.test' }, async () => {
    await withFakeSupabase(authRoutes(), async (baseUrl) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const unknown = await callAdmin({ action: 'drop-tables' }, 'admin-token');
      assert.equal(unknown.status, 404);
    });
  });
});

test('admin API: overview passes through counters and sums open issues', async () => {
  await withEnv({ ADMIN_EMAILS: 'admin@meowpack.test' }, async () => {
    const routes: Record<string, Route> = {
      ...authRoutes(),
      'POST /rest/v1/rpc/admin_overview': (seen) => {
        assert.equal(seen.body.p_days, 28);
        return {
          status: 200,
          body: {
            users: { total: 12 },
            queue: { manual_review: 2, pending: 1, failed_jobs: 1, failed_builds_30d: 0 },
            app_reports: { open: 3 },
            feedback: { open: 4 },
            series: Array.from({ length: 28 }, (_, index) => ({ day: `d${index}`, views: index, downloads: 0, saves: 0, reviews: 0, signups: 0 })),
          },
        };
      },
    };
    await withFakeSupabase(routes, async (baseUrl) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const result = await callAdmin({ action: 'overview' }, 'admin-token');
      assert.equal(result.status, 200);
      assert.equal(result.body.overview.users.total, 12);
      assert.equal(result.body.overview.issues, 11);
      assert.equal(result.body.overview.series.length, 14);
      assert.equal(result.body.overview.series[0].day, 'd14');
      assert.equal(result.body.overview.series_previous.length, 14);
      assert.equal(result.body.overview.series_previous[0].day, 'd0');
    });
  });
});

test('admin API: publishing a listing is refused until its exact APK hash has an approved submission', async () => {
  await withEnv({ ADMIN_EMAILS: 'admin@meowpack.test' }, async () => {
    let approve = false;
    const routes: Record<string, Route> = {
      ...authRoutes(),
      'GET /rest/v1/applications': () => ({ status: 200, body: [APP] }),
      'GET /rest/v1/application_versions': () => ({ status: 200, body: [{ apk_download_url: 'https://github.com/x/y/releases/download/v1/a.apk' }] }),
      'GET /rest/v1/verification_submissions': () => (approve ? { status: 200, body: [{ id: 'sub-1', status: 'approved' }] } : { status: 200, body: [] }),
      'PATCH /rest/v1/applications': () => ({ status: 204, body: null }),
    };
    await withFakeSupabase(routes, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

      const refused = await callAdmin({ action: 'app-status', appId: APP.id, status: 'published' }, 'admin-token');
      assert.equal(refused.status, 409);
      assert.match(refused.body.error, /security verification/);
      assert.ok(!seen.some((entry) => entry.method === 'PATCH'), 'nothing is written when verification is missing');

      approve = true;
      const published = await callAdmin({ action: 'app-status', appId: APP.id, status: 'published' }, 'admin-token');
      assert.equal(published.status, 200);
      const patch = seen.find((entry) => entry.method === 'PATCH');
      assert.ok(patch);
      assert.equal(patch.body.status, 'published');
      assert.ok(typeof patch.body.published_at === 'string');
      const audit = seen.find((entry) => entry.path === '/rest/v1/admin_audit_log');
      assert.ok(audit);
      assert.equal(audit.body.action, 'app.status.published');
      assert.equal(audit.body.actor_email, 'admin@meowpack.test');
      assert.equal(audit.body.target_id, APP.id);

      const approvals = seen.filter((entry) => entry.path === '/rest/v1/verification_submissions');
      assert.equal(approvals.at(-1)?.query.get('apk_sha256'), `eq.${APP.sha256}`);
      assert.equal(approvals.at(-1)?.query.get('status'), 'eq.approved');
    });
  });
});

test('admin API: suspending hides a live listing and rejecting a live listing is refused', async () => {
  await withEnv({ ADMIN_EMAILS: 'admin@meowpack.test' }, async () => {
    const live = { ...APP, status: 'published', sha256: 'b'.repeat(64) };
    const routes: Record<string, Route> = {
      ...authRoutes(),
      'GET /rest/v1/applications': () => ({ status: 200, body: [live] }),
      'PATCH /rest/v1/applications': () => ({ status: 204, body: null }),
    };
    await withFakeSupabase(routes, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

      const rejected = await callAdmin({ action: 'app-status', appId: APP.id, status: 'rejected' }, 'admin-token');
      assert.equal(rejected.status, 400);
      assert.match(rejected.body.error, /Suspend it instead/);

      const suspended = await callAdmin({ action: 'app-status', appId: APP.id, status: 'suspended' }, 'admin-token');
      assert.equal(suspended.status, 200);
      const patch = seen.find((entry) => entry.method === 'PATCH');
      assert.equal(patch?.body.status, 'suspended');
    });
  });
});

test('admin API: app-flags flips featured / editor pick and records both changes', async () => {
  await withEnv({ ADMIN_EMAILS: 'admin@meowpack.test' }, async () => {
    const routes: Record<string, Route> = {
      ...authRoutes(),
      'GET /rest/v1/applications': () => ({ status: 200, body: [APP] }),
      'PATCH /rest/v1/applications': () => ({ status: 204, body: null }),
    };
    await withFakeSupabase(routes, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

      const empty = await callAdmin({ action: 'app-flags', appId: APP.id }, 'admin-token');
      assert.equal(empty.status, 400);

      const bad = await callAdmin({ action: 'app-flags', appId: APP.id, isFeatured: 'yes' }, 'admin-token');
      assert.equal(bad.status, 400);

      const result = await callAdmin({ action: 'app-flags', appId: APP.id, isFeatured: true, isEditorPick: false }, 'admin-token');
      assert.equal(result.status, 200);
      const patch = seen.find((entry) => entry.method === 'PATCH');
      assert.deepEqual(patch?.body, { is_featured: true, is_editor_pick: false });
      assert.match(result.body.message, /featured on, editor's pick off/);
    });
  });
});

test('admin API: app-delete requires the exact slug before deleting', async () => {
  await withEnv({ ADMIN_EMAILS: 'admin@meowpack.test' }, async () => {
    const routes: Record<string, Route> = {
      ...authRoutes(),
      'GET /rest/v1/applications': () => ({ status: 200, body: [APP] }),
      'DELETE /rest/v1/applications': () => ({ status: 204, body: null }),
    };
    await withFakeSupabase(routes, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

      const wrong = await callAdmin({ action: 'app-delete', appId: APP.id, confirmSlug: 'notes-2' }, 'admin-token');
      assert.equal(wrong.status, 400);
      assert.ok(!seen.some((entry) => entry.method === 'DELETE'));

      const right = await callAdmin({ action: 'app-delete', appId: APP.id, confirmSlug: 'NOTES' }, 'admin-token');
      assert.equal(right.status, 200);
      assert.ok(seen.some((entry) => entry.method === 'DELETE'));
    });
  });
});

test('admin API: developer-verify sets the badge with a timestamp, audits it, and is a no-op when unchanged', async () => {
  await withEnv({ ADMIN_EMAILS: 'admin@meowpack.test' }, async () => {
    const dev = { id: '22222222-2222-2222-2222-222222222222', name: 'Ada', slug: 'ada', verified: false };
    let verifiedState = false;
    const routes: Record<string, Route> = {
      ...authRoutes(),
      'GET /rest/v1/developers': () => ({ status: 200, body: [{ ...dev, verified: verifiedState }] }),
      'PATCH /rest/v1/developers': (seen) => {
        verifiedState = Boolean(seen.body.verified);
        return { status: 204, body: null };
      },
    };
    await withFakeSupabase(routes, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

      const missingFlag = await callAdmin({ action: 'developer-verify', developerId: dev.id }, 'admin-token');
      assert.equal(missingFlag.status, 400);

      const verify = await callAdmin({ action: 'developer-verify', developerId: dev.id, verified: true }, 'admin-token');
      assert.equal(verify.status, 200);
      const patch = seen.find((entry) => entry.method === 'PATCH');
      assert.equal(patch?.body.verified, true);
      assert.ok(typeof patch?.body.verified_at === 'string');
      const audit = seen.find((entry) => entry.path === '/rest/v1/admin_audit_log');
      assert.equal(audit?.body.action, 'developer.verify');
      assert.equal(audit?.body.actor_email, 'admin@meowpack.test');

      // Revoking clears verified_at again.
      seen.length = 0;
      const revoke = await callAdmin({ action: 'developer-verify', developerId: dev.id, verified: false }, 'admin-token');
      assert.equal(revoke.status, 200);
      const revokePatch = seen.find((entry) => entry.method === 'PATCH');
      assert.equal(revokePatch?.body.verified, false);
      assert.equal(revokePatch?.body.verified_at, null);
      assert.equal(seen.find((entry) => entry.path === '/rest/v1/admin_audit_log')?.body.action, 'developer.unverify');
    });

    // Already verified → no write, no audit.
    const verifiedRoutes: Record<string, Route> = {
      ...authRoutes(),
      'GET /rest/v1/developers': () => ({ status: 200, body: [{ ...dev, verified: true }] }),
      'PATCH /rest/v1/developers': () => ({ status: 204, body: null }),
    };
    await withFakeSupabase(verifiedRoutes, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const noop = await callAdmin({ action: 'developer-verify', developerId: dev.id, verified: true }, 'admin-token');
      assert.equal(noop.status, 200);
      assert.match(noop.body.message, /already verified/);
      assert.ok(!seen.some((entry) => entry.method === 'PATCH' || entry.path === '/rest/v1/admin_audit_log'));
    });
  });
});

test('admin API: user-ban refuses self-ban and sends GoTrue the duration in hours', async () => {
  await withEnv({ ADMIN_EMAILS: 'admin@meowpack.test' }, async () => {
    const routes: Record<string, Route> = {
      ...authRoutes(),
      'GET /auth/v1/admin/users': () => ({
        status: 200,
        body: {
          users: [
            { id: ADMIN_ID, email: 'admin@meowpack.test', created_at: '2026-01-01T00:00:00Z', email_confirmed_at: '2026-01-01T00:00:00Z' },
            { id: USER_ID, email: 'person@example.com', created_at: '2026-01-02T00:00:00Z', email_confirmed_at: '2026-01-02T00:00:00Z' },
          ],
        },
      }),
      'GET /rest/v1/profiles': () => ({ status: 200, body: [] }),
      'GET /rest/v1/developers': () => ({ status: 200, body: [] }),
      'POST /rest/v1/rpc/admin_user_activity': () => ({ status: 200, body: [] }),
      'GET /rest/v1/applications': () => ({ status: 200, body: [] }),
      [`PUT /auth/v1/admin/users/${USER_ID}`]: () => ({ status: 200, body: { id: USER_ID } }),
    };
    await withFakeSupabase(routes, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

      const self = await callAdmin({ action: 'user-ban', userId: ADMIN_ID, ban: '24h' }, 'admin-token');
      assert.equal(self.status, 400);
      assert.match(self.body.error, /own administrator account/);

      const week = await callAdmin({ action: 'user-ban', userId: USER_ID, ban: '7d' }, 'admin-token');
      assert.equal(week.status, 200);
      const put = seen.find((entry) => entry.method === 'PUT');
      assert.equal(put?.body.ban_duration, '168h');
      assert.equal(seen.find((entry) => entry.path === '/rest/v1/admin_audit_log')?.body.action, 'user.ban');

      seen.length = 0;
      const unban = await callAdmin({ action: 'user-ban', userId: USER_ID, ban: 'none' }, 'admin-token');
      assert.equal(unban.status, 200);
      assert.equal(seen.find((entry) => entry.method === 'PUT')?.body.ban_duration, 'none');
      assert.equal(seen.find((entry) => entry.path === '/rest/v1/admin_audit_log')?.body.action, 'user.unban');

      const invalid = await callAdmin({ action: 'user-ban', userId: USER_ID, ban: 'forever' }, 'admin-token');
      assert.equal(invalid.status, 400);
    });
  });
});

test('admin API: user-delete refuses self-delete and a mismatched email, deletes when confirmed', async () => {
  await withEnv({ ADMIN_EMAILS: 'admin@meowpack.test' }, async () => {
    const routes: Record<string, Route> = {
      ...authRoutes(),
      'GET /auth/v1/admin/users': () => ({
        status: 200,
        body: {
          users: [
            { id: ADMIN_ID, email: 'admin@meowpack.test', created_at: '2026-01-01T00:00:00Z', email_confirmed_at: '2026-01-01T00:00:00Z' },
            { id: USER_ID, email: 'person@example.com', created_at: '2026-01-02T00:00:00Z' },
          ],
        },
      }),
      'GET /rest/v1/profiles': () => ({ status: 200, body: [] }),
      'GET /rest/v1/developers': () => ({ status: 200, body: [] }),
      'POST /rest/v1/rpc/admin_user_activity': () => ({ status: 200, body: [] }),
      'GET /rest/v1/applications': () => ({ status: 200, body: [] }),
      [`GET /auth/v1/admin/users/${USER_ID}`]: () => ({ status: 200, body: { id: USER_ID, email: 'person@example.com' } }),
      [`DELETE /auth/v1/admin/users/${USER_ID}`]: () => ({ status: 200, body: { id: USER_ID } }),
    };
    await withFakeSupabase(routes, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

      const self = await callAdmin({ action: 'user-delete', userId: ADMIN_ID, confirmEmail: 'admin@meowpack.test' }, 'admin-token');
      assert.equal(self.status, 400);
      assert.ok(!seen.some((entry) => entry.method === 'DELETE'));

      const wrong = await callAdmin({ action: 'user-delete', userId: USER_ID, confirmEmail: 'someone@example.com' }, 'admin-token');
      assert.equal(wrong.status, 400);
      assert.match(wrong.body.error, /person@example\.com/);

      const ok = await callAdmin({ action: 'user-delete', userId: USER_ID, confirmEmail: 'person@example.com' }, 'admin-token');
      assert.equal(ok.status, 200);
      assert.ok(seen.some((entry) => entry.method === 'DELETE' && entry.path === `/auth/v1/admin/users/${USER_ID}`));
      assert.equal(seen.find((entry) => entry.path === '/rest/v1/admin_audit_log')?.body.action, 'user.delete');
    });
  });
});

test('admin API: analytics computes deltas against the previous period', async () => {
  await withEnv({ ADMIN_EMAILS: 'admin@meowpack.test' }, async () => {
    let call = 0;
    const routes: Record<string, Route> = {
      ...authRoutes(),
      'POST /rest/v1/rpc/admin_attention': () => {
        call += 1;
        // Promise.all order: current, previous, baseline.
        const totals = call === 1
          ? { views: 150, downloads: 20, saves: 5, reviews: 4, signups: 9, active_users: 12, new_apps: 2, new_reports: 3, new_app_reports: 1, new_feedback: 2 }
          : call === 2
            ? { views: 100, downloads: 0, saves: 5, reviews: 4, signups: 9, active_users: 10, new_apps: 1, new_reports: 0, new_app_reports: 0, new_feedback: 0 }
            : { views: 1000 };
        return { status: 200, body: { totals, series: [], top_apps: [], top_categories: [], top_developers: [] } };
      },
    };
    await withFakeSupabase(routes, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const result = await callAdmin({ action: 'analytics', period: 'week' }, 'admin-token');
      assert.equal(result.status, 200);
      const ranges = seen
        .filter((entry) => entry.path === '/rest/v1/rpc/admin_attention')
        .map((entry) => new Date(String(entry.body.p_to)).getTime() - new Date(String(entry.body.p_from)).getTime());
      assert.equal(ranges.length, 3);
      for (const range of ranges) assert.ok(range > 0 && range <= 366 * 24 * 60 * 60 * 1000, `range ${range} ms fits the RPC limit`);
      assert.equal(ranges[2], 365 * 24 * 60 * 60 * 1000, 'the baseline is exactly a year ending at the period end');
      assert.equal(result.body.period, 'week');
      assert.equal(result.body.deltas.views.diff, 50);
      assert.equal(result.body.deltas.views.pct, 50);
      assert.equal(result.body.deltas.downloads.pct, null, 'no percentage when the previous value is zero');
      assert.equal(result.body.deltas.saves.diff, 0);
      assert.equal(result.body.year_totals.views, 1000);
      const weekMs = 7 * 24 * 60 * 60 * 1000;
      assert.equal(new Date(result.body.to).getTime() - new Date(result.body.from).getTime(), weekMs);
      const invalid = await callAdmin({ action: 'analytics', period: 'year' }, 'admin-token');
      assert.equal(invalid.status, 400);
    });
  });
});

test('admin API: feedback status updates are validated and audited', async () => {
  await withEnv({ ADMIN_EMAILS: 'admin@meowpack.test' }, async () => {
    const row = { id: '33333333-3333-3333-3333-333333333333', category: 'bug', body: 'Search closes', status: 'open' };
    const routes: Record<string, Route> = {
      ...authRoutes(),
      'GET /rest/v1/feedback': () => ({ status: 200, body: [row] }),
      'PATCH /rest/v1/feedback': () => ({ status: 204, body: null }),
    };
    await withFakeSupabase(routes, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const bad = await callAdmin({ action: 'feedback-update', id: row.id, status: 'done' }, 'admin-token');
      assert.equal(bad.status, 400);
      const ok = await callAdmin({ action: 'feedback-update', id: row.id, status: 'resolved', note: 'Fixed in the overlay rewrite' }, 'admin-token');
      assert.equal(ok.status, 200);
      const patch = seen.find((entry) => entry.method === 'PATCH');
      assert.equal(patch?.body.status, 'resolved');
      assert.equal(patch?.body.note, 'Fixed in the overlay rewrite');
      assert.equal(seen.find((entry) => entry.path === '/rest/v1/admin_audit_log')?.body.action, 'feedback.update');
    });
  });
});

test('admin API: lists escape search terms and validate enum filters', async () => {
  await withEnv({ ADMIN_EMAILS: 'admin@meowpack.test' }, async () => {
    const routes: Record<string, Route> = {
      ...authRoutes(),
      'GET /rest/v1/applications': () => ({ status: 200, body: [], headers: {} }),
      'GET /rest/v1/security_findings': () => ({ status: 200, body: [] }),
    };
    await withFakeSupabase(routes, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

      const bad = await callAdmin({ action: 'apps', status: 'live; drop table' }, 'admin-token');
      assert.equal(bad.status, 400);
      const badSeverity = await callAdmin({ action: 'threats', severity: 'severe' }, 'admin-token');
      assert.equal(badSeverity.status, 400);

      const apps = await callAdmin({ action: 'apps', query: 'note, (v2)', pageSize: 1000, page: 0 }, 'admin-token');
      assert.equal(apps.status, 200);
      const listCall = seen.find((entry) => entry.path === '/rest/v1/applications');
      assert.ok(listCall);
      assert.equal(listCall.query.get('or'), '(name.ilike."%note, (v2)%",slug.ilike."%note, (v2)%",package_name.ilike."%note, (v2)%")');
      assert.equal(listCall.query.get('limit'), '100', 'pageSize is clamped to 100');
      assert.equal(listCall.query.get('offset'), '0', 'page 0 is clamped to the first page');
    });
  });
});

test('admin API: "open" filters include in-progress and reviewing rows', async () => {
  await withEnv({ ADMIN_EMAILS: 'admin@meowpack.test' }, async () => {
    const routes: Record<string, Route> = {
      ...authRoutes(),
      'GET /rest/v1/feedback': () => ({ status: 200, body: [] }),
      'GET /rest/v1/app_reports': () => ({ status: 200, body: [] }),
    };
    await withFakeSupabase(routes, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

      const feedback = await callAdmin({ action: 'feedback', status: 'open' }, 'admin-token');
      assert.equal(feedback.status, 200);
      assert.equal(seen.find((entry) => entry.path === '/rest/v1/feedback')?.query.get('status'), 'in.(open,in_progress)');

      const reports = await callAdmin({ action: 'app-reports', status: 'open' }, 'admin-token');
      assert.equal(reports.status, 200);
      assert.equal(seen.find((entry) => entry.path === '/rest/v1/app_reports')?.query.get('status'), 'in.(open,reviewing)');

      await callAdmin({ action: 'feedback', status: 'in_progress' }, 'admin-token');
      assert.equal(seen.filter((entry) => entry.path === '/rest/v1/feedback').at(-1)?.query.get('status'), 'eq.in_progress');
    });
  });
});
