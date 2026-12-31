import test from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import { buildOtpEmail, emailProviderKind, sendNotification } from '../server/email.ts';

type Env = Record<string, string | undefined>;
const ENV_KEYS = ['SMTP_USER', 'SMTP_APP_PASSWORD', 'SMTP_PASS', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_FROM', 'EMAIL_FROM', 'EMAIL_REPLY_TO', 'RESEND_API_KEY'];

function withEnv(overrides: Env, fn: () => Promise<void>): Promise<void> {
  const backup: Env = {};
  for (const key of ENV_KEYS) {
    backup[key] = process.env[key];
    if (key in overrides) {
      if (overrides[key] === undefined) delete process.env[key];
      else process.env[key] = overrides[key];
    } else {
      delete process.env[key];
    }
  }
  return fn().finally(() => {
    for (const key of ENV_KEYS) {
      if (backup[key] === undefined) delete process.env[key];
      else process.env[key] = backup[key];
    }
  });
}

function fakeAdmin() {
  const updates: Array<Record<string, unknown>> = [];
  const builder = {
    insert() {
      return builder;
    },
    select() {
      return builder;
    },
    single() {
      return Promise.resolve({ data: { id: 'log-1' }, error: null });
    },
    update(values: Record<string, unknown>) {
      updates.push(values);
      return builder;
    },
    eq() {
      return Promise.resolve({ data: null, error: null });
    },
  };
  const admin = {
    from(table: string) {
      assert.equal(table, 'notification_logs');
      return builder;
    },
  };
  return { admin, updates };
}

type TransportOptions = Record<string, unknown>;
type SentMessage = Record<string, unknown>;

function withMockTransport(
  behaviour: 'ok' | 'reject',
  fn: (options: TransportOptions[], sent: SentMessage[]) => Promise<void>,
): Promise<void> {
  const original = nodemailer.createTransport;
  const options: TransportOptions[] = [];
  const sent: SentMessage[] = [];
  nodemailer.createTransport = ((transportOptions: TransportOptions) => {
    options.push(transportOptions);
    return {
      sendMail: async (message: SentMessage) => {
        sent.push(message);
        if (behaviour === 'reject') throw new Error('535-5.7.8 Username and Password not accepted');
        return { messageId: '<smtp-1@mail.gmail.com>' };
      },
      close() {},
    } as unknown as ReturnType<typeof nodemailer.createTransport>;
  }) as typeof nodemailer.createTransport;
  return fn(options, sent).finally(() => {
    nodemailer.createTransport = original;
  });
}

test('emailProviderKind prefers SMTP app-password credentials, then Resend, then none', async () => {
  await withEnv({}, async () => assert.equal(emailProviderKind(), 'none'));
  await withEnv({ RESEND_API_KEY: 're_x' }, async () => assert.equal(emailProviderKind(), 'resend'));
  await withEnv({ SMTP_USER: 'meowpack@gmail.com' }, async () => assert.equal(emailProviderKind(), 'none'));
  await withEnv({ SMTP_USER: 'meowpack@gmail.com', SMTP_APP_PASSWORD: 'app-pass', RESEND_API_KEY: 're_x' }, async () => {
    assert.equal(emailProviderKind(), 'smtp');
  });
});

test('sendNotification delivers through Gmail SMTP with the app password and logs the provider', async () => {
  await withEnv({ SMTP_USER: 'meowpack.notifications@gmail.com', SMTP_APP_PASSWORD: 'abcd efgh ijkl mnop' }, async () => {
    const { admin, updates } = fakeAdmin();
    await withMockTransport('ok', async (transports, sent) => {
      const result = await sendNotification(admin as never, {
        recipient: 'dev@example.com',
        template: 'otp_signup',
        idempotencyKey: 'otp:signup:dev@example.com:1',
        subject: 'Your MeowPack verification code',
        html: '<p>123 456</p>',
        text: '123 456',
      });
      assert.equal(result.status, 'sent');
      const options = transports[0];
      assert.equal(options.host, 'smtp.gmail.com');
      assert.equal(options.port, 465);
      assert.equal(options.secure, true);
      assert.deepEqual(options.auth, { user: 'meowpack.notifications@gmail.com', pass: 'abcd efgh ijkl mnop' });
      assert.equal(sent.length, 1);
      assert.match(String(sent[0].from), /meowpack\.notifications@gmail\.com/);
      assert.equal(sent[0].to, 'dev@example.com');
      assert.equal(sent[0].subject, 'Your MeowPack verification code');
      assert.match(String(sent[0].html), /123 456/);
      assert.equal((sent[0].headers as Record<string, string>)['X-MeowPack-Idempotency-Key'], 'otp:signup:dev@example.com:1');
    });
    const sent = updates.find((update) => update.status === 'sent');
    assert.ok(sent);
    assert.equal(sent.provider, 'smtp');
    assert.equal(sent.provider_message_id, '<smtp-1@mail.gmail.com>');
    assert.equal(updates.find((update) => update.status === 'failed'), undefined);
  });
});

test('sendNotification records an SMTP rejection without throwing and never logs the app password', async () => {
  await withEnv({ SMTP_USER: 'meowpack.notifications@gmail.com', SMTP_APP_PASSWORD: 'secret-app-pass' }, async () => {
    const { admin, updates } = fakeAdmin();
    await withMockTransport('reject', async () => {
      const result = await sendNotification(admin as never, {
        recipient: 'dev@example.com',
        template: 'otp_password_reset',
        idempotencyKey: 'otp:password_reset:dev@example.com:2',
        subject: 'Reset',
        html: '<p>x</p>',
        text: 'x',
      });
      assert.equal(result.status, 'failed');
    });
    const failed = updates.find((update) => update.status === 'failed');
    assert.ok(failed);
    assert.equal(failed.provider, 'smtp');
    assert.match(String(failed.error), /not accepted/);
    assert.doesNotMatch(JSON.stringify(updates), /secret-app-pass/);
  });
});

test('SMTP settings are honoured for a non-Gmail relay', async () => {
  await withEnv(
    { SMTP_USER: 'noreply@example.com', SMTP_PASS: 'pw', SMTP_HOST: 'smtp.example.com', SMTP_PORT: '587', SMTP_FROM: 'MeowPack <noreply@example.com>' },
    async () => {
      await withMockTransport('ok', async (transports, sent) => {
        const { admin } = fakeAdmin();
        await sendNotification(admin as never, {
          recipient: 'dev@example.com',
          template: 'approved',
          idempotencyKey: 'k3',
          subject: 's',
          html: '<p>x</p>',
          text: 'x',
        });
        const options = transports[0];
        assert.equal(options.host, 'smtp.example.com');
        assert.equal(options.port, 587);
        assert.equal(options.secure, false);
        assert.equal(sent[0].from, 'MeowPack <noreply@example.com>');
      });
    },
  );
});

test('OTP emails render the code with purpose-specific copy and a safety warning', async () => {
  await withEnv({}, async () => {
    const purposes = ['signup', 'password_reset', 'login', 'email_change', 'sensitive_action', 'verify_email'] as const;
    const subjects = new Set<string>();
    for (const purpose of purposes) {
      const email = buildOtpEmail({ purpose, code: '042917', expiresMinutes: 10, appName: 'Security' });
      subjects.add(email.subject);
      assert.match(email.html, /042 917/, `${purpose} shows the code`);
      assert.match(email.text, /042 917/);
      assert.match(email.html, /10 minutes/);
      assert.match(email.html, /If you did not request this code/);
      assert.match(email.html, /Never share this code/);
      assert.match(email.html, /<!doctype html>/i);
      assert.doesNotMatch(email.html, /undefined|NaN/);
      assert.doesNotMatch(email.html, /release was submitted|report link/, 'release-notice footer must not leak into OTP mail');
      assert.match(email.html, /one-time code was requested for your MeowPack account/);
    }
    assert.equal(subjects.size, purposes.length, 'each purpose has its own subject');
  });
});

test('OTP emails strip characters that could break the code box markup', async () => {
  await withEnv({}, async () => {
    // Only alphanumerics survive and the box is capped at 12 characters.
    const email = buildOtpEmail({ purpose: 'login', code: '<script>alert(1)</script>123456' });
    assert.doesNotMatch(email.html, /<script>/);
    assert.match(email.html, />scriptalert1</);
    assert.doesNotMatch(email.text, /[<>]/);
  });
});
