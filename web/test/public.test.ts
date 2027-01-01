import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';
import publicHandler from '../api/public.ts';

const ENV_KEYS = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'OTP_HASH_SECRET', 'VERIFICATION_INTERNAL_SECRET'];

type Seen = { method: string; path: string; query: URLSearchParams; body: Record<string, unknown>; auth: string; accept: string; ip: string };
type RouteResult = { status: number; body: unknown } | undefined;
type Route = (seen: Seen) => RouteResult;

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
        ip: String(req.headers['x-forwarded-for'] ?? ''),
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

async function callPublic(payload: Record<string, unknown>, options: { token?: string; ip?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-forwarded-for': options.ip ?? '203.0.113.9' };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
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
  await publicHandler(req, res);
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

const APP_ID = '11111111-1111-1111-1111-111111111111';

function baseRoutes(overrides: Record<string, Route> = {}): Record<string, Route> {
  return {
    'POST /rest/v1/rpc/consume_rate_limit': () => ({ status: 200, body: true }),
    'GET /rest/v1/applications': () => ({ status: 200, body: [{ id: APP_ID }] }),
    'GET /rest/v1/app_reports': () => ({ status: 200, body: [] }),
    'POST /rest/v1/app_reports': () => ({ status: 201, body: [] }),
    'POST /rest/v1/feedback': () => ({ status: 201, body: [] }),
    'GET /auth/v1/user': (seen) =>
      seen.auth === 'Bearer user-token'
        ? { status: 200, body: { id: 'user-1', email: 'SignedIn@Example.com' } }
        : { status: 401, body: { message: 'invalid token' } },
    ...overrides,
  };
}

test('public API: an anonymous report is inserted with the chosen reason and rate-limited per IP', async () => {
  await withEnv({ OTP_HASH_SECRET: 'unit-test-secret' }, async () => {
    await withFakeSupabase(baseRoutes(), async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

      const result = await callPublic({ action: 'report-app', applicationId: APP_ID, reason: 'broken', details: '  Crashes on launch.  ' });
      assert.equal(result.status, 200);
      assert.equal(result.body.ok, true);
      const insert = seen.find((entry) => entry.method === 'POST' && entry.path === '/rest/v1/app_reports');
      assert.deepEqual(insert?.body, {
        application_id: APP_ID,
        reporter_user_id: null,
        reporter_email: null,
        reason: 'broken',
        details: 'Crashes on launch.',
      });
      const limitCall = seen.find((entry) => entry.path === '/rest/v1/rpc/consume_rate_limit');
      assert.equal(limitCall?.body.p_limit, 10);
      assert.equal(limitCall?.body.p_window_seconds, 3600);
      assert.match(String(limitCall?.body.p_key), /^public:report:ip:[a-f0-9]{64}$/);
      assert.doesNotMatch(String(limitCall?.body.p_key), /203\.0\.113\.9/, 'the IP is hashed, never stored raw');
    });
  });
});

test('public API: a signed-in reporter is attached, de-duplicated, and cannot double-report', async () => {
  await withEnv({ OTP_HASH_SECRET: 'unit-test-secret' }, async () => {
    await withFakeSupabase(baseRoutes(), async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const result = await callPublic({ action: 'report-app', applicationId: APP_ID, reason: 'malware' }, { token: 'user-token' });
      assert.equal(result.status, 200);
      const insert = seen.find((entry) => entry.method === 'POST' && entry.path === '/rest/v1/app_reports');
      assert.equal(insert?.body.reporter_user_id, 'user-1');
      assert.equal(insert?.body.reporter_email, 'signedin@example.com');
      assert.equal(insert?.body.details, null);
      const check = seen.find((entry) => entry.method === 'GET' && entry.path === '/rest/v1/app_reports');
      assert.equal(check?.query.get('reporter_user_id'), 'eq.user-1');
      assert.equal(check?.query.get('application_id'), `eq.${APP_ID}`);
    });
    await withFakeSupabase(baseRoutes({ 'GET /rest/v1/app_reports': () => ({ status: 200, body: [{ id: 'existing' }] }) }), async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const dup = await callPublic({ action: 'report-app', applicationId: APP_ID, reason: 'broken' }, { token: 'user-token' });
      assert.equal(dup.status, 409);
      assert.ok(!seen.some((entry) => entry.method === 'POST' && entry.path === '/rest/v1/app_reports'));
    });
  });
});

test('public API: report validation rejects bad ids, reasons and missing listings', async () => {
  await withEnv({ OTP_HASH_SECRET: 'unit-test-secret' }, async () => {
    await withFakeSupabase(baseRoutes({ 'GET /rest/v1/applications': () => ({ status: 200, body: [] }) }), async (baseUrl) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const badId = await callPublic({ action: 'report-app', applicationId: 'not-a-uuid', reason: 'broken' });
      assert.equal(badId.status, 400);
      const badReason = await callPublic({ action: 'report-app', applicationId: APP_ID, reason: 'annoying' });
      assert.equal(badReason.status, 400);
      const missing = await callPublic({ action: 'report-app', applicationId: APP_ID, reason: 'broken' });
      assert.equal(missing.status, 404);
      assert.match(missing.body.error, /not found/);
    });
  });
});

test('public API: a duplicate-key error from the database becomes a friendly 409', async () => {
  await withEnv({ OTP_HASH_SECRET: 'unit-test-secret' }, async () => {
    const routes = baseRoutes({
      'POST /rest/v1/app_reports': () => ({ status: 409, body: { code: '23505', message: 'duplicate key value violates unique constraint' } }),
    });
    await withFakeSupabase(routes, async (baseUrl) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const result = await callPublic({ action: 'report-app', applicationId: APP_ID, reason: 'policy' }, { token: 'user-token' });
      assert.equal(result.status, 409);
      assert.match(result.body.error, /already reported/);
    });
  });
});

test('public API: feedback requires a category and a real message, and emails are optional but validated', async () => {
  await withEnv({ OTP_HASH_SECRET: 'unit-test-secret' }, async () => {
    await withFakeSupabase(baseRoutes(), async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

      const badCategory = await callPublic({ action: 'feedback', category: 'rage', body: 'Search is slow on mobile.' });
      assert.equal(badCategory.status, 400);
      const tooShort = await callPublic({ action: 'feedback', category: 'bug', body: '  hi ' });
      assert.equal(tooShort.status, 400);
      assert.match(tooShort.body.error, /a little more/);
      const badEmail = await callPublic({ action: 'feedback', category: 'idea', body: 'A dark mode toggle would be nice.', email: 'not-an-email' });
      assert.equal(badEmail.status, 400);
      assert.match(badEmail.body.error, /valid email/);
      assert.ok(!seen.some((entry) => entry.method === 'POST' && entry.path === '/rest/v1/feedback'), 'nothing stored for invalid input');

      const ok = await callPublic({ action: 'feedback', category: 'bug', body: '  Search closes when I press back.  ', page: '/apps', ip: '203.0.113.10' });
      assert.equal(ok.status, 200);
      const insert = seen.find((entry) => entry.method === 'POST' && entry.path === '/rest/v1/feedback');
      assert.deepEqual(insert?.body, { user_id: null, email: null, category: 'bug', body: 'Search closes when I press back.', page: '/apps' });

      const signedIn = await callPublic({ action: 'feedback', category: 'question', body: 'How do I report an app?' }, { token: 'user-token' });
      assert.equal(signedIn.status, 200);
      const lastInsert = seen.filter((entry) => entry.method === 'POST' && entry.path === '/rest/v1/feedback').at(-1);
      assert.equal(lastInsert?.body.user_id, 'user-1');
      assert.equal(lastInsert?.body.email, 'signedin@example.com');
      assert.equal(lastInsert?.body.page, null);
    });
  });
});

test('public API: when the rate limiter says stop, nothing is written', async () => {
  await withEnv({ OTP_HASH_SECRET: 'unit-test-secret' }, async () => {
    const routes = baseRoutes({ 'POST /rest/v1/rpc/consume_rate_limit': () => ({ status: 200, body: false }) });
    await withFakeSupabase(routes, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const report = await callPublic({ action: 'report-app', applicationId: APP_ID, reason: 'broken' });
      assert.equal(report.status, 429);
      const feedback = await callPublic({ action: 'feedback', category: 'idea', body: 'Please add a tablet layout.' });
      assert.equal(feedback.status, 429);
      assert.ok(!seen.some((entry) => entry.method === 'POST' && (entry.path === '/rest/v1/app_reports' || entry.path === '/rest/v1/feedback')));
    });
  });
});

test('public API: an invalid bearer token is rejected instead of silently becoming anonymous', async () => {
  await withEnv({ OTP_HASH_SECRET: 'unit-test-secret' }, async () => {
    await withFakeSupabase(baseRoutes(), async (baseUrl) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const result = await callPublic({ action: 'report-app', applicationId: APP_ID, reason: 'broken' }, { token: 'stale-token' });
      assert.equal(result.status, 401);
    });
  });
});

test('public API: unknown actions are 404 and wrong methods are 405', async () => {
  await withEnv({ OTP_HASH_SECRET: 'unit-test-secret' }, async () => {
    await withFakeSupabase(baseRoutes(), async (baseUrl) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const unknown = await callPublic({ action: 'delete-everything' });
      assert.equal(unknown.status, 404);
    });
    const req = { method: 'GET', headers: {} } as unknown as IncomingMessage;
    let status = 0;
    const res = {
      setHeader() {},
      end() {},
    } as unknown as ServerResponse;
    Object.defineProperty(res, 'statusCode', { get: () => status, set: (value: number) => { status = value; } });
    await publicHandler(req, res);
    assert.equal(status, 405);
  });
});
