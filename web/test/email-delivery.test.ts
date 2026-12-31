import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { sendNotification } from '../server/email.ts';

type Capture = { inserts: Record<string, unknown>[]; updates: Record<string, unknown>[] };

function fakeAdmin() {
  const capture: Capture = { inserts: [], updates: [] };
  const admin = {
    from(table: string) {
      if (table !== 'notification_logs') throw new Error(`unexpected table ${table}`);
      const builder = {
        insert(row: Record<string, unknown>) {
          capture.inserts.push(row);
          return builder;
        },
        select() {
          return builder;
        },
        single() {
          return Promise.resolve({ data: { id: 'log-1' }, error: null });
        },
        update(values: Record<string, unknown>) {
          capture.updates.push(values);
          return builder;
        },
        eq() {
          return Promise.resolve({ data: null, error: null });
        },
      };
      return builder;
    },
  };
  return { admin, capture };
}

async function withMockResend<T>(handler: (request: { headers: http.IncomingHttpHeaders; body: Record<string, unknown> }) => { status?: number; body: Record<string, unknown> }, fn: (url: string, requests: Array<{ headers: http.IncomingHttpHeaders; body: Record<string, unknown> }>) => Promise<T>): Promise<T> {
  const requests: Array<{ headers: http.IncomingHttpHeaders; body: Record<string, unknown> }> = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>;
      const entry = { headers: req.headers, body };
      requests.push(entry);
      const response = handler(entry);
      res.writeHead(response.status ?? 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(response.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  try {
    return await fn(`http://127.0.0.1:${port}/emails`, requests);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('sendNotification posts to Resend with idempotency key and records sent status', async () => {
  const previousKey = process.env.RESEND_API_KEY;
  const previousUrl = process.env.RESEND_API_URL;
  const previousFrom = process.env.EMAIL_FROM;
  process.env.RESEND_API_KEY = 're_test_key';
  process.env.EMAIL_FROM = 'MeowPack <security@example.com>';
  try {
    await withMockResend(
      () => ({ status: 200, body: { id: 'email_123' } }),
      async (url, requests) => {
        process.env.RESEND_API_URL = url;
        const { admin, capture } = fakeAdmin();
        const result = await sendNotification(admin as never, {
          submissionId: 'sub-1',
          recipient: 'dev@example.com',
          template: 'approved',
          idempotencyKey: 'decision:sub-1:approved',
          subject: 'Approved',
          html: '<p>Hello</p>',
          text: 'Hello',
        });
        assert.equal(result.status, 'sent');
        assert.equal(requests.length, 1);
        assert.equal(requests[0].headers['idempotency-key'], 'decision:sub-1:approved');
        assert.equal(requests[0].headers.authorization, 'Bearer re_test_key');
        assert.deepEqual(requests[0].body.to, ['dev@example.com']);
        assert.equal(requests[0].body.from, 'MeowPack <security@example.com>');
        assert.equal(requests[0].body.subject, 'Approved');
        assert.equal(capture.inserts[0].status, 'queued');
        const sentUpdate = capture.updates.find((update) => update.status === 'sent');
        assert.ok(sentUpdate);
        assert.equal(sentUpdate.provider_message_id, 'email_123');
      },
    );
  } finally {
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
    if (previousUrl === undefined) delete process.env.RESEND_API_URL;
    else process.env.RESEND_API_URL = previousUrl;
    if (previousFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = previousFrom;
  }
});

test('sendNotification records a failed delivery without throwing', async () => {
  const previousKey = process.env.RESEND_API_KEY;
  const previousUrl = process.env.RESEND_API_URL;
  process.env.RESEND_API_KEY = 're_test_key';
  try {
    await withMockResend(
      () => ({ status: 429, body: { message: 'Rate limited' } }),
      async (url) => {
        process.env.RESEND_API_URL = url;
        const { admin, capture } = fakeAdmin();
        const result = await sendNotification(admin as never, {
          recipient: 'dev@example.com',
          template: 'rejected',
          idempotencyKey: 'decision:sub-2:rejected',
          subject: 'Action required',
          html: '<p>x</p>',
          text: 'x',
        });
        assert.equal(result.status, 'failed');
        const failed = capture.updates.find((update) => update.status === 'failed');
        assert.ok(failed);
        assert.match(String(failed.error), /Rate limited/);
      },
    );
  } finally {
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
    if (previousUrl === undefined) delete process.env.RESEND_API_URL;
    else process.env.RESEND_API_URL = previousUrl;
  }
});

test('sendNotification skips gracefully when RESEND_API_KEY is missing', async () => {
  const previousKey = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  try {
    const { admin, capture } = fakeAdmin();
    const result = await sendNotification(admin as never, {
      recipient: 'dev@example.com',
      template: 'approved',
      idempotencyKey: 'decision:sub-3:approved',
      subject: 'Approved',
      html: '<p>x</p>',
      text: 'x',
    });
    assert.equal(result.status, 'skipped');
    const skipped = capture.updates.find((update) => update.status === 'skipped');
    assert.ok(skipped);
    assert.match(String(skipped.error), /RESEND_API_KEY/);
  } finally {
    if (previousKey !== undefined) process.env.RESEND_API_KEY = previousKey;
  }
});
