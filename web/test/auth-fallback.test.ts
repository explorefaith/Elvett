import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';
import authHandler from '../api/auth.ts';

const ENV_KEYS = [
  'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'OTP_HASH_SECRET', 'VERIFICATION_INTERNAL_SECRET',
  'SMTP_USER', 'SMTP_APP_PASSWORD', 'SMTP_PASS', 'RESEND_API_KEY',
];

type Seen = { method: string; path: string; body: Record<string, unknown>; auth: string };

/** Minimal fake Supabase: records every request and answers the routes the auth handler uses. */
async function withFakeSupabase<T>(
  routes: Record<string, (body: Record<string, unknown>, seen: Seen) => { status: number; body: unknown }>,
  fn: (baseUrl: string, seen: Seen[]) => Promise<T>,
): Promise<T> {
  const seen: Seen[] = [];
  const server = http.createServer((req: http.IncomingMessage, res: http.ServerResponse) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      const path = String(req.url ?? '').split('?')[0];
      const entry: Seen = { method: String(req.method), path, body, auth: String(req.headers.authorization ?? '') };
      seen.push(entry);
      const route = routes[path] ?? (() => ({ status: 404, body: { message: `no route for ${path}` } }));
      const result = route(body, entry);
      res.writeHead(result.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result.body));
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

async function callAuth(payload: Record<string, unknown>) {
  const req = { method: 'POST', body: JSON.stringify(payload), headers: {} } as unknown as IncomingMessage;
  let status = 0;
  let text = '';
  const res = {
    setHeader() {},
    end(chunk?: string) {
      if (chunk) text += chunk;
    },
  } as unknown as ServerResponse;
  Object.defineProperty(res, 'statusCode', { get: () => status, set: (value: number) => { status = value; } });
  await authHandler(req, res);
  return { status, body: JSON.parse(text || '{}') as Record<string, unknown> };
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

const defaultRoutes = {
  '/auth/v1/admin/users': () => ({ status: 200, body: { users: [] } }),
  '/rest/v1/rpc/consume_rate_limit': () => ({ status: 200, body: true }),
};

test('without a mail provider, signup uses Supabase\'s built-in confirmation email', async () => {
  await withEnv({ OTP_HASH_SECRET: 'unit-test-secret' }, async () => {
    await withFakeSupabase({
      ...defaultRoutes,
      '/auth/v1/signup': (body) => ({ status: 200, body: { user: { id: 'u1', email: body.email }, session: null } }),
    }, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const result = await callAuth({ action: 'signup', email: 'New@Example.com', password: 'Correct-Horse-9', display_name: 'Ada' });
      assert.equal(result.status, 200);
      assert.equal(result.body.sent, true);
      const signup = seen.find((entry) => entry.path === '/auth/v1/signup');
      assert.ok(signup, 'native signup endpoint was called');
      assert.equal(signup.body.email, 'new@example.com');
      assert.equal(signup.body.password, 'Correct-Horse-9');
      assert.deepEqual(signup.body.data, { display_name: 'Ada' });
      assert.equal(signup.auth, 'Bearer anon-key', 'signup goes through the public anon key, not service role');
      assert.ok(!seen.some((entry) => entry.path === '/auth/v1/admin/generate_link'), 'no orphan OTP is minted');
    });
  });
});

test('without a mail provider, resending a pending signup calls Supabase resend', async () => {
  await withEnv({ OTP_HASH_SECRET: 'unit-test-secret' }, async () => {
    await withFakeSupabase({
      ...defaultRoutes,
      '/auth/v1/admin/users': () => ({ status: 200, body: { users: [{ id: 'u1', email: 'dev@example.com', email_confirmed_at: null }] } }),
      '/auth/v1/resend': (body) => ({ status: 200, body: { message: 'ok', email: body.email } }),
    }, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const result = await callAuth({ action: 'signup-resend', email: 'dev@example.com' });
      assert.equal(result.status, 200);
      assert.ok(seen.some((entry) => entry.path === '/auth/v1/resend'));
      assert.ok(!seen.some((entry) => entry.path === '/auth/v1/admin/generate_link'));
    });
  });
});

test('without a mail provider, password reset and sign-in fall back to Supabase mail', async () => {
  await withEnv({ OTP_HASH_SECRET: 'unit-test-secret' }, async () => {
    await withFakeSupabase({
      ...defaultRoutes,
      '/auth/v1/admin/users': () => ({ status: 200, body: { users: [{ id: 'u1', email: 'dev@example.com', email_confirmed_at: '2026-01-01T00:00:00Z' }] } }),
      '/auth/v1/recover': (body) => ({ status: 200, body: { message: 'ok', email: body.email } }),
      '/auth/v1/magiclink': (body) => ({ status: 200, body: { message: 'ok', email: body.email } }),
    }, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const reset = await callAuth({ action: 'password-reset-send', email: 'dev@example.com' });
      assert.equal(reset.status, 200);
      assert.ok(seen.some((entry) => entry.path === '/auth/v1/recover'));
      const login = await callAuth({ action: 'login-send', email: 'dev@example.com' });
      assert.equal(login.status, 200);
      assert.ok(seen.some((entry) => entry.path === '/auth/v1/magiclink'));
      assert.ok(!seen.some((entry) => entry.path === '/auth/v1/admin/generate_link'));
    });
  });
});

test('a confirmed account still cannot sign up again, with or without a mail provider', async () => {
  await withEnv({ OTP_HASH_SECRET: 'unit-test-secret' }, async () => {
    await withFakeSupabase({
      ...defaultRoutes,
      '/auth/v1/admin/users': () => ({ status: 200, body: { users: [{ id: 'u1', email: 'dev@example.com', email_confirmed_at: '2026-01-01T00:00:00Z' }] } }),
    }, async (baseUrl, seen) => {
      process.env.SUPABASE_URL = baseUrl;
      process.env.SUPABASE_ANON_KEY = 'anon-key';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
      const result = await callAuth({ action: 'signup', email: 'dev@example.com', password: 'Correct-Horse-9', display_name: 'Ada' });
      assert.equal(result.status, 409);
      assert.match(String(result.body.error), /already uses this email/);
      assert.ok(!seen.some((entry) => entry.path === '/auth/v1/signup'));
    });
  });
});
